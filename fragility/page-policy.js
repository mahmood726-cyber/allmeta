/* Page-local input policy; shared statistical code is unchanged. */
(function (global) {
  "use strict";
  function inputError(errs) {
    return errs.length ? "Not computed: correct " + errs.join(", ") + "; no rows were analysed." : "";
  }
  // A risk difference lies between -1 and 1. The Wald interval and the t prediction interval are symmetric about
  // the pooled estimate and can run past those bounds (two studies with 10/10 v 0/10 and 9/10 v 1/10: 0.731 to
  // 1.021, prediction interval -0.065 to 1.817). The numbers are left as computed, as R meta and metafor print them;
  // the reader is told which limit is not a possible risk difference.
  function rdRangeNote(measure, pooled) {
    if (measure !== "RD" || !pooled) return "";
    var out = [];
    var bad = function (v) { return typeof v === "number" && isFinite(v) && (v < -1 || v > 1); };
    if (bad(pooled.lo) || bad(pooled.hi)) out.push("confidence interval");
    if (bad(pooled.piLo) || bad(pooled.piHi)) out.push("prediction interval");
    if (!out.length) return "";
    return "A risk difference cannot be below −1 or above 1. The " + out.join(" and the ") + " shown " + (out.length > 1 ? "run" : "runs")
      + " past that bound because " + (out.length > 1 ? "they are" : "it is") + " symmetric about the pooled estimate; read the limit as the bound.";
  }
  var api = { inputError: inputError, rdRangeNote: rdRangeNote };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.FragilityPagePolicy = api;
})(typeof window !== "undefined" ? window : globalThis);
