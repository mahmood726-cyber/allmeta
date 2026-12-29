/* shared/review-dashboard-text.js — methods, results, limitations and a plain-language summary for the Review dashboard.
 * Every sentence is built from numbers computed by shared/review-dashboard-core.js (and so shared/ma-core.js) for the data on the page,
 * and carries `src`, the name of what it was computed from. Nothing is added that the page did not compute: judgements about search,
 * risk of bias, certainty and what the result means for care are the author's, and are listed in `todo`.
 */
(function (global) {
  "use strict";
  var D = global.AlmReviewDash || (typeof require !== "undefined" ? require("./review-dashboard-core.js") : null);
  function f(x, d) { return isFinite(x) ? x.toFixed(d === undefined ? 2 : d) : "n/a"; }
  var NAME = { OR: "odds ratio", RR: "risk ratio", HR: "hazard ratio", RD: "risk difference", SMD: "standardised mean difference", MD: "mean difference", ZCOR: "correlation (Fisher z)", PLO: "proportion (logit)" };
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
    var ci = f(show(r.lo)) + " to " + f(show(r.hi)), est = f(show(r.mu));
    var plan = inp.plan || null, ids = plan ? plan.ids.concat(plan.added || []) : [], ran = function (id) { return ids.indexOf(id) >= 0; };
    var loo = D.leaveOneOut(S, cfg), flips = loo.filter(function (x) { return x.flips; }), sw = D.methodSweep(S, { exclude: cfg.exclude }), odd = sw.filter(function (x) { return x.side !== side; });
    var checks = D.checks(S, cfg, inp.egger || null), kept = S.filter(function (s, i) { return cfg.exclude.indexOf(i) < 0; });
    var zero = kept.filter(function (s) { return s.zero; }).length, out = { methods: [], results: [], limitations: [], plain: [], todo: TODO.slice(), refs: [], grade: 0 };
    function add(sec, t, src) { out[sec].push({ t: t, src: src }); }
    function ref(k) { if (out.refs.indexOf(REFS[k]) < 0) out.refs.push(REFS[k]); }

    /* ---- methods ---- */
    add("methods", "We pooled " + r.k + " " + (r.k === 1 ? "study" : "studies") + (inp.name && inp.name !== "All studies" ? " for the outcome " + inp.name : "") + " on the " + (ratio ? "log " : "") + mname + " scale" + (ratio ? " and report results as " + (measure === "OR" || measure === "RR" || measure === "HR" ? measure : "ratios") + " after back-transformation" : "") + ".", "data and measure");
    add("methods", cfg.method === "FE" ? "We used a fixed-effect (common-effect) model, which assumes one true effect shared by all studies." : "We used a random-effects model, estimating between-study variance by " + METHOD[cfg.method] + (r.knha ? " and giving confidence intervals with the Hartung-Knapp adjustment (t distribution, k - 1 degrees of freedom)." : " and giving Wald (normal) confidence intervals."), "settings: " + cfg.method + (r.knha ? "+HK" : ""));
    if (r.knha) ref("hk");
    if (r.pi) { add("methods", "We report a 95% prediction interval, which describes where the true effect in a new, similar study may lie.", "prediction interval"); ref("pi"); }
    add("methods", "Heterogeneity is reported as the between-study variance (\u03c4\u00b2) and I\u00b2.", "heterogeneity");
    if (cfg.exclude.length) add("methods", cfg.exclude.length + " " + (cfg.exclude.length === 1 ? "study was" : "studies were") + " left out of this analysis by the user: " + cfg.exclude.map(function (i) { return S[i].label; }).join(", ") + ".", "studies left out");
    if (zero) add("methods", "Studies with a zero cell in a 2 x 2 table had 0.5 added to every cell (" + zero + " " + (zero === 1 ? "study" : "studies") + ").", "zero-cell correction");
    var sens = []; if (ran("estimators")) sens.push("other between-study variance estimators"); if (ran("fixed")) sens.push("a fixed-effect model"); if (ran("loo")) sens.push("leaving each study out in turn"); if (ran("robonly")) sens.push("restriction to studies at low risk of bias");
    if (sens.length) add("methods", "Sensitivity analyses were: " + sens.join(", ") + ".", "analysis plan");
    var expl = []; if (ran("robgroups")) expl.push("a comparison of risk-of-bias groups"); if (ran("egger")) { expl.push("Egger's regression test for small-study effects"); ref("egger"); } if (ran("trimfill")) { expl.push("trim and fill"); ref("tf"); } if (ran("cumulative")) expl.push("a cumulative meta-analysis");
    if (expl.length) add("methods", "Exploratory analyses were: " + expl.join(", ") + ". They were not used to change the main result.", "analysis plan");
    if (plan) add("methods", plan.seen === false ? "The analyses were chosen and the plan was recorded in the software on " + plan.at.slice(0, 10) + " (fingerprint " + plan.fp + ") before any results were shown." : "The plan was recorded in the software on " + plan.at.slice(0, 10) + " (fingerprint " + plan.fp + ") after results had already been shown, so it is not a pre-specified plan." + ((plan.added || []).length ? " Analyses added later were: " + plan.added.join(", ") + "." : ""), "plan record");
    else add("methods", "No analysis plan was recorded in the software, so every analysis reported here should be read as exploratory.", "plan record");
    add("methods", "Analyses were run in the Ahmadmeta Review dashboard, whose pooling code is checked against the R package metafor.", "software"); ref("metafor");

    /* ---- results ---- */
    var dirWord = side === "down" ? "lower" : side === "up" ? "higher" : null;
    add("results", "The pooled " + mname + " from " + r.k + " " + (r.k === 1 ? "study" : "studies") + " was " + est + " (95% CI " + ci + ").", "pooled estimate");
    if (!neutral) add("results", side === "unclear" ? "The interval includes no effect, so the data are compatible with benefit, harm or no difference." : "The interval excludes no effect, indicating a " + dirWord + " " + (EVENT[measure] || "value") + " on average.", "interval versus no effect");
    add("results", "Between-study variance was \u03c4\u00b2 = " + f(r.tau2, 3) + " and I\u00b2 = " + f(r.I2, 0) + "%." + (r.pi ? " The 95% prediction interval was " + f(show(r.pi.lo)) + " to " + f(show(r.pi.hi)) + "." : ""), "heterogeneity and prediction interval");
    if (!neutral && !flips.length && loo.length) add("results", "Leaving out any single study did not change the conclusion.", "leave-one-out");
    if (!neutral && flips.length) add("results", "The conclusion changed when " + flips.slice(0, 3).map(function (x) { return x.label; }).join(", ") + (flips.length > 3 ? " or " + (flips.length - 3) + " other(s)" : "") + " was left out.", "leave-one-out");
    if (!neutral) add("results", odd.length ? "The conclusion differed under " + odd.map(function (x) { return x.method + (x.knha ? " with Hartung-Knapp" : ""); }).join(", ") + "." : "All " + sw.length + " method settings tried gave the same conclusion.", "method sweep");
    ids.forEach(function (id) {
      if (["robonly", "robgroups", "egger", "trimfill"].indexOf(id) < 0) return;
      var run = D.runAnalysis(id, S, cfg); if (run && run.text) add("results", (id === "robonly" && run.rows[0] ? run.rows[0].label + ": " + f(show(run.rows[0].mu)) + " (" + f(show(run.rows[0].lo)) + " to " + f(show(run.rows[0].hi)) + "). " : "") + run.text, "plan: " + id);
      else if (run && run.rows[0]) add("results", run.rows[0].label + ": " + f(show(run.rows[0].mu)) + " (" + f(show(run.rows[0].lo)) + " to " + f(show(run.rows[0].hi)) + ").", "plan: " + id);
    });

    /* ---- limitations ---- */
    if (r.k < 5) add("limitations", "Only " + r.k + " studies contributed, so the between-study variance and the prediction interval are poorly estimated.", "number of studies");
    if (r.I2 >= 50) add("limitations", "Heterogeneity was " + (r.I2 >= 75 ? "high" : "moderate") + " (I\u00b2 " + f(r.I2, 0) + "%), so one pooled number summarises studies that differ.", "heterogeneity");
    if (flips.length) add("limitations", "The conclusion depends on " + (flips.length === 1 ? "one study" : flips.length + " studies") + " (" + flips.slice(0, 3).map(function (x) { return x.label; }).join(", ") + ").", "leave-one-out");
    if (odd.length) add("limitations", "The conclusion depends on the statistical method chosen.", "method sweep");
    if (r.pi && (r.pi.lo < 0 && r.pi.hi > 0) && side !== "unclear" && !neutral) add("limitations", "Although the average effect is clear, the prediction interval includes no effect, so a new study could find none.", "prediction interval");
    if (r.k < 10) add("limitations", "With fewer than 10 studies, small-study effects (funnel asymmetry, possible reporting bias) cannot be assessed reliably, so none was tested.", "number of studies");
    else if (inp.egger && inp.egger.p < 0.1) add("limitations", "The funnel plot was asymmetric (Egger p = " + f(inp.egger.p, 3) + "); causes other than reporting bias are possible.", "Egger");
    if (!kept.some(function (s) { return s.rob; })) add("limitations", "Risk of bias was not supplied, so no analysis could account for study quality.", "rob column");
    if (ran("robgroups")) add("limitations", "Differences between risk-of-bias groups are observational comparisons across studies, are low-powered, and do not show that bias caused a difference.", "plan: robgroups");
    var nex = D.multiplicity(D.suggest(S, cfg), ids); if (nex > 1) add("limitations", nex + " exploratory analyses were run, which raises the chance of a finding that arose by chance.", "multiplicity");
    if (!plan || plan.seen !== false) add("limitations", "The analyses were not specified before the results were seen.", "plan record");
    if (zero) add("limitations", "Zero-cell corrections can influence results when events are rare.", "zero cells");
    add("limitations", "The stability checks reported here are computed from the data. They are not a rating of the certainty of the evidence, which also depends on risk of bias, indirectness, imprecision and publication bias judged by the authors.", "scope");
    add("limitations", "Results rest on the data as entered; they were not checked against the original reports by this software.", "scope");

    /* ---- plain-language summary ---- */
    var up = est, pct = ratio && EVENT[measure] ? Math.abs(1 - show(r.mu)) * 100 : null;
    add("plain", "We combined the results of " + r.k + " " + (r.k === 1 ? "study" : "studies") + (inp.name && inp.name !== "All studies" ? " on " + inp.name : "") + ".", "number of studies");
    if (neutral) add("plain", "On average the result was " + est + ", and the likely range is " + ci + ".", "estimate");
    else if (side === "unclear") add("plain", "On average there was " + (pct !== null ? "a " + f(pct, pct >= 10 ? 0 : 1) + "% " + (show(r.mu) < 1 ? "lower" : "higher") + " " + EVENT[measure] : "a small difference") + ", but the studies could not tell this apart from no difference at all.", "estimate and interval");
    else add("plain", pct !== null ? "On average the " + EVENT[measure] + (EVENT[measure] === "odds" ? " were" : " was") + " about " + f(pct, pct >= 10 ? 0 : 1) + "% " + dirWord + " in the first group than in the second." : "On average the result was " + dirWord + " than no effect (" + est + ").", "estimate and interval");
    add("plain", "The likely range runs from " + f(show(r.lo)) + " to " + f(show(r.hi)) + (ratio ? " (a value of 1 means no difference)." : neutral ? "." : " (a value of 0 means no difference)."), "interval");
    if (r.I2 >= 50) add("plain", "The studies did not agree closely with each other, so the true effect may be different in different settings.", "heterogeneity");
    if (flips.length) add("plain", "The answer changes if " + (flips.length === 1 ? "one particular study is" : "some studies are") + " left out, so it should be treated with caution.", "leave-one-out");
    else if (!neutral && !odd.length && loo.length) add("plain", "The answer did not change when we left out any one study or used other reasonable methods.", "leave-one-out and method sweep");
    if (r.k < 5) add("plain", "Only a few studies were available, so there is a lot of uncertainty.", "number of studies");
    add("plain", "This summary describes the numbers. It does not tell anyone what to do, and it does not rate how much confidence to place in the evidence.", "scope");
    out.grade = grade(out.plain.map(function (x) { return x.t; }).join(" "));
    out.checks = checks; return out;
  }
  /* Edited text coming back from a saved report: only the four known sections, plain strings, bounded. */
  function cleanEdits(e) {
    var out = {}; if (!e || typeof e !== "object") return out;
    Object.keys(e).forEach(function (k) { if (!/^\d{1,3}$/.test(k) || !e[k] || typeof e[k] !== "object") return; var o = {}; ["methods", "results", "limitations", "plain"].forEach(function (s) { if (typeof e[k][s] === "string") o[s] = e[k][s].slice(0, 20000); }); if (Object.keys(o).length) out[k] = o; });
    return out;
  }
  var api = { write: write, cleanEdits: cleanEdits, grade: grade, TODO: TODO };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmReviewText = api;
})(typeof window !== "undefined" ? window : globalThis);
