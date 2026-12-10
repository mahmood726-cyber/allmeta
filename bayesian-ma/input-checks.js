/* Page-local input contracts. No partial fit after a refused row. */
(function (root) {
  "use strict";
  function parseStudies(text) {
    const studies=[], warnings=[];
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
      if (parts.length<3) { fail("expected label, estimate, SE"); continue; }
      const tokens=parts.slice(-2);
      const est=Number(tokens[0]), se=Number(tokens[1]);
      if (!tokens.every(t => decimal.test(t)) || !Number.isFinite(est) || !Number.isFinite(se)) { fail("invalid numeric token"); continue; }
      if (se<=0) { fail("SE must be positive"); continue; }
      if (!Number.isFinite(se*se) || !(se*se>0) || !Number.isFinite(1/(se*se)) || !Number.isFinite(est/(se*se))) { fail("outside supported numerical range"); continue; }
      studies.push({label,est,se,v:se*se});
    }
    return {studies,warnings};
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
  root.BayesInput = {parseStudies, targetError, intervalMass};
})(typeof window !== "undefined" ? window : globalThis);
