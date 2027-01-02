/* shared/review-dashboard-core.js — the arithmetic behind the Review dashboard (review-dashboard/index.html).
 * Pure functions on studies [{label, yi, vi, year?}] on the analysis scale (log for ratios). Pooling is shared/ma-core.js,
 * so every number here is one the other pages would also show for the same studies and settings.
 * Nothing here decides for the reader: it reports whether the conclusion changes when a study is left out or the method is switched.
 */
(function (global) {
  "use strict";
  var core = function () { return global.AlmMaCore || (typeof require !== "undefined" ? require("./ma-core.js") : null); };
  var METHODS = ["REML", "DL", "PM", "ML", "FE"];
  function back(v, scale) { return scale === "log" ? Math.exp(v) : scale === "fisher" ? Math.tanh(v) : scale === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
  function nullOf(scale) { return scale === "log" ? 1 : scale === "logit" ? null : 0; }

  /* Pool the studies that are switched on. cfg: {method, knha, exclude:[indices]} */
  function fit(studies, cfg) {
    cfg = cfg || {}; var ex = {}; (cfg.exclude || []).forEach(function (i) { ex[i] = true; });
    var use = studies.filter(function (s, i) { return !ex[i]; });
    if (use.length < 2) return null;
    var yi = use.map(function (s) { return s.yi; }), vi = use.map(function (s) { return s.vi; });
    var method = cfg.method || "REML", knha = cfg.knha !== false && method !== "FE";
    var f = core().pool(yi, vi, { method: method, knha: knha });
    var pi = (use.length >= 3 && method !== "FE") ? core().predictionInterval({ mu: f.mu, se: f.se, tau2: f.tau2, k: use.length }) : null;
    /* Hartung-Knapp scaling factor q: below 1 it narrows the interval, which can be too optimistic. Because the t distribution widens it, the result is not always
       narrower than the unadjusted interval: `narrower` says so. `low`: q below 1 after rounding to two decimals (Paule-Mandel gives q = 1 apart from rounding error).
       lo, hi = the same interval with q held at 1 (Roever, Knapp & Friede 2015). */
    var hk = null;
    if (knha && use.length >= 3) { var f0 = core().pool(yi, vi, { method: method, knha: false }), ff = core().pool(yi, vi, { method: method, knha: true, knhaFloor: true }); if (f0 && f0.se > 0 && isFinite(f.se)) { var q = (f.se / f0.se) * (f.se / f0.se); hk = { q: q, low: q < 0.995, narrower: f.ciHi - f.ciLo < f0.ciHi - f0.ciLo, lo: ff.ciLo, hi: ff.ciHi, waldLo: f0.ciLo, waldHi: f0.ciHi }; } }
    return { k: use.length, method: method, knha: knha, hk: hk, mu: f.mu, se: f.se, lo: f.ciLo, hi: f.ciHi, tau2: f.tau2, I2: f.I2, Q: f.Q, pi: pi ? { lo: pi.lo, hi: pi.hi } : null };
  }
  /* "down" / "up": the whole interval is on one side of no effect; "unclear": it contains no effect. Always on the analysis scale (null = 0). */
  function side(f) { return f.hi < 0 ? "down" : f.lo > 0 ? "up" : "unclear"; }

  function leaveOneOut(studies, cfg) {
    var base = fit(studies, cfg), skip = {}; (cfg.exclude || []).forEach(function (i) { skip[i] = true; });
    if (!base) return [];
    var out = [];
    studies.forEach(function (s, i) {
      if (skip[i]) return;
      var f = fit(studies, { method: cfg.method, knha: cfg.knha, exclude: (cfg.exclude || []).concat([i]) });
      if (!f) return;
      out.push({ index: i, label: s.label, fit: f, shift: f.mu - base.mu, flips: side(f) !== side(base) });
    });
    return out;
  }

  /* Same studies, each estimator with and without Hartung-Knapp: does the conclusion move? */
  function methodSweep(studies, cfg) {
    var out = [];
    METHODS.forEach(function (m) {
      [false, true].forEach(function (k) {
        if (m === "FE" && k) return;
        var f = fit(studies, { method: m, knha: k, exclude: cfg.exclude });
        if (f) out.push({ method: m, knha: k, fit: f, side: side(f) });
      });
    });
    return out;
  }

  /* Every analysis a reader could defend at once: each method setting, with all studies and with each one study left out.
   * Sorted by estimate, so the spread of answers is one picture (a specification curve). */
  function specCurve(studies, cfg) {
    var skip = {}, out = [];
    (cfg.exclude || []).forEach(function (i) { skip[i] = true; });
    var drops = [null]; studies.forEach(function (s, i) { if (!skip[i]) drops.push(i); });
    METHODS.forEach(function (m) { [false, true].forEach(function (k) {
      if (m === "FE" && k) return;
      drops.forEach(function (d) {
        var f = fit(studies, { method: m, knha: k, exclude: (cfg.exclude || []).concat(d === null ? [] : [d]) });
        if (f) out.push({ method: m, knha: k, dropped: d, fit: f, side: side(f) });
      });
    }); });
    out.sort(function (a, b) { return a.fit.mu - b.fit.mu; });
    var n = out.length, cnt = { down: 0, up: 0, unclear: 0 }; out.forEach(function (x) { cnt[x.side]++; });
    return { items: out, n: n, counts: cnt };
  }

  /* Studies in order (by year when every study has one), pooled one more at a time from the second. */
  function cumulative(studies, cfg) {
    var idx = studies.map(function (s, i) { return i; }).filter(function (i) { return (cfg.exclude || []).indexOf(i) < 0; });
    var byYear = idx.every(function (i) { return isFinite(studies[i].year); });
    if (byYear) idx.sort(function (a, b) { return studies[a].year - studies[b].year || a - b; });
    var out = [];
    for (var n = 2; n <= idx.length; n++) {
      var f = fit(idx.slice(0, n).map(function (i) { return studies[i]; }), { method: cfg.method, knha: cfg.knha });
      out.push({ n: n, label: studies[idx[n - 1]].label, year: studies[idx[n - 1]].year, fit: f });
    }
    return { byYear: byYear, steps: out };
  }

  /* The plain lines. Each says what the result depends on, or that nothing tested moved it. */
  function verdict(studies, cfg, scale, egger) {
    var base = fit(studies, cfg), lines = [];
    if (!base) return [{ level: "warn", text: "At least two studies are needed." }];
    var neutral = nullOf(scale) === null, b = side(base), word = { down: "lower than", up: "higher than", unclear: "not clearly different from" }[b];
    if (neutral) lines.push({ level: "info", text: "Proportions have no value that means \"no effect\", so this page does not say whether a conclusion changes; compare the estimates and intervals themselves." });
    else lines.push({ level: "info", text: "With " + base.k + " studies the pooled effect is " + word + " no effect (the interval " + (b === "unclear" ? "includes" : "excludes") + " it)." });
    var loo = leaveOneOut(studies, cfg), flips = loo.filter(function (x) { return x.flips; });
    if (neutral) flips = loo = [];
    if (flips.length === 1) lines.push({ level: "warn", text: "One study drives this result: without " + flips[0].label + " the conclusion changes." });
    else if (flips.length > 1) lines.push({ level: "warn", text: "The conclusion changes when any one of " + flips.length + " studies is left out (" + flips.slice(0, 3).map(function (x) { return x.label; }).join(", ") + (flips.length > 3 ? ", ..." : "") + ")." });
    else if (loo.length) lines.push({ level: "ok", text: "Leaving out any single study does not change the conclusion." });
    var sw = methodSweep(studies, cfg), kinds = {}; sw.forEach(function (x) { kinds[x.side] = true; });
    if (neutral) { /* nothing to compare with */ }
    else if (Object.keys(kinds).length > 1) {
      var odd = sw.filter(function (x) { return x.side !== b; }).map(function (x) { return x.method + (x.method === "FE" ? "" : x.knha ? " with Hartung-Knapp" : " without Hartung-Knapp"); });
      lines.push({ level: "warn", text: "The conclusion depends on the method: it would be different with " + odd.join(", ") + "." });
    } else lines.push({ level: "ok", text: "All " + sw.length + " method settings tried (REML, DL, PM, ML, fixed effect, with and without Hartung-Knapp) give the same conclusion." });
    if (base.pi && !neutral) {
      var pb = base.pi.hi < 0 ? "down" : base.pi.lo > 0 ? "up" : "unclear";
      if (pb !== b) lines.push({ level: "warn", text: "A new study could land on the other side of no effect (the prediction interval includes it), even though the average is clear." });
    }
    if (base.k < 5) lines.push({ level: "warn", text: "Only " + base.k + " studies: the between-study spread is poorly estimated; read the intervals with care." });
    if (base.I2 >= 75) lines.push({ level: "warn", text: "Heterogeneity is high (I\u00b2 " + base.I2.toFixed(0) + "%): the studies disagree more than chance explains." });
    if (egger === null || egger === undefined) { if (base.k < 10) lines.push({ level: "info", text: "Fewer than 10 studies: a funnel-asymmetry test would have too little power to be informative, so none is run." }); }
    else if (egger.p < 0.1) lines.push({ level: "warn", text: "The funnel is asymmetric (Egger p = " + egger.p.toFixed(3) + "); small studies give different effects from large ones. Reporting bias is one possible cause, not the only one." });
    else lines.push({ level: "ok", text: "No clear funnel asymmetry (Egger p = " + egger.p.toFixed(2) + ")." });
    return lines;
  }

  /* Seven stability checks for one outcome, each ok / mid / warn / na, with a plain reason. Signals, not a certainty rating:
   * GRADE needs judgements about risk of bias, indirectness and imprecision that no formula here makes. studies may carry .rob = "low"|"some"|"high". */
  function checks(studies, cfg, egger, scale) {
    var base = fit(studies, cfg); if (!base) return [];
    var b = side(base), out = [], neutral = nullOf(scale) === null, NONE = "proportions have no value that means \"no effect\"";
    function add(key, label, status, detail) { out.push({ key: key, label: label, status: status, detail: detail }); }
    add("k", "Enough studies", base.k >= 10 ? "ok" : base.k >= 5 ? "mid" : "warn", base.k + " studies" + (base.k < 5 ? ": spread between studies is poorly estimated" : ""));
    var loo = leaveOneOut(studies, cfg), flips = loo.filter(function (x) { return x.flips; });
    if (neutral || !loo.length) add("loo", "Holds if any one study is dropped", "na", neutral ? NONE : "only " + base.k + " studies: none can be dropped");
    else add("loo", "Holds if any one study is dropped", flips.length ? "warn" : "ok", flips.length ? "changes without " + flips.slice(0, 2).map(function (x) { return x.label; }).join(" or ") + (flips.length > 2 ? " (or " + (flips.length - 2) + " more)" : "") : "no single study changes the conclusion");
    var odd = methodSweep(studies, { exclude: cfg.exclude }).filter(function (x) { return x.side !== b; });
    if (neutral) add("method", "Holds under other methods", "na", NONE);
    else add("method", "Holds under other methods", odd.length ? "warn" : "ok", odd.length ? odd.length + " of the 9 method settings " + (odd.length === 1 ? "gives" : "give") + " a different conclusion" : "all method settings agree");
    var pb = base.pi ? (base.pi.hi < 0 ? "down" : base.pi.lo > 0 ? "up" : "unclear") : null;
    add("pi", "A new study would likely agree", neutral || pb === null || b === "unclear" ? "na" : pb === b ? "ok" : "warn", neutral ? NONE : pb === null ? "no prediction interval" : b === "unclear" ? "the pooled interval already includes no effect" : pb === b ? "prediction interval stays on the same side" : "prediction interval includes no effect");
    add("i2", "Studies agree with each other", base.I2 < 50 ? "ok" : base.I2 < 75 ? "mid" : "warn", "I\u00b2 " + base.I2.toFixed(0) + "%");
    add("funnel", "No funnel asymmetry", base.k < 10 ? "na" : (egger && egger.p < 0.1) ? "warn" : "ok", base.k < 10 ? "fewer than 10 studies: not tested" : egger ? "Egger p = " + egger.p.toFixed(2) : "not tested");
    var hasRob = studies.some(function (s) { return s.rob; });
    if (hasRob) {
      var ex = {}; (cfg.exclude || []).forEach(function (i) { ex[i] = true; });
      var lowIdx = studies.map(function (s, i) { return i; }).filter(function (i) { return studies[i].rob === "low" && !ex[i]; });
      var low = lowIdx.length >= 2 ? fit(lowIdx.map(function (i) { return studies[i]; }), { method: cfg.method, knha: cfg.knha }) : null;
      add("rob", "Holds in low-risk-of-bias studies only", neutral || !low ? "na" : side(low) === b ? "ok" : "warn", neutral ? NONE : !low ? "fewer than two low-risk studies" : "low-risk only (" + low.k + " studies): " + (side(low) === b ? "same conclusion" : side(low) === "unclear" ? "the interval includes no effect" : "the interval excludes no effect on the " + (side(low) === "down" ? "lower" : "higher") + " side"));
    } else add("rob", "Holds in low-risk-of-bias studies only", "na", "no risk-of-bias column in the data");
    return out;
  }


  /* ---------- suggested analyses: each is offered, labelled, and run only on request ---------- */
  function lnGamma(x) { var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5], y = x, tt = x + 5.5, s = 1.000000000190015, j; tt -= (x + 0.5) * Math.log(tt); for (j = 0; j < 6; j++) { y++; s += c[j] / y; } return -tt + Math.log(2.5066282746310005 * s / x); }
  /* upper tail of the chi-square distribution (regularised upper incomplete gamma, series / continued fraction) */
  function chisqSf(q, df) {
    if (!(q > 0)) return 1; var a = df / 2, x = q / 2, i;
    if (x < a + 1) { var sum = 1 / a, del = sum, ap = a; for (i = 0; i < 500; i++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; } return 1 - sum * Math.exp(-x + a * Math.log(x) - lnGamma(a)); }
    var b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d, an;
    for (i = 1; i < 500; i++) { an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-14) break; }
    return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
  }
  var KIND = { planned: "Planned (primary)", sensitivity: "Sensitivity", exploratory: "Exploratory" };
  function groupsByRob(studies, ex) {
    var g = { low: [], some: [], high: [] };
    studies.forEach(function (s, i) { if (!ex[i] && g[s.rob]) g[s.rob].push(s); });
    return Object.keys(g).filter(function (k) { return g[k].length >= 2; }).map(function (k) { return { key: k, studies: g[k] }; });
  }
  function suggest(studies, cfg) {
    var ex = {}; (cfg.exclude || []).forEach(function (i) { ex[i] = true; });
    var k = studies.filter(function (s, i) { return !ex[i]; }).length, hasRob = studies.some(function (s) { return s.rob; }), allYear = studies.every(function (s, i) { return ex[i] || isFinite(s.year); });
    var low = studies.filter(function (s, i) { return !ex[i] && s.rob === "low"; }).length, grp = groupsByRob(studies, ex);
    function a(id, title, kind, why, ok, no) { return { id: id, title: title, kind: kind, why: why, available: !!ok, unavailable: ok ? null : no }; }
    return [
      a("primary", "Random-effects pooled estimate with prediction interval", "planned", "The question the review exists to answer; it is the one analysis that needs no justification beyond the design.", k >= 2, "Needs at least two studies."),
      a("estimators", "Other between-study variance estimators", "sensitivity", "Shows whether the answer depends on the choice of estimator (REML, DerSimonian-Laird, Paule-Mandel, maximum likelihood) and of the Hartung-Knapp adjustment.", k >= 2, "Needs at least two studies."),
      a("fixed", "Fixed-effect model", "sensitivity", "A common-effect estimate for comparison; it answers a narrower question and is not a substitute for the random-effects result.", k >= 2, "Needs at least two studies."),
      a("loo", "Leave one study out", "sensitivity", "Shows whether any single study carries the result.", k >= 3, "Needs at least three studies."),
      a("robonly", "Low-risk-of-bias studies only", "sensitivity", "Restricts to studies judged at low risk of bias.", hasRob && low >= 2, hasRob ? "Fewer than two low-risk studies." : "The data has no risk-of-bias column."),
      a("robgroups", "Compare risk-of-bias groups", "exploratory", "Tests whether effects differ between low, some-concerns and high-risk studies. Few studies per group makes this low-powered, and it is observational: studies were not randomised to their group.", grp.length >= 2, hasRob ? "Needs two risk-of-bias groups with at least two studies each." : "The data has no risk-of-bias column."),
      a("egger", "Small-study effects: Egger regression", "exploratory", "Looks for funnel asymmetry; low power below about 10 studies, and asymmetry has other causes besides reporting bias.", k >= 10, "Needs at least 10 studies."),
      a("trimfill", "Small-study effects: trim and fill", "exploratory", "Estimates how the result would change if asymmetry were due to missing studies; it makes strong assumptions and is best read as a sensitivity check.", k >= 10, "Needs at least 10 studies."),
      a("cumulative", "Cumulative meta-analysis", "exploratory", "Shows how the answer built up as evidence arrived; descriptive, not a test.", k >= 3 && allYear, k < 3 ? "Needs at least three studies." : "Not every study has a year.")
    ];
  }
  function pTxt(p) { return p < 0.001 ? "p < 0.001" : "p = " + p.toFixed(3); }
  function runAnalysis(id, studies, cfg) {
    var ex = {}; (cfg.exclude || []).forEach(function (i) { ex[i] = true; });
    var kept = studies.filter(function (s, i) { return !ex[i]; }), rows = [], text = "", extra = {};
    function row(label, f) { rows.push({ label: label, mu: f.mu, lo: f.lo !== undefined ? f.lo : f.ciLo, hi: f.hi !== undefined ? f.hi : f.ciHi }); }
    if (id === "primary") { var f = fit(studies, { method: "REML", knha: true, exclude: cfg.exclude }); if (f) { row("REML with Hartung-Knapp", f); if (f.pi) rows.push({ label: "Prediction interval", mu: f.mu, lo: f.pi.lo, hi: f.pi.hi }); text = "\u03c4\u00b2 " + f.tau2.toFixed(3) + ", I\u00b2 " + f.I2.toFixed(0) + "%."; } }
    else if (id === "estimators") methodSweep(studies, { exclude: cfg.exclude }).forEach(function (x) { if (x.method !== "FE") row(x.method + (x.knha ? " with Hartung-Knapp" : ""), x.fit); });
    else if (id === "fixed") { var g = fit(studies, { method: "FE", exclude: cfg.exclude }); if (g) row("Fixed effect", g); }
    else if (id === "loo") { var l = leaveOneOut(studies, { method: cfg.method, knha: cfg.knha, exclude: cfg.exclude }); l.forEach(function (x) { row("Without " + x.label + (x.flips ? "  (conclusion changes)" : ""), x.fit); }); if (cfg.scale !== undefined && nullOf(cfg.scale) === null) { rows.forEach(function (r) { r.label = r.label.replace("  (conclusion changes)", ""); }); extra.flips = 0; text = "Compare each row with the pooled estimate: proportions have no \"no effect\" value to change sides of."; }
      else { extra.flips = l.filter(function (x) { return x.flips; }).length; text = extra.flips ? extra.flips + " of " + l.length + " omissions change the conclusion." : "No single omission changes the conclusion."; } }
    else if (id === "robonly") { var lowS = kept.filter(function (s) { return s.rob === "low"; }), h = fit(lowS, { method: cfg.method, knha: cfg.knha }); if (h) { row("Low risk of bias only (" + lowS.length + " studies)", h); } }
    else if (id === "robgroups") {
      var gr = groupsByRob(studies, ex), fits = gr.map(function (q) { return { key: q.key, f: fit(q.studies, { method: cfg.method, knha: cfg.knha }), se: (fit(q.studies, { method: cfg.method, knha: false }) || {}).se }; }).filter(function (q) { return q.f; });
      // The test weighs the groups by standard errors without Hartung-Knapp: with two studies in a group that standard error can be close to zero by chance,
      // and a chi-square test built on it gave false alarms in about 20% of simulated reviews instead of 5%. The rows keep the interval chosen on the page.
      if (fits.length >= 2) { var sw = 0, sm = 0; fits.forEach(function (q) { var w = 1 / (q.se * q.se); sw += w; sm += w * q.f.mu; }); var mb = sm / sw, Q = 0; fits.forEach(function (q) { Q += Math.pow(q.f.mu - mb, 2) / (q.se * q.se); row({ low: "Low risk", some: "Some concerns", high: "High risk" }[q.key] + " (" + q.f.k + " studies)", q.f); });
        extra.Q = Q; extra.df = fits.length - 1; extra.p = chisqSf(Q, extra.df); text = "Test for subgroup differences: Q = " + Q.toFixed(2) + ", df = " + extra.df + ", " + pTxt(extra.p) + (cfg.knha !== false && cfg.method !== "FE" ? " (standard errors without the Hartung-Knapp adjustment, which is unstable in small groups)" : "") + ". Exploratory; interpret with the number of analyses run in mind."; }
    }
    else if (id === "egger") { var pts = kept.map(function (s) { return { y: s.yi, se: Math.sqrt(s.vi) }; }), e = (global.AlmEgger || (typeof require !== "undefined" ? require("./egger.js") : null)).eggerTest(pts); if (e) { extra.p = e.p; text = "Egger intercept " + e.intercept.toFixed(2) + " (SE " + e.se.toFixed(2) + "), " + pTxt(e.p) + "."; } else text = "Could not be computed (the studies are too alike in precision)."; }
    else if (id === "trimfill") {
      var TF = global.AlmTrimFill || (typeof require !== "undefined" ? require("./trimfill.js") : null), method = cfg.method === "FE" ? "FE" : (["DL", "PM", "REML"].indexOf(cfg.method) >= 0 ? cfg.method : "DL");
      if (!global.AlmMaCore) global.AlmMaCore = core(); // trimfill.js reads the pooling engine from here and otherwise falls back to a fixed-effect fit
      var r = TF.trimAndFill(kept.map(function (s) { return s.yi; }), kept.map(function (s) { return s.vi; }), { method: method });
      var u = fit(studies, { method: method, knha: false, exclude: cfg.exclude }); row("Observed studies (" + method + ")", u); row("After filling " + r.k0 + " missing", { mu: r.mu, lo: r.ciLo, hi: r.ciHi }); extra.k0 = r.k0; text = r.sideUndetermined ? "Not computed: all standard errors are equal, so there is no side on which studies could be missing." : r.k0 ? r.k0 + (r.k0 === 1 ? " study" : " studies") + " imputed." : "No studies imputed.";
    }
    else if (id === "cumulative") { var cu = cumulative(studies, { method: cfg.method, knha: cfg.knha, exclude: cfg.exclude }); cu.steps.forEach(function (s) { row(s.n + " studies" + (isFinite(s.year) ? ", to " + s.year : ""), s.fit); }); }
    return { id: id, rows: rows, text: text, extra: extra };
  }
  /* The plan is what was chosen before the results were shown. Its fingerprint ties the choice to the data. */
  function fnv(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ("00000000" + h.toString(16)).slice(-8); }
  function planFingerprint(ids, dataText) { return fnv(ids.slice().sort().join("|") + "#" + fnv(dataText)); }
  function settingsKey(cfg) { return cfg.method + "|" + (cfg.knha && cfg.method !== "FE" ? 1 : 0) + "|" + (cfg.exclude || []).slice().sort(function (a, b) { return a - b; }).join(","); }
  /* What must be said about a locked plan: whether results were already on screen, and whether data or settings changed since. */
  function planNotes(pl, dataText, cfg) {
    var out = [pl.seen === false ? "Locked before this page had shown any result." : "Locked after this page had already shown results, so it does not count as chosen in advance."];
    if (planFingerprint(pl.ids, dataText) !== pl.fp) out.push("The data or the plan are not the ones that were locked: the fingerprint does not match.");
    if (pl.set !== settingsKey(cfg)) out.push("The method or the studies left out were changed after the plan was locked; the results shown use the present settings.");
    return out;
  }
  function multiplicity(items, ids) { var n = 0; items.forEach(function (x) { if (ids.indexOf(x.id) >= 0 && x.kind === "exploratory") n++; }); return n; }

  /* Share link: the data and the settings, kept in the address after #, so nothing leaves the browser. */
  var PLAN_IDS = ["primary", "estimators", "fixed", "loo", "robonly", "robgroups", "egger", "trimfill", "cumulative"];
  /* A plan read from a link or a report: only known analysis ids, plain strings for the time and fingerprint. */
  function cleanPlan(pl) {
    var out = {}; if (!pl || typeof pl !== "object") return out;
    Object.keys(pl).forEach(function (k) {
      if (!/^\d{1,3}$/.test(k) || !pl[k] || typeof pl[k] !== "object") return; var x = pl[k], ids = Array.isArray(x.ids) ? x.ids.filter(function (i) { return PLAN_IDS.indexOf(i) >= 0; }) : [], added = Array.isArray(x.added) ? x.added.filter(function (i) { return PLAN_IDS.indexOf(i) >= 0; }) : [];
      if (!ids.length || typeof x.at !== "string" || !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(x.at)) return;
      out[k] = { ids: ids, added: added, at: x.at, fp: typeof x.fp === "string" && /^[0-9a-f]{8}$/.test(x.fp) ? x.fp : "", seen: x.seen !== false, set: typeof x.set === "string" && /^[A-Z]{2,4}\|[01]\|[\d,]*$/.test(x.set) ? x.set : "" };
    });
    return out;
  }
  function encodeState(st) {
    var json = JSON.stringify(st), b;
    if (typeof Buffer !== "undefined") b = Buffer.from(json, "utf8").toString("base64");
    else b = btoa(unescape(encodeURIComponent(json)));
    return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  /* Baseline risks the reader typed (events per 1,000), by outcome number; anything else in a link or a report is dropped. */
  function cleanBaselines(b) {
    var out = {}; if (b && typeof b === "object") Object.keys(b).forEach(function (k) { if (/^\d{1,3}$/.test(k) && typeof b[k] === "number" && b[k] >= 0.1 && b[k] < 1000) out[k] = b[k]; });
    return out;
  }
  /* Smallest effect that matters, as the reader typed it on the displayed scale (ratio scales: above 0, not 1; other scales: not 0), by outcome number. */
  function cleanThresholds(b) {
    var out = {}; if (b && typeof b === "object") Object.keys(b).forEach(function (k) { if (/^\d{1,3}$/.test(k) && typeof b[k] === "number" && isFinite(b[k]) && b[k] !== 0 && Math.abs(b[k]) < 1e6) out[k] = b[k]; }); return out;
  }
  function validThreshold(v, scale) { return typeof v === "number" && isFinite(v) && v !== 0 && Math.abs(v) < 1e6 && (scale !== "log" || (v > 0 && v !== 1)) && (scale !== "fisher" || Math.abs(v) < 1); }
  /* Where the pooled interval sits against the smallest effect that matters. The band is symmetric around no effect (ratio: t and 1/t).
     fitR is on the analysis scale, so a correlation threshold is taken to Fisher's z first. text: the band with enough decimals to show the
     threshold as typed and to keep both ends apart from no effect. Returns null for scales with no no-effect value. */
  function importance(fitR, thr, scale) {
    if (nullOf(scale) === null || !fitR || !validThreshold(thr, scale)) return null;
    var h = Math.abs(scale === "log" ? Math.log(thr) : scale === "fisher" ? Math.atanh(thr) : thr), lo = fitR.lo, hi = fitR.hi, inside = lo > -h && hi < h, beyond = hi < -h || lo > h, zero = lo <= 0 && hi >= 0;
    var band = [back(-h, scale), back(h, scale)], nul = nullOf(scale), near = Math.min(Math.abs(band[0] - nul), Math.abs(band[1] - nul), scale === "log" ? band[0] : Infinity);
    var typed = (/^-?\d+\.(\d+)$/.exec(String(thr)) || ["", ""])[1].length, d = Math.min(8, Math.max(2, Math.min(typed, 6), Math.ceil(-Math.log10(near)) + 1));
    return { kind: beyond ? "beyond" : inside ? (zero ? "trivial" : "small") : "straddle", side: beyond ? (lo > h ? "above" : "below") : null, band: band, text: band.map(function (v) { return v.toFixed(d); }) };
  }
  function decodeState(s) {
    try {
      var b = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (b.length % 4) b += "=";
      var json = typeof Buffer !== "undefined" ? Buffer.from(b, "base64").toString("utf8") : decodeURIComponent(escape(atob(b)));
      var o = JSON.parse(json);
      if (!o || typeof o.text !== "string") return null;
      var indices = function (a) { return Array.isArray(a) ? a.filter(function (i) { return Number.isInteger(i) && i >= 0 && i < 5000; }) : []; };
      var excl = {}; if (o.excludeAll && typeof o.excludeAll === "object") Object.keys(o.excludeAll).forEach(function (k) { if (/^\d{1,3}$/.test(k)) excl[k] = indices(o.excludeAll[k]); }); // studies left out, per outcome
      return { text: o.text.slice(0, 200000), method: METHODS.indexOf(o.method) >= 0 ? o.method : "REML", knha: o.knha !== false,
        outcome: Number.isInteger(o.outcome) && o.outcome >= 0 && o.outcome < 500 ? o.outcome : 0,
        exclude: indices(o.exclude), excludeAll: excl, baselines: cleanBaselines(o.baselines), thresholds: cleanThresholds(o.thresholds), plan: cleanPlan(o.plan) };
    } catch (e) { return null; }
  }

  /* Absolute terms for a ratio effect at an assumed baseline (control-group) risk p0 (0 to 1). measure: "OR" or "RR" only; r: {mu, lo, hi} on the log scale.
     Returns events per 1,000 without and with treatment, the change per 1,000 with its interval, and a number needed to treat (benefit) or harm only when the interval keeps one sign. */
  function absoluteRisk(measure, r, p0) {
    if ((measure !== "OR" && measure !== "RR") || !r || !(p0 > 0 && p0 < 1)) return null;
    var P1 = function (v) { var x = Math.exp(v); return measure === "OR" ? x * p0 / (1 - p0 + x * p0) : Math.min(1, x * p0); };
    var d = function (v) { return (P1(v) - p0) * 1000; }, mu = d(r.mu), lo = d(r.lo), hi = d(r.hi), one = lo > 0 || hi < 0;
    return { base: p0 * 1000, treated: P1(r.mu) * 1000, diff: mu, lo: lo, hi: hi, nnt: mu !== 0 ? 1000 / Math.abs(mu) : null, nntSigned: one ? (mu < 0 ? "benefit" : "harm") : null, nntLo: one ? 1000 / Math.max(Math.abs(lo), Math.abs(hi)) : null, nntHi: one ? 1000 / Math.min(Math.abs(lo), Math.abs(hi)) : null };
  }
  /* Median control-group risk (and range) over the studies in use; studies carry c0 when the data were 2x2 counts. */
  function controlRisk(studies, exclude) {
    var ex = {}; (exclude || []).forEach(function (i) { ex[i] = true; });
    var v = studies.filter(function (x, i) { return !ex[i] && isFinite(x.c0); }).map(function (x) { return x.c0; }).sort(function (a, b) { return a - b; }); if (!v.length) return null;
    var m = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2; return { median: m, min: v[0], max: v[v.length - 1], n: v.length };
  }
  var api = { importance: importance, validThreshold: validThreshold, cleanThresholds: cleanThresholds, absoluteRisk: absoluteRisk, controlRisk: controlRisk, cleanBaselines: cleanBaselines, METHODS: METHODS, back: back, nullOf: nullOf, fit: fit, side: side, leaveOneOut: leaveOneOut, methodSweep: methodSweep, cumulative: cumulative, checks: checks, suggest: suggest, cleanPlan: cleanPlan, PLAN_IDS: PLAN_IDS, runAnalysis: runAnalysis, chisqSf: chisqSf, planFingerprint: planFingerprint, planNotes: planNotes, settingsKey: settingsKey, multiplicity: multiplicity, KIND: KIND, specCurve: specCurve, verdict: verdict, encodeState: encodeState, decodeState: decodeState };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmReviewDash = api;
})(typeof window !== "undefined" ? window : globalThis);
