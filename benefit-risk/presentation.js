(function (global) {
"use strict";
function weightWarning(criteria) {
  if (!criteria.some(function (c) { return c.weight > 0; })) return "No positive weight: equal weights were used.";
  if (criteria.some(function (c) { return c.weight < 0; })) return "Negative weights were set to zero before normalization.";
  return "";
}
function evpiText() {
  return "EVPI is conditional on this value model and uses the maximum simulated mean value as its decision baseline, which can differ from the P(best) leader. It does not decide whether further research is worthwhile: research cost, population, horizon and monetary conversion are not modelled.";
}
function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function bar(label, frac, valStr, cls) {
      var pct = Math.max(0, Math.min(100, frac * 100));
      return '<div class="bar-row"><span>' + esc(label) + '</span><span class="bar-bg"><span class="bar ' + (cls || "") + '" style="display:block;width:' + pct.toFixed(1) + '%"></span></span><span style="text-align:right">' + valStr + "</span></div>";
    }

function emptyAnalysis() { return { __lastBR: null, __lastBRInput: null, __lastRVerify: null }; }
var api = { weightWarning: weightWarning, evpiText: evpiText, bar: bar, emptyAnalysis: emptyAnalysis };
if (typeof module !== "undefined" && module.exports) module.exports = api;
global.AlmBRPresentation = api;
})(typeof window !== "undefined" ? window : globalThis);
