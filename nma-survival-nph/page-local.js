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
  var api = { intervalHeading: intervalHeading, pooledHeading: pooledHeading, hrWarning: hrWarning, snapshot: snapshot, createRevision: createRevision, webRUnavailable: webRUnavailable };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNphPage = api;
})(typeof window !== "undefined" ? window : globalThis);
