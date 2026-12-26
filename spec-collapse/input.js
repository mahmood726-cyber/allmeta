(function (global) {
  "use strict";
    // Whole-field decimal numbers only: parseFloat prefix-parsed "0.4oops" as 0.4.
    var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
    function num(s) { s = (s == null ? "" : String(s)).trim(); return NUM.test(s) ? Number(s) : NaN; }
    // Split on commas and tabs outside "double quotes" ("" inside quotes is one "); a quote opens quoting only at
    // the START of a field, so a quote inside a label (A"B) stays a literal character, as before. Trailing empty
    // fields are dropped ("S1," is "S1"). f.quoted[j]: field j was quoted; f.open: an opening quote never closed.
    function fields(t) {
      var out = [], quoted = [], cur = "", q = false, wasQ = false;
      for (var j = 0; j < t.length; j++) {
        var c = t[j];
        if (q) { if (c !== '"') cur += c; else if (t[j + 1] === '"') { cur += '"'; j++; } else q = false; }
        else if (c === '"' && !wasQ && cur.trim() === "") { q = true; wasQ = true; cur = ""; }
        else if (c === "," || c === "\t") { out.push(cur.trim()); quoted.push(wasQ); cur = ""; wasQ = false; }
        else cur += c;
      }
      out.push(cur.trim()); quoted.push(wasQ);
      while (out.length > 1 && out[out.length - 1] === "" && !quoted[out.length - 1]) { out.pop(); quoted.pop(); }
      out.quoted = quoted; out.open = q;
      return out;
    }
    // An unquoted number in the first non-empty field after the last numeric field means a comma inside a
    // number: "0,4, 0,1", "0,4, 0.1", "1,200, 0.5" and "0.5, 1,200" all split into one number too many.
    function strayNumber(f, from) {
      for (var j = from; j < f.length; j++) if (f[j] !== "") return !f.quoted[j] && NUM.test(f[j]);
      return false;
    }
    function parse(text) {
      var studies = [], errs = [];
      text.split(/\r?\n/).forEach(function (line, i) {
        var t = line.trim(); if (!t || t[0] === "#") return;
        // Fields: effect, SE, then an optional label = everything after the SE ("Smith, 2010"; spacing normalised).
        // A number where the label starts is a comma inside a number ("0,4, 0,1" was once read as effect 0,
        // SE 4, label "0", with nothing said): the line is left out and named; an all-number label must be quoted.
        var f = fields(t);
        var est = num(f[0]), se = num(f[1]);
        if (f.open || strayNumber(f, 2) || !isFinite(est) || !isFinite(se) || se <= 0 || !Number.isFinite(se * se) || se * se <= 0 || !Number.isFinite(1 / (se * se))) { errs.push("line " + (i + 1)); return; }
        var label = f.slice(2).filter(function (s) { return s !== ""; }).map(function (s) { return s.replace(/\s+/g, " "); }).join(", ");
        studies.push({ est: est, se: se, label: label || ("S" + (studies.length + 1)) });
      });
      return { studies: errs.length ? [] : studies, errs: errs };
    }
  function validateResult(out) {
    var fits = out.specs.concat([out.naive, out.weighted]);
    if (!out.specs.length || !Number.isFinite(out.concordance.pctSig) || fits.some(function (s) {
      return ![s.theta, s.ciLo, s.ciHi].every(Number.isFinite);
    })) throw new Error("Non-finite numerical result; check input ranges.");
    return out;
  }
  global.AlmSpecInput = { parse: parse, validateResult: validateResult };
  if (typeof module !== "undefined" && module.exports) module.exports = global.AlmSpecInput;
})(typeof window !== "undefined" ? window : globalThis);
