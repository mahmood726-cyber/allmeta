/* correlation-ma/conv-core.js — getting studies into the page: spreadsheet files and test statistics.
 *
 * parseTable(text)  CSV, semicolon or tab separated text (quoted fields allowed; decimal commas when the
 *                   separator is ";" or a tab). A header row names the columns (label/study/author/id,
 *                   r/ri/rxy/correlation, n/ni/N/sample size); without one the first three columns are
 *                   label, r, n. Returns data-box lines "label, r, n" and the rows it could not use.
 * convert(line)     one test statistic to r and n, as psychmeta::convert_es(output_es = "r") computes them:
 *                     t (df):          r = t / √(t² + df),                n = df + 2
 *                     F(1, df2):       r = √(F / (F + df2)),              n = df2 + 2  (F has no sign: a minus
 *                                                                          sign before F makes r negative)
 *                     d (n1, n2):      r = d / √(d² + N²/(n1·n2)),         n = n1 + n2
 *                     d (N):           as above with n1 = n2 = N/2 (equal groups assumed, and said so)
 *                   A d row also carries rFromT, the r its t statistic would give, and a note saying so: the two
 *                   routes differ in small studies (d = 1 with 8 and 8: 0.4472 from d, 0.4714 from t = 2 on 14 df).
 * Browser: window.AlmCorrConv. Node: module.exports.
 */
(function (global) {
  "use strict";
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function num(s) { s = String(s).trim(); return NUM.test(s) ? Number(s) : NaN; }

  function splitRows(text, sep) {
    var rows = [], row = [], f = "", q = false, i = 0, t = String(text || "").replace(/^﻿/, "");
    for (; i < t.length; i++) {
      var c = t.charAt(i);
      if (q) { if (c === '"') { if (t.charAt(i + 1) === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
      if (c === '"' && f.trim() === "") { q = true; f = ""; continue; }
      if (c === sep) { row.push(f); f = ""; continue; }
      if (c === "\n" || c === "\r") { if (c === "\r" && t.charAt(i + 1) === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; continue; }
      f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ""; }); });
  }
  function detectSep(text) {
    // Inspect the first logical record; separators and newlines inside quotes are data.
    var t = String(text || "").trimStart(), q = false, tabs = 0, semis = 0;
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i);
      if (c === '"') {
        if (q && t.charAt(i + 1) === '"') i++;
        else q = !q;
      } else if (!q) {
        if (c === "\n" || c === "\r") break;
        if (c === "\t") tabs++;
        if (c === ";") semis++;
      }
    }
    if (tabs) return "\t";
    if (semis) return ";";
    return ",";
  }
  var NAMES = {
    label: ["label", "study", "studyid", "studylabel", "author", "authors", "id", "name", "source", "citation"],
    r: ["r", "ri", "rxy", "rxyi", "cor", "corr", "correlation", "pearsonr"],
    n: ["n", "ni", "samplesize", "size", "totaln", "ntotal"],
  };
  function norm(h) { return String(h).toLowerCase().replace(/[^a-z0-9]+/g, ""); }

  function parseTable(text) {
    var sep = detectSep(text), rows = splitRows(text, sep), out = { sep: sep, lines: [], rejected: [], header: null };
    if (!rows.length) return out;
    var dec = function (s) { s = String(s).trim(); return sep !== "," && /^[+-]?\d*,\d+$/.test(s) ? s.replace(",", ".") : s; };
    var h = rows[0].map(norm), col = { label: -1, r: -1, n: -1 };
    Object.keys(NAMES).forEach(function (k) { col[k] = h.findIndex(function (x) { return NAMES[k].indexOf(x) >= 0; }); });
    var hasHeader = col.r >= 0 && col.n >= 0;
    if (!hasHeader) {
      if (rows[0].length < 3) { out.rejected.push({ row: 1, text: rows[0].join(sep), reason: "needs at least 3 columns (label, r, n) or a header naming r and n" }); return out; }
      if (isNaN(num(dec(rows[0][1]))) && isNaN(num(dec(rows[0][2])))) { out.rejected.push({ row: 1, text: rows[0].join(sep), reason: "header row without columns named r and n" }); return out; }
      col = { label: 0, r: 1, n: 2 };
    } else out.header = rows[0].map(function (x) { return String(x).trim(); });
    rows.slice(hasHeader ? 1 : 0).forEach(function (row, i) {
      var rowNo = i + 1 + (hasHeader ? 1 : 0);
      var r = num(dec(row[col.r] == null ? "" : row[col.r])), n = num(dec(row[col.n] == null ? "" : row[col.n]));
      var label = col.label >= 0 && row[col.label] != null && String(row[col.label]).trim() ? String(row[col.label]).trim().replace(/\s+/g, " ") : "Row " + rowNo;
      if (isNaN(r) || isNaN(n)) { out.rejected.push({ row: rowNo, text: row.join(sep), reason: "r or n is missing or not a number" }); return; }
      if (label.charAt(0) === "#") { out.rejected.push({ row: rowNo, text: row.join(sep), reason: "label begins with #, which marks a comment in the data box; rename the label" }); return; }
      out.lines.push(label + ", " + r + ", " + n);
    });
    return out;
  }

  function round12(x) { return Number(x.toPrecision(12)); }
  // x / sqrt(x^2 + a). x * x overflows above about 1.3e154 and the quotient then came out as 0, so a huge
  // statistic was entered as no correlation; in that range the same value is taken from x / hypot(x, sqrt(a)).
  function ratio(x, a) { var q = x * x + a; return isFinite(q) ? x / Math.sqrt(q) : x / Math.hypot(x, Math.sqrt(a)); }
  // (F: sqrt(F / (F + df2)); when F + df2 overflows the same value is 1 / sqrt(1 + df2 / F).)
  function convert(line) {
    var t = String(line || "").trim(); if (!t || t.charAt(0) === "#") return null;
    var p = t.split(/\s*,\s*/), k = -1;
    for (var i = p.length - 2; i >= 1; i--) {
      if (/^(t|F|f|d)$/.test(p[i]) && p.slice(i + 1).every(function (x) { return NUM.test(x.trim()); })) { k = i; break; }
    }
    if (k < 0) return { text: t, error: "needs label, then t, F or d, then its numbers (see the examples)" };
    var label = p.slice(0, k).join(", "), type = p[k] === "f" ? "F" : p[k], v = p.slice(k + 1).map(Number), res = { text: t, label: label, type: type };
    if (type === "t") {
      if (v.length !== 2) return Object.assign(res, { error: "t needs a value and its df: label, t, 2.31, 48" });
      if (!(v[1] > 1)) return Object.assign(res, { error: "df must be above 1" });
      res.r = ratio(v[0], v[1]); res.n = v[1] + 2; res.from = "t(" + v[1] + ") = " + v[0];
    } else if (type === "F") {
      if (v.length !== 2) return Object.assign(res, { error: "F(1, df2) needs a value and df2: label, F, 5.3, 48" });
      if (!(v[1] > 1)) return Object.assign(res, { error: "df2 must be above 1" });
      var Fv = Math.abs(v[0]);
      res.r = (v[0] < 0 || Object.is(v[0], -0) ? -1 : 1) * (isFinite(Fv + v[1]) ? Math.sqrt(Fv / (Fv + v[1])) : 1 / Math.sqrt(1 + v[1] / Fv)); res.n = v[1] + 2; res.from = "F(1, " + v[1] + ") = " + Fv + (v[0] < 0 ? " (negative direction)" : "");
    } else {
      if (v.length === 3) {
        if (!(v[1] > 0 && v[2] > 0)) return Object.assign(res, { error: "group sizes must be positive" });
        var N = v[1] + v[2]; res.r = ratio(v[0], N * N / (v[1] * v[2])); res.n = N; res.from = "d = " + v[0] + " (n1 = " + v[1] + ", n2 = " + v[2] + ")";
      } else if (v.length === 2) {
        if (!(v[1] > 0)) return Object.assign(res, { error: "N must be positive" });
        res.r = ratio(v[0], 4); res.n = v[1]; res.from = "d = " + v[0] + " (N = " + v[1] + ", equal groups assumed)"; res.assumed = true;
      } else return Object.assign(res, { error: "d needs n1 and n2 (label, d, 0.45, 30, 32) or the total N (label, d, 0.45, 62)" });
    }
    if (!(res.n > 3)) return Object.assign(res, { error: "n = " + res.n + " is too small (the page needs n > 3)" });
    res.r = round12(res.r);
    // r = 1 or -1 to the 12 digits kept cannot be pooled (Fisher's z is infinite) and the page would drop the row.
    if (!(Math.abs(res.r) < 1)) return { text: t, label: label, type: type, error: "the statistic is too large: r would be " + (res.r < 0 ? "-1" : "1") + " to 12 digits, which cannot be pooled (check the value and its df or group sizes)" };
    res.line = label + ", " + res.r + ", " + res.n;
    if (type === "d") {
      // The same study typed as its t statistic gives another r: t = d / sqrt(1/n1 + 1/n2) on N - 2 df, so
      // r = d / sqrt(d^2 + N (N - 2) / (n1 n2)), the sample point-biserial correlation. psychmeta's d route uses
      // N^2 / (n1 n2) instead. The psychmeta value is kept; the other one is shown beside it.
      var Nn = res.n, prod = v.length === 3 ? v[1] * v[2] : Nn * Nn / 4;
      res.rFromT = round12(v[0] / Math.sqrt(v[0] * v[0] + Nn * (Nn - 2) / prod));
      res.note = "from d as psychmeta does; the same study entered as its t statistic gives r = " + res.rFromT.toFixed(4);
    }
    return res;
  }
  function convertAll(text) { return String(text || "").split(/\r?\n/).map(convert).filter(Boolean); }

  var api = { parseTable: parseTable, convert: convert, convertAll: convertAll, _splitRows: splitRows };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCorrConv = api;
})(typeof window !== "undefined" ? window : globalThis);
