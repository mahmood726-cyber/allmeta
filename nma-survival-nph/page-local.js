/* Page-local presentation and export helpers. No statistical estimators. */
(function (global) {
  "use strict";
  function pooledHeading(ref) { return "Pooled vs " + ref + " (IV log-HR over available reference-compatible intervals)"; }
  function hrWarning(e) {
    var vals = [e.logHR, e.logHR - 1.959963984540054 * e.se, e.logHR + 1.959963984540054 * e.se].map(Math.exp);
    if (vals.some(function (v) { return !isFinite(v) || v === 0; })) return "HR or confidence limit outside numeric range; use log-HR and SE.";
    if (vals.some(function (v) { return v.toFixed(3) === "0.000"; })) return "Positive HR or confidence limit rounds to zero; use log-HR and SE.";
    return "";
  }
  function snapshot(rawInput, state) {
    if (!state || !state.res) throw new Error("No current analysis to export; fix the input first.");
    return JSON.stringify({ schema: "nma-survival-nph-analysis-v1", rawInput: rawInput, analysis: state }, function (key, value) {
      if (typeof value === "number" && !isFinite(value)) throw new Error("Cannot export non-finite result: " + key);
      return value;
    }, 2);
  }
  function createRevision() {
    var revision = 0;
    return { current: function () { return revision; }, invalidate: function () { revision++; }, isCurrent: function (token) { return token === revision; } };
  }
  function webRUnavailable(protocol) {
    return protocol === "file:" ? "WebR needs an HTTP(S) server with its runtime and packages; use Download R script for local files." : "";
  }
  function intervalHeading(iv, block, opts) {
    return "Interval " + iv + " — vs " + block.refTreat + (opts.model === "re" ? " (" + (opts.method || "DL") + ", τ²=" + block.tau2.toFixed(4) + ")" : "");
  }
  // Says, beside the result, where the continuity correction went and how far the other choice would move the pooled
  // log-HRs. Display only: the numbers shown come from fit() unchanged. `engine` is AlmNmaSurvivalNPH.
  function correctionSummary(rows, opts, engine) {
    var cc = opts.cc == null ? 0.5 : opts.cc, mode = opts.ccTo === "only0" ? "only0" : "all";
    var groups = {}, total = 0, zero = 0;
    rows.forEach(function (r) { var k = JSON.stringify([r.study, r.interval]); (groups[k] = groups[k] || []).push(r); });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k]; if (g.length < 2) return;
      total++; if (g.some(function (x) { return +x.events === 0; })) zero++;
    });
    var corrected = cc === 0 ? 0 : (mode === "all" ? total : zero), text, maxDiff = 0;
    if (cc === 0) text = "No continuity correction (0) was used.";
    else if (mode === "all") text = "Continuity correction " + cc + " was added to every arm of all " + total + " study-intervals" +
      (zero ? " (" + zero + " of them have a zero count)" : "; no arm had a zero count") + ". R's meta/netmeta default adds it only where an interval has a zero count (R meta default).";
    else text = zero ? "Continuity correction " + cc + " was added only in the " + zero + " of " + total + " study-intervals with a zero count (R meta default); the other intervals are uncorrected."
      : "Continuity correction " + cc + " is set, but no arm had a zero count, so nothing was added (R meta default).";
    if (cc !== 0 && engine) {
      try {
        // Same model, tau^2 estimator and reference as the fit shown; only the placement of the correction differs.
        var a = engine.fit(rows, Object.assign({}, opts, { cc: cc, ccTo: mode })), b = engine.fit(rows, Object.assign({}, opts, { cc: cc, ccTo: mode === "all" ? "only0" : "all" }));
        Object.keys(a.pooled).forEach(function (t) { if (b.pooled[t]) maxDiff = Math.max(maxDiff, Math.abs(a.pooled[t].logHR - b.pooled[t].logHR)); });
        if (Object.keys(a.pooled).length) text += " The other choice would move a pooled log-HR by up to " + maxDiff.toFixed(4) + ".";
      } catch (e) { maxDiff = NaN; }
    }
    return { mode: mode, cc: cc, total: total, zero: zero, corrected: corrected, maxDiff: maxDiff, text: text };
  }
  var api = { correctionSummary: correctionSummary, intervalHeading: intervalHeading, pooledHeading: pooledHeading, hrWarning: hrWarning, snapshot: snapshot, createRevision: createRevision, webRUnavailable: webRUnavailable };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNphPage = api;
})(typeof window !== "undefined" ? window : globalThis);
