(function (g) {
  "use strict";
  // A Bayes factor or marginal likelihood outside the double range (exp() gave Infinity or 0 while its log is finite)
  // is exported as the text the page shows for it, written from the log ("2.927e+433677"), never as "Infinity" or 0.
  // Values inside the range stay numbers; the log-scale fields are unchanged.
  function outside(x, l) { return typeof l === "number" && isFinite(l) && !(typeof x === "number" && isFinite(x) && x > 0); }
  function natural(r) {
    var o = {}, k, f = g.RobmaFormat.fmtExpLog;
    for (k in r) o[k] = r[k];
    if (outside(r.bfEffect, r.logBfEffect)) o.bfEffect = f(r.logBfEffect);
    if (outside(r.bfHetero, r.logBfHetero)) o.bfHetero = f(r.logBfHetero);
    if (r.marginal && r.logMarginal) {
      o.marginal = {};
      for (k in r.marginal) o.marginal[k] = outside(r.marginal[k], r.logMarginal[k]) ? f(r.logMarginal[k]) : r.marginal[k];
    }
    return o;
  }
  function serialize(text, result, build) {
    if (!result) return null;
    var rows = g.RobmaInput.parse(text);
    if (rows.errors.length || rows.yi.length !== result.k) return null;
    return JSON.stringify({schema:"robma-export-v1", input:text, labels:rows.labels, yi:rows.yi, sei:rows.sei,
      settings:{muSD:1, tauSD:1, modelWeights:[0.25,0.25,0.25,0.25]}, build:build || null, result:natural(result)},
      function (key, value) { return typeof value === "number" && !isFinite(value) ? String(value) : value; }, 2);
  }
  g.RobmaExport = {serialize:serialize};
})(typeof window !== "undefined" ? window : globalThis);
