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
    return { k: use.length, method: method, knha: knha, mu: f.mu, se: f.se, lo: f.ciLo, hi: f.ciHi, tau2: f.tau2, I2: f.I2, Q: f.Q, pi: pi ? { lo: pi.lo, hi: pi.hi } : null };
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

  /* Share link: the data and the settings, kept in the address after #, so nothing leaves the browser. */
  function encodeState(st) {
    var json = JSON.stringify(st), b;
    if (typeof Buffer !== "undefined") b = Buffer.from(json, "utf8").toString("base64");
    else b = btoa(unescape(encodeURIComponent(json)));
    return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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
        exclude: indices(o.exclude), excludeAll: excl };
    } catch (e) { return null; }
  }

  var api = { METHODS: METHODS, back: back, nullOf: nullOf, fit: fit, side: side, leaveOneOut: leaveOneOut, methodSweep: methodSweep, cumulative: cumulative, checks: checks, specCurve: specCurve, verdict: verdict, encodeState: encodeState, decodeState: decodeState };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmReviewDash = api;
})(typeof window !== "undefined" ? window : globalThis);
