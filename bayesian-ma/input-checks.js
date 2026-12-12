/* Page-local input contracts. No partial fit after a refused row. */
(function (root) {
  "use strict";
  function parseStudies(text) {
    const studies=[], warnings=[], notes=[];
    const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
    const lines = String(text || "").split(/\r?\n/);
    let first = true;
    for (let i=0; i<lines.length; i++) {
      const raw=lines[i].trim();
      if (!raw || raw.startsWith("#")) continue;
      const parts=raw.split(/\s*[,\t]\s*/);
      if (first && /^(label|study)$/i.test(parts[0]) && /^(estimate|est|yi)$/i.test(parts[1]) && /^se$/i.test(parts[2]) && parts.length===3) { first=false; continue; }
      first=false;
      const label=parts.slice(0,-2).join(", ") || parts[0] || "unnamed";
      const fail=reason => warnings.push("Line "+(i+1)+" ("+label+"): "+reason);
      // [B6] N4 (parser rule: keep main's reading and warn; refuse only on certain evidence). An integer, a comma
      // with no space and digits ("-0,12", "1,200", "1,200.5", "-0,12e-2") in a row whose other separators are
      // spaced or tabs may be a decimal comma or a thousands separator. The comma is still a field break, as on main
      // (a compact row "A,0,1" is label, 0, 1), and the row is named in a note shown beside the result.
      const dc=commaInNumber(raw);
      if (dc) notes.push("Line "+(i+1)+" ("+parts[0]+"): \""+dc+"\" looks like decimal commas, use dots. It was read as separate fields (a comma is a field break); if it is one number with a decimal comma or thousands separator, write it with a decimal point and no thousands separator");
      if (parts.length<3) { fail("expected label, estimate, SE"); continue; }
      const tokens=parts.slice(-2);
      const est=Number(tokens[0]), se=Number(tokens[1]);
      if (!tokens.every(t => decimal.test(t)) || !Number.isFinite(est) || !Number.isFinite(se)) { fail("invalid numeric token"); continue; }
      if (se<=0) { fail("SE must be positive"); continue; }
      if (!Number.isFinite(se*se) || !(se*se>0) || !Number.isFinite(1/(se*se)) || !Number.isFinite(est/(se*se))) { fail("outside supported numerical range"); continue; }
      studies.push({label,est,se,v:se*se});
    }
    return {studies,warnings,notes};
  }
  // In a row whose separators are spaced or tabs: a delimiter (start, comma or tab), then an integer, a comma with no
  // space and digits (optionally a decimal part or exponent), then a delimiter or the end. In a compact row (every
  // comma unspaced, no tab) the spacing says nothing, so nothing is flagged.
  function commaInNumber(line) {
    if (!/,[ \t]|\t/.test(line)) return "";
    const m=/(?:^|[,\t])[ \t]*([+-]?\d+,\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)[ \t]*(?=[,\t]|$)/.exec(line);
    return m ? m[1] : "";
  }
  function targetError(threshold, rope) {
    for (const [name, raw] of [["Threshold", threshold], ["ROPE", rope]]) {
      const token=String(raw == null ? "" : raw).trim();
      if (token && (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token) || !Number.isFinite(Number(token)) || (name === "ROPE" && Number(token)<0))) return name+" must be blank or a finite "+(name === "ROPE" ? "nonnegative " : "")+"number.";
    }
    return "";
  }
  function intervalMass(lo, hi, cdf) {
    return lo>0 ? cdf(-lo)-cdf(-hi) : cdf(hi)-cdf(lo);
  }
  root.BayesInput = {parseStudies, targetError, intervalMass, commaInNumber};
})(typeof window !== "undefined" ? window : globalThis);
