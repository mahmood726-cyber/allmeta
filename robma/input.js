(function (g) {
  "use strict";
  function parse(text) {
    var yi = [], sei = [], labels = [], errors = [];
    var number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    String(text || "").split(/\r?\n/).forEach(function (line, i) {
      var t = line.trim(); if (!t || t.charAt(0) === "#") return;
      var p = t.split(/\s*,\s*/), label = p[0].trim(), reason = "";
      if (p.length !== 3 || !label) reason = "expected label, effect, SE (exactly three fields)";
      else if (!number.test(p[1]) || !number.test(p[2]) || !isFinite(Number(p[1])) || !isFinite(Number(p[2])) || Number(p[2]) <= 0) reason = "effect must be finite and SE must be finite and positive";
      else { var v = Number(p[2]) * Number(p[2]); if (!(isFinite(v) && v > 0 && isFinite(1 / v))) reason = "SE outside the supported numerical range (square and inverse square must be finite and positive)"; }
      if (reason) errors.push({line:i + 1, label:label, reason:reason});
      else { yi.push(Number(p[1])); sei.push(Number(p[2])); labels.push(label); }
    });
    // Fail closed: a malformed row must never silently change the analysed dataset.
    return {yi:errors.length ? [] : yi, sei:errors.length ? [] : sei, labels:errors.length ? [] : labels, errors:errors};
  }
  g.RobmaInput = {parse:parse};
  if (typeof module !== "undefined") module.exports = g.RobmaInput;
})(typeof window !== "undefined" ? window : globalThis);
