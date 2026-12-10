/* Page-local formatting; regular displayed precision is unchanged. */
(function (global) {
  "use strict";
  function fixed(x, d) {
    if (x == null || !Number.isFinite(x)) return "—";
    var text = x.toFixed(d == null ? 3 : d);
    return x !== 0 && +text === 0 ? x.toPrecision(3) : text;
  }
  function probability(x) { return x === 0 ? "below numerical range" : x.toPrecision(3); }
  function ratioInterval(iv) {
    var lo = Math.exp(iv[0]), hi = Math.exp(iv[1]);
    return lo > 0 && Number.isFinite(hi)
      ? "×[" + fixed(lo, 2) + ", " + fixed(hi, 2) + "] around 1"
      : "[" + fixed(iv[0], 3) + ", " + fixed(iv[1], 3) + "] on log scale (ratio bounds exceed numerical range)";
  }
  function statement(r) {
    var text = r.statement;
    if (!r.significant) {
      // Round away floating arithmetic noise, without rounding half-percent levels to integers.
      var level = Number((100 * (1 - r.alpha)).toPrecision(15));
      text = text.replace("at the " + (100 * (1 - r.alpha)).toFixed(0) + "% level",
        "at the " + level + "% level");
    } else {
      var pct = r.sceptical.priorSDoverEffect * 100;
      if (pct > 0 && pct < 0.5) text = text.replace("SD ≈ 0%", "SD ≈ " + fixed(pct, 0) + "%");
    }
    return text.replace(/p=0\.00(?=\))|p=0\.00(?=;)/g, "p=below numerical range");
  }
  global.RevBayesPresentation = {statement:statement, fixed:fixed, probability:probability, ratioInterval:ratioInterval};
})(typeof window !== "undefined" ? window : globalThis);
