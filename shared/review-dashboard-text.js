/* shared/review-dashboard-text.js — methods, results, limitations and a plain-language summary for the Review dashboard.
 * Every sentence is built from numbers computed by shared/review-dashboard-core.js (and so shared/ma-core.js) for the data on the page,
 * and carries `src`, the name of what it was computed from. Nothing is added that the page did not compute: judgements about search,
 * risk of bias, certainty and what the result means for care are the author's, and are listed in `todo`.
 */
(function (global) {
  "use strict";
  var D = global.AlmReviewDash || (typeof require !== "undefined" ? require("./review-dashboard-core.js") : null);
  function f(x, d) { if (!isFinite(x)) return "n/a"; var t = x.toFixed(d === undefined ? 2 : d); return /^-0\.?0*$/.test(t) ? t.slice(1) : t; }
  function pv(p) { return p < 0.001 ? "p < 0.001" : "p = " + p.toFixed(3); }
  /* Decimals for estimates and limits: two, more when the interval is narrow or when rounding would put a limit on the no-effect value it does not touch. */
  function places(lo, hi, none) {
    var w = Math.abs(hi - lo), d = w > 0 && isFinite(w) ? Math.min(6, Math.max(2, Math.ceil(1 - Math.log10(w) - 1e-9))) : 2;
    if (none !== null) while (d < 6 && [lo, hi].some(function (v) { return v !== none && Number(v.toFixed(d)) === none; })) d++;
    return d;
  }
  var NAME = { OR: "odds ratio", RR: "risk ratio", HR: "hazard ratio", RD: "risk difference", SMD: "standardised mean difference", MD: "mean difference", ZCOR: "correlation", PLO: "proportion", ROM: "ratio of means", ratio: "ratio" };
  var SCALE = { ZCOR: "Fisher z", PLO: "logit" }; // what the pooling was done on, where it is not the name itself or its log
  var RAN = { primary: "the main analysis", estimators: "other between-study variance estimators", fixed: "a fixed-effect model", loo: "leaving each study out in turn", robonly: "restriction to studies at low risk of bias", robgroups: "a comparison of risk-of-bias groups", egger: "Egger's regression test for small-study effects", trimfill: "trim and fill", cumulative: "a cumulative meta-analysis" };
  var EVENT = { OR: "odds", RR: "risk", HR: "hazard" };
  var METHOD = { REML: "restricted maximum likelihood (REML)", DL: "the DerSimonian-Laird estimator", PM: "the Paule-Mandel estimator", ML: "maximum likelihood", FE: "a fixed-effect (common-effect) model" };
  var REFS = {
    hk: "Hartung J, Knapp G. A refined method for the meta-analysis of controlled clinical trials with binary outcome. Stat Med 2001;20:3875-3889.",
    pi: "Higgins JPT, Thompson SG, Spiegelhalter DJ. A re-evaluation of random-effects meta-analysis. J R Stat Soc A 2009;172:137-159.",
    egger: "Egger M, Davey Smith G, Schneider M, Minder C. Bias in meta-analysis detected by a simple, graphical test. BMJ 1997;315:629-634.",
    tf: "Duval S, Tweedie R. Trim and fill. Biometrics 2000;56:455-463.",
    metafor: "Viechtbauer W. Conducting meta-analyses in R with the metafor package. J Stat Softw 2010;36(3):1-48.",
    prisma: "Page MJ, McKenzie JE, Bossuyt PM, et al. The PRISMA 2020 statement. BMJ 2021;372:n71."
  };
  var TODO = ["How studies were found and selected (search, screening, eligibility), if this is a systematic review.", "How risk of bias was judged for each study, and by whom.", "Your judgement of the certainty of the evidence (for example GRADE); the stability checks on this page are not that.", "What the result means for people, practice or policy.", "The version of this software and the date, for citation."];

  /* Reading grade (Flesch-Kincaid) of a text, to keep the plain-language summary plain. A heuristic: vowel groups stand for syllables. */
  function syll(w) { w = w.toLowerCase().replace(/[^a-z]/g, ""); if (!w) return 0; if (w.length <= 3) return 1; w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, ""); var m = w.match(/[aeiouy]{1,2}/g); return Math.max(1, m ? m.length : 1); }
  function grade(text) {
    var sents = text.split(/[.!?]+\s/).filter(function (s) { return s.trim(); }).length || 1, words = text.split(/\s+/).filter(function (w) { return /[a-z]/i.test(w); }), n = words.length || 1, sy = 0;
    words.forEach(function (w) { sy += syll(w); }); return 0.39 * (n / sents) + 11.8 * (sy / n) - 15.59;
  }

  function write(inp) {
    var S = inp.studies, cfg = { method: inp.method || "REML", knha: inp.knha !== false, exclude: inp.exclude || [] }, scale = inp.scale, measure = inp.measure || "effect";
    var r = D.fit(S, cfg); if (!r) return null;
    var show = function (v) { return D.back(v, scale); }, ratio = scale === "log", neutral = D.nullOf(scale) === null, side = D.side(r), mname = NAME[measure] || "effect";
    var dp = places(show(r.lo), show(r.hi), D.nullOf(scale)), num = function (v) { return f(show(v), dp); };
    var ci = num(r.lo) + " to " + num(r.hi), est = num(r.mu), fe = cfg.method === "FE";
    var tau2 = r.tau2 > 0 && r.tau2 < 0.0005 ? r.tau2.toExponential(1) : f(r.tau2, 3);
    var plan = inp.plan || null, ids = plan ? plan.ids.concat(plan.added || []) : [], ran = function (id) { return ids.indexOf(id) >= 0; };
    var loo = D.leaveOneOut(S, cfg), flips = neutral ? [] : loo.filter(function (x) { return x.flips; }), sw = D.methodSweep(S, { exclude: cfg.exclude }), odd = neutral ? [] : sw.filter(function (x) { return x.side !== side; });
    var checks = D.checks(S, cfg, inp.egger || null, scale), kept = S.filter(function (s, i) { return cfg.exclude.indexOf(i) < 0; });
    var zero = kept.filter(function (s) { return s.zero; }).length, out = { methods: [], results: [], limitations: [], plain: [], todo: TODO.slice(), refs: [], grade: 0 };
    function add(sec, t, src) { out[sec].push({ t: t, src: src }); }
    function ref(k) { if (out.refs.indexOf(REFS[k]) < 0) out.refs.push(REFS[k]); }

    /* ---- methods ---- */
    add("methods", "We pooled " + r.k + " " + (r.k === 1 ? "study" : "studies") + (inp.name && inp.name !== "All studies" ? " for the outcome " + inp.name : "") + " on the " + (SCALE[measure] || (ratio ? "log " : "") + mname) + " scale" + (ratio ? " and report results as " + (EVENT[measure] ? mname + "s" : "ratios") + " after back-transformation" : SCALE[measure] ? " and report results as " + mname + "s after back-transformation" : "") + ".", "data and measure");
    add("methods", cfg.method === "FE" ? "We used a fixed-effect (common-effect) model, which assumes one true effect shared by all studies." : "We used a random-effects model, estimating between-study variance by " + METHOD[cfg.method] + (r.knha ? " and giving confidence intervals with the Hartung-Knapp adjustment (t distribution, k - 1 degrees of freedom)." : " and giving Wald (normal) confidence intervals."), "settings: " + cfg.method + (r.knha ? "+HK" : ""));
    if (r.knha) ref("hk");
    if (r.pi) { add("methods", "We report a 95% prediction interval, which describes where the true " + (neutral ? "value" : "effect") + " in a new, similar study may lie (t distribution, k - 1 degrees of freedom).", "prediction interval"); ref("pi"); }
    add("methods", fe ? "Heterogeneity is reported as I\u00b2." : "Heterogeneity is reported as the between-study variance (\u03c4\u00b2) and I\u00b2.", "heterogeneity");
    if (cfg.exclude.length) add("methods", cfg.exclude.length + " " + (cfg.exclude.length === 1 ? "study was" : "studies were") + " left out of this analysis by the user: " + cfg.exclude.map(function (i) { return S[i].label; }).join(", ") + ".", "studies left out");
    var edge = kept.filter(function (s) { return s.edge; }).length;
    if (edge) add("methods", "Studies in which nobody or everybody had the event had 0.5 added to both counts (" + edge + " " + (edge === 1 ? "study" : "studies") + ").", "zero-cell correction");
    if (zero) add("methods", "Studies with a zero cell in a 2 x 2 table had 0.5 added to every cell (" + zero + " " + (zero === 1 ? "study" : "studies") + ").", "zero-cell correction");
    if (!neutral) add("methods", "As stability checks we repeated the main analysis " + (loo.length ? "leaving out each study in turn and " : "") + "under " + sw.length + " method settings (REML, DerSimonian-Laird, Paule-Mandel and maximum likelihood, each with and without Hartung-Knapp, and a fixed-effect model), and noted whether the interval moved across no effect.", "leave-one-out and method sweep");
    var names = function (list) { return list.map(function (id) { return RAN[id] || id; }).join(", "); }, among = function (list) { return ids.filter(function (id) { return list.indexOf(id) >= 0; }); };
    var sens = among(["estimators", "fixed", "loo", "robonly"]), expl = among(["robgroups", "egger", "trimfill", "cumulative"]);
    if (sens.length) add("methods", "Sensitivity analyses were: " + names(sens) + ".", "analysis plan");
    if (expl.length) add("methods", "Exploratory analyses were: " + names(expl) + ". They were not used to change the main result.", "analysis plan");
    if (inp.egger && !ran("egger")) add("methods", "Small-study effects were tested with Egger's regression, which this software runs whenever there are at least 10 studies.", "Egger");
    if (inp.egger || ran("egger")) ref("egger"); if (ran("trimfill")) ref("tf");
    // planNotes()[0] is about when the plan was locked; the rest say what changed since.
    var later = plan ? plan.added || [] : [], changed = (inp.planNotes || []).slice(1);
    if (plan) {
      add("methods", plan.seen === false ? "The analyses" + (later.length ? " (other than those added later)" : "") + " were chosen and the plan was recorded in the software on " + plan.at.slice(0, 10) + " (fingerprint " + plan.fp + ") before any results were shown on this page." : "The plan was recorded in the software on " + plan.at.slice(0, 10) + " (fingerprint " + plan.fp + ") after results had already been shown, so it is not a pre-specified plan.", "plan record");
      if (later.length) add("methods", "Added after the plan was locked: " + names(later) + ".", "plan record");
      changed.forEach(function (t) { add("methods", t, "plan record"); });
    } else add("methods", "No analysis plan was recorded in this software.", "plan record");
    add("methods", "Analyses were run in the Ahmadmeta Review dashboard, whose pooling code is checked against the R package metafor.", "software"); ref("metafor");

    /* ---- results ---- */
    var dirWord = side === "down" ? "lower" : side === "up" ? "higher" : null;
    add("results", "The pooled " + mname + " from " + r.k + " " + (r.k === 1 ? "study" : "studies") + " was " + est + " (95% CI " + ci + ").", "pooled estimate");
    if (!neutral) add("results", side === "unclear" ? "The interval includes no effect, so the data are compatible with an effect in either direction and with none." : "The interval excludes no effect, indicating a " + dirWord + " " + (EVENT[measure] || "value") + " on average.", "interval versus no effect");
    add("results", (fe ? "I\u00b2 was " : "Between-study variance was \u03c4\u00b2 = " + tau2 + " and I\u00b2 = ") + f(r.I2, 0) + "%." + (r.pi ? " The 95% prediction interval was " + num(r.pi.lo) + " to " + num(r.pi.hi) + "." : ""), "heterogeneity and prediction interval");
    var cr = (measure === "OR" || measure === "RR") ? D.controlRisk(S, cfg.exclude) : null, bl = inp.baseline > 0 && inp.baseline < 1000 ? inp.baseline : null, base = bl !== null ? bl : cr ? Math.round(cr.median * 10000) / 10 : null, ab = base ? D.absoluteRisk(measure, r, base / 1000) : null;
    var im = D.importance(r, inp.threshold, scale);
    if (im) add("results", "Against the authors' smallest effect that matters (effects between " + im.text[0] + " and " + im.text[1] + " counted as too small), " + { beyond: "the whole 95% interval lay " + im.side + " that band.", small: "the interval did not contain the no-effect value but lay entirely inside the band, so the result is statistically clear yet smaller than the effect said to matter.", trivial: "the interval contained the no-effect value and lay entirely inside the band, so effects as large as the one said to matter were ruled out.", straddle: "the interval reached both trivial values and values that would matter, so the data could not say which side of the threshold the effect was on." }[im.kind], "importance threshold");
    if (ab) {
      var r1 = function (v) { v = Math.abs(v); return v >= 10 ? f(v, 0) : v >= 1 || v < 5e-4 ? f(v, 1) : String(Number(v.toPrecision(2))); }, sg = function (v) { return (v < 0 && Number(r1(v)) !== 0 ? "\u2212" : "") + r1(v); }, none = Number(r1(ab.diff)) === 0;
      add("results", "In absolute terms, taking " + base + " events per 1,000 without treatment (" + (bl !== null ? "the baseline risk chosen by the authors" : "the middle control-group risk across the studies") + "), the pooled result corresponds to " + (none ? "no change in" : r1(ab.diff) + (ab.diff < 0 ? " fewer" : " more")) + " events per 1,000 with treatment (95% CI " + sg(ab.lo) + " to " + sg(ab.hi) + (Math.min(ab.diff, ab.lo) < 0 ? "; negative is fewer" : "") + ")." + (ab.nntSigned ? " The number needed to treat for one " + (ab.nntSigned === "benefit" ? "fewer" : "more") + " event is about " + Math.ceil(ab.nnt - 1e-9) + " (95% CI " + Math.ceil(ab.nntLo - 1e-9) + " to " + Math.ceil(ab.nntHi - 1e-9) + ")." : " The interval includes no change, so no single number needed to treat is given."), "absolute terms");
    }
    if (!neutral && !flips.length && loo.length) add("results", "Leaving out any single study did not change the conclusion.", "leave-one-out");
    if (!neutral && flips.length) add("results", "The conclusion changed when " + flips.slice(0, 3).map(function (x) { return x.label; }).join(" or ") + (flips.length > 3 ? " or any of " + (flips.length - 3) + " more" : "") + " was left out.", "leave-one-out");
    if (!neutral) add("results", odd.length ? "The conclusion differed under " + odd.map(function (x) { return x.method + (x.knha ? " with Hartung-Knapp" : ""); }).join(", ") + "." : "All " + sw.length + " method settings tried gave the same conclusion.", "method sweep");
    if (inp.egger && !ran("egger")) add("results", "Egger's test for funnel asymmetry gave " + pv(inp.egger.p) + ".", "Egger");
    var rowText = function (q) { return q.label + ": " + num(q.mu) + " (" + num(q.lo) + " to " + num(q.hi) + ")"; };
    ids.forEach(function (id) {
      if (["fixed", "robonly", "robgroups", "egger", "trimfill"].indexOf(id) < 0) return;
      var run = D.runAnalysis(id, S, cfg), rows = run.rows.map(rowText).join("; ");
      if (rows || run.text) add("results", (id === "trimfill" ? "Trim and fill. " : "") + [rows && rows + ".", run.text].filter(Boolean).join(" "), "plan: " + id);
    });
    if (ran("cumulative")) add("results", "The cumulative meta-analysis is shown step by step in the report.", "plan: cumulative");

    /* ---- limitations ---- */
    if (r.k < 5) add("limitations", "Only " + r.k + " studies contributed, so " + (fe ? "heterogeneity is" : r.pi ? "the between-study variance and the prediction interval are" : "the between-study variance is") + " poorly estimated.", "number of studies");
    if (r.I2 >= 50) add("limitations", "I\u00b2 was " + f(r.I2, 0) + "% (50% or more is often read as notable heterogeneity), so one pooled number summarises studies that differ.", "heterogeneity");
    if (flips.length) add("limitations", "The conclusion depends on " + (flips.length === 1 ? "one study" : flips.length + " studies") + " (" + flips.slice(0, 3).map(function (x) { return x.label; }).join(", ") + ").", "leave-one-out");
    if (odd.length) add("limitations", "The conclusion depends on the statistical method: it differs in " + odd.length + " of " + sw.length + " settings tried.", "method sweep");
    if (r.hk && r.hk.low) add("limitations", "The Hartung-Knapp scaling factor was " + f(r.hk.q, 2) + " (below 1), which narrows the interval" + (r.hk.narrower ? ", here to less than the random-effects interval without this adjustment" : "") + "; with the factor held at 1 it is " + num(r.hk.lo) + " to " + num(r.hk.hi) + ".", "Hartung-Knapp");
    if (r.pi && (r.pi.lo < 0 && r.pi.hi > 0) && side !== "unclear" && !neutral) add("limitations", "Although the average effect is clear, the prediction interval includes no effect, so the true effect in a new, similar study could be none or in the other direction.", "prediction interval");
    if (r.k < 10) add("limitations", "With fewer than 10 studies, small-study effects (funnel asymmetry, possible reporting bias) cannot be assessed reliably, so none was tested.", "number of studies");
    else if (inp.egger && inp.egger.p < 0.1) add("limitations", "The funnel plot was asymmetric (Egger " + pv(inp.egger.p) + "); causes other than reporting bias are possible.", "Egger");
    if (!kept.some(function (s) { return s.rob; })) add("limitations", "Risk of bias was not supplied, so no analysis could account for study quality.", "rob column");
    if (ran("robgroups")) add("limitations", "Differences between risk-of-bias groups are observational comparisons across studies, are low-powered, and do not show that bias caused a difference.", "plan: robgroups");
    var nex = D.multiplicity(D.suggest(S, cfg), ids); if (nex > 1) add("limitations", nex + " exploratory analyses were run, which raises the chance of a finding that arose by chance.", "multiplicity");
    if (!plan || plan.seen !== false) add("limitations", plan ? "The analyses were not specified before the results were seen on this page." : "This software holds no record that the analyses were specified before the results were seen; a registered protocol, if there is one, should be cited.", "plan record");
    else if (later.length || changed.length) add("limitations", "Some analyses or settings were decided after the plan was locked.", "plan record");
    if (zero || edge) add("limitations", "Zero-cell corrections can influence results when events are rare.", "zero cells");
    if (ab) add("limitations", "The absolute figures depend on the assumed baseline risk, which was treated as known; at a different baseline the same ratio gives a different absolute change.", "absolute terms");
    add("limitations", "The stability checks reported here are computed from the data. They are not a rating of the certainty of the evidence, which also depends on risk of bias, indirectness, imprecision and publication bias judged by the authors.", "scope");
    add("limitations", "Results rest on the data as entered; they were not checked against the original reports by this software.", "scope");

    /* ---- plain-language summary ---- */
    var pct = ratio && EVENT[measure] ? Math.abs(1 - show(r.mu)) * 100 : null, was = EVENT[measure] === "odds" ? " were " : " was ";
    var size = pct === null ? "" : (pct < 0.1 ? "less than 0.1" : (side === "unclear" ? "" : "about ") + f(pct, pct >= 10 ? 0 : 1)) + "% " + (r.mu < 0 ? "lower" : "higher");
    add("plain", "We combined the results of " + r.k + " " + (r.k === 1 ? "study" : "studies") + (inp.name && inp.name !== "All studies" ? " on " + inp.name : "") + ".", "number of studies");
    if (neutral) add("plain", "On average the result was " + est + ".", "estimate");
    else if (side === "unclear") add("plain", (pct !== null ? "On average the " + EVENT[measure] + was + size + " in the first group than in the second" : "The average result was " + est) + ", but the studies could not tell this apart from no difference at all.", "estimate and interval");
    else add("plain", pct !== null ? "On average the " + EVENT[measure] + was + size + " in the first group than in the second." : "The average result was " + est + ", which is " + dirWord + " than no effect.", "estimate and interval");
    add("plain", "The likely range runs from " + num(r.lo) + " to " + num(r.hi) + (ratio ? " (a value of 1 means no difference)." : neutral ? "." : " (a value of 0 means no " + (measure === "ZCOR" ? "link" : "difference") + ")."), "interval");
    if (r.I2 >= 50) add("plain", "The studies did not agree closely with each other, so the true result may be different in different settings.", "heterogeneity");
    if (flips.length) add("plain", "The answer changes if " + (flips.length === 1 ? "one particular study is" : "some studies are") + " left out.", "leave-one-out");
    else if (!neutral && !odd.length && loo.length) add("plain", "The answer did not change when we left out any one study or used the other methods we tried.", "leave-one-out and method sweep");
    if (r.k < 5) add("plain", "There were only " + r.k + " studies, which is too few to judge well how much studies differ.", "number of studies");
    add("plain", "This summary describes the numbers. It does not tell anyone what to do, and it does not rate how much confidence to place in the evidence.", "scope");
    out.grade = grade(out.plain.map(function (x) { return x.t; }).join(" "));
    out.checks = checks; return out;
  }
  /* Edited text coming back from a saved report: only the four known sections, plain strings, bounded. */
  function cleanEdits(e) {
    var out = {}; if (!e || typeof e !== "object") return out;
    // "<section>_of" is the fingerprint of the computed text the author was editing, so that a later change in the numbers can be noted.
    Object.keys(e).forEach(function (k) { if (!/^\d{1,3}$/.test(k) || !e[k] || typeof e[k] !== "object") return; var o = {}; ["methods", "results", "limitations", "plain"].forEach(function (s) { if (typeof e[k][s] === "string") { o[s] = e[k][s].slice(0, 20000); if (/^[0-9a-f]{8}$/.test(e[k][s + "_of"])) o[s + "_of"] = e[k][s + "_of"]; } }); if (Object.keys(o).length) out[k] = o; });
    return out;
  }
  function computed(out, key) { return out[key].map(function (x) { return x.t; }).join(" "); }
  function textKey(t) { return D.planFingerprint([], t); }
  function stale(edits, out, key) { return !!edits && edits[key] !== undefined && edits[key + "_of"] !== textKey(computed(out, key)); }
  var api = { write: write, computed: computed, textKey: textKey, stale: stale, cleanEdits: cleanEdits, grade: grade, TODO: TODO };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmReviewText = api;
})(typeof window !== "undefined" ? window : globalThis);
