(function (global) {
"use strict";
function weightWarning(criteria) {
  if (!criteria.some(function (c) { return c.weight > 0; })) return "No positive weight: equal weights were used.";
  if (criteria.some(function (c) { return c.weight < 0; })) return "Negative weights were set to zero before normalization.";
  return "";
}
// Entered endpoints decide the direction on their own: value 0 at worst, 1 at best. A criterion typed `harm` with
// best above worst is therefore scored as higher-is-better (and a `benefit` with best below worst as lower-is-better),
// and equal endpoints give every treatment the value 0.5, so the criterion cannot separate them. Both used to pass
// without a word; the numbers are unchanged, the reader is told.
function endpointWarning(criteria) {
  var out = [];
  (criteria || []).forEach(function (c) {
    if (!(isFinite(c.worst) && isFinite(c.best))) return;
    var name = c.name || c.id;
    if (c.best === c.worst) out.push(name + ": worst and best are both " + c.best + ", so every treatment scores 0.5 on it and it cannot separate them");
    else if (c.type === "harm" && c.best > c.worst) out.push(name + " is marked harm, but its best endpoint (" + c.best + ") is above its worst (" + c.worst + "), so higher values were scored as better; the entered endpoints decide the direction");
    else if (c.type === "benefit" && c.best < c.worst) out.push(name + " is marked benefit, but its best endpoint (" + c.best + ") is below its worst (" + c.worst + "), so lower values were scored as better; the entered endpoints decide the direction");
  });
  return out.length ? "Check the endpoints. " + out.join(". ") + "." : "";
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
var api = { weightWarning: weightWarning, endpointWarning: endpointWarning, evpiText: evpiText, bar: bar, emptyAnalysis: emptyAnalysis };
if (typeof module !== "undefined" && module.exports) module.exports = api;
global.AlmBRPresentation = api;
})(typeof window !== "undefined" ? window : globalThis);
