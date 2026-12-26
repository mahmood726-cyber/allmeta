/* Pure page-local input parser; no DOM. */
(function (g) {
  'use strict';
    // Single-line CSV with quoted fields and escaped double quotes.
    function csvFields(line) {
      var fields = [], field = "", quoted = false, closed = false;
      for (var i = 0; i < line.length; i++) {
        var c = line.charAt(i);
        if (quoted) {
          if (c === '"' && line.charAt(i + 1) === '"') { field += '"'; i++; }
          else if (c === '"') { quoted = false; closed = true; }
          else field += c;
        } else if (c === ',') { fields.push(field.trim()); field = ""; closed = false; }
        else if (closed) { if (!/\s/.test(c)) return null; }
        else if (c === '"') { if (field.trim()) return null; field = ""; quoted = true; }
        else field += c;
      }
      if (quoted) return null;
      fields.push(field.trim()); return fields;
    }
    function number(s) { return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s.trim()) ? Number(s) : NaN; }
    // Mode-aware parser. Returns used rows and every omitted data row with its line and reason.
    function parse(text, mode, rhoW) {
      var rows = [], omitted = [], need = mode === "rhoW" ? 4 : 5, firstData = true;
      String(text || "").split(/\r?\n/).forEach(function (line, idx) {
        var t = line.trim(); if (!t || t.charAt(0) === "#") return;
        var p = csvFields(t), lineNo = idx + 1;
        if (!p) { omitted.push({ line: lineNo, label: t.slice(0, 40), reason: "malformed single-line CSV quoting" }); firstData = false; return; }
        var label = p[0] || "";
        if (p.length !== need + 1) { omitted.push({ line: lineNo, label: label, reason: "needs exactly " + (need + 1) + " comma-separated fields (label + " + need + " numbers)" }); firstData = false; return; }
        var nums = p.slice(p.length - need).map(number);
        if (!nums.every(isFinite)) {
          var fields = p.slice(p.length - need).map(function (s) { return s.trim().toLowerCase(); });
          var header = ["y1", "v1", "y2", "v2"].concat(mode === "rhoW" ? [] : [mode === "cov" ? "cov" : "r"]);
          if (firstData && fields.every(function (s, j) { return s === header[j]; })) { firstData = false; return; }
          // Which outcomes the row does report (a number with a positive variance). The row is still left out
          // whole: the page fits complete rows only. The page says so (index.html, #omitted-partial).
          var observed = [0, 1].filter(function (j) { return isFinite(nums[2 * j]) && nums[2 * j + 1] > 0 && isFinite(nums[2 * j + 1]); });
          // value: the one reported outcome (index, estimate, variance), for the size statement of the note (kept-fit.js)
          var value = observed.length === 1 ? { j: observed[0], y: nums[2 * observed[0]], v: nums[2 * observed[0] + 1] } : null;
          omitted.push({ line: lineNo, label: label, reason: "missing or non-numeric value", observed: observed, value: value }); firstData = false; return;
        }
        firstData = false;
        var y1 = nums[0], v1 = nums[1], y2 = nums[2], v2 = nums[3], cov, r;
        if (!(v1 > 0) || !(v2 > 0)) { omitted.push({ line: lineNo, label: label, reason: "variance must be > 0" }); return; }
        if (mode === "cov") { cov = nums[4]; r = g.AlmMultivariate.rFromCov(v1, v2, cov); }
        else if (mode === "r") { r = nums[4]; if (!(Math.abs(r) < 1)) { omitted.push({ line: lineNo, label: label, reason: "within-study r must satisfy |r| < 1" }); return; } cov = g.AlmMultivariate.covFromR(v1, v2, r); }
        else if (mode === "rhoW") { r = rhoW; cov = g.AlmMultivariate.covFromR(v1, v2, rhoW); }
        else throw new Error("unknown input mode " + mode);
        rows.push({ line: lineNo, label: label || ("Study " + (rows.length + 1)), y: [y1, y2], v: [v1, v2], cov: cov, r: r });
      });
      return { mode: mode, rhoW: mode === "rhoW" ? rhoW : null, rows: rows, omitted: omitted };
    }
  var api = { parse: parse, number: number };
  g.AlmMvInput = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
