/* AlmDtaColumns: read the four count columns of a diagnostic-accuracy table by their headings.
 *
 * The DTA pages read "label, TP, FP, FN, TN" by position. A table typed in the order TP, FN, FP, TN
 * (the order many papers, mada and RevMan use) was read with FP and FN swapped, with no message.
 * normalise(text, opts) maps the columns by heading, hands the page a table in the page's own
 * order, and says which column became which count. It refuses a heading row it cannot map
 * (unknown, repeated or missing count headings, or an extra column) instead of guessing.
 * With no heading row the page's order is used and the note says so.
 * Header-row line numbers are kept (the header becomes a blank line). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AlmDtaColumns = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var ORDER = ["TP", "FP", "FN", "TN"];
  var SYN = {
    TP: ["tp", "truepositive", "truepositives", "truepos"],
    FP: ["fp", "falsepositive", "falsepositives", "falsepos"],
    FN: ["fn", "falsenegative", "falsenegatives", "falseneg"],
    TN: ["tn", "truenegative", "truenegatives", "trueneg"]
  };
  var LABEL = ["study", "label", "author", "authors", "studlab", "id", "name", "studyid", "reference", "ref"];
  var COV = ["cov", "covariate", "moderator", "group", "subgroup"];
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function which(tok) {
    var n = norm(tok);
    for (var k in SYN) if (SYN[k].indexOf(n) >= 0) return k;
    return null;
  }
  function split(raw) { return raw.trim().split(/\s*[,\t]\s*/); }

  function normalise(text, opts) {
    opts = opts || {};
    var withCov = !!opts.covariate;
    var lines = String(text == null ? "" : text).split(/\r?\n/);
    var out = { text: String(text == null ? "" : text), notes: [], problems: [], header: false, columns: null };
    var first = -1;
    for (var i = 0; i < lines.length; i++) { var t = lines[i].trim(); if (t && t.charAt(0) !== "#") { first = i; break; } }
    if (first < 0) return out;
    var parts = split(lines[first]);
    var tail = parts.slice(-4);
    var looksHeader = parts.some(function (p) { return which(p); }) ||
      (parts.length >= 4 && tail.every(function (c) { return c !== "" && !NUM.test(c) && /[a-z]/i.test(c); }));
    var ncol = withCov ? 5 : 4;
    if (!looksHeader) {
      out.notes.push("No heading row, so the last " + ncol + " columns were read in the page's order: " + ORDER.join(", ") + (withCov ? ", covariate" : "") + ". If your columns are in another order (for example TP, FN, FP, TN), add a heading row naming them and the page will follow it.");
      return out;
    }
    var idx = {}, bad = [];
    parts.forEach(function (p, j) {
      var k = which(p);
      if (k) { if (idx[k] !== undefined) bad.push("the heading " + k + " appears twice (columns " + (idx[k] + 1) + " and " + (j + 1) + ")"); else idx[k] = j; }
    });
    var missing = ORDER.filter(function (k) { return idx[k] === undefined; });
    if (missing.length) bad.push("no column is headed " + missing.join(", ") + " (found: " + parts.map(function (p) { return "'" + p + "'"; }).join(", ") + ")");
    var used = {}, labelCol = -1, covCol = -1;
    ORDER.forEach(function (k) { used[idx[k]] = true; });
    if (!missing.length) {
      parts.forEach(function (p, j) {
        if (used[j]) return;
        var n = norm(p);
        if (labelCol < 0 && (LABEL.indexOf(n) >= 0 || j === 0)) labelCol = j;
        else if (withCov && covCol < 0 && (COV.indexOf(n) >= 0 || j === parts.length - 1)) covCol = j;
        else bad.push("the column '" + p + "' (column " + (j + 1) + ") is not one the page reads; remove it or rename it to the study label");
      });
      if (withCov && covCol < 0) bad.push("this analysis needs a covariate column (headed covariate or cov)");
    }
    if (bad.length) { out.problems = bad.map(function (b) { return "Line " + (first + 1) + ": " + b; }); return out; }
    out.header = true;
    var cols = withCov ? ORDER.concat(["covariate"]) : ORDER.slice();
    var src = ORDER.map(function (k) { return idx[k]; });
    if (withCov) src.push(covCol);
    var srcOrder = parts.map(function (p, j) { for (var k in idx) if (idx[k] === j) return k; return null; }).filter(Boolean);
    var swapped = srcOrder.join() !== ORDER.join();
    out.columns = {}; ORDER.forEach(function (k) { out.columns[k] = idx[k] + 1; });
    out.notes.push("Counts were read by heading: " + ORDER.map(function (k) { return k + " = column " + (idx[k] + 1) + " ('" + parts[idx[k]] + "')"; }).join(", ") + "." +
      (swapped ? " Your columns are in the order " + srcOrder.join(", ") + "; the page's order is " + ORDER.join(", ") + ", so they were rearranged by heading." : ""));
    var rows = [];
    for (var r = 0; r < lines.length; r++) {
      var raw = lines[r];
      if (r === first) { rows.push(""); continue; }
      var tr = raw.trim();
      if (!tr || tr.charAt(0) === "#" || r < first) { rows.push(raw); continue; }
      var cells = split(raw);
      if (cells.length !== parts.length) {
        if (cells.length > parts.length && labelCol === 0) {
          var extra = cells.length - parts.length;
          // Only a label that holds a comma is folded. A plain number among the extra cells ("A,80,20,5,95,999") is a count in the wrong place, and folding it
          // into the label shifted every count one column; a four-digit year ("Smith, 2020") is still a label.
          var numExtra = cells.slice(1, extra + 1).filter(function (c) { c = c.trim(); return /^[+-]?\d+(\.\d+)?$/.test(c) && !/^(19|20)\d\d$/.test(c); });
          if (numExtra.length) { out.problems.push("Line " + (r + 1) + ": " + cells.length + " columns, but the heading row has " + parts.length + ". The extra number (" + numExtra[0].trim() + ") would have been folded into the study label and shifted the counts; quote a label that holds a comma, or remove the extra cell."); rows.push(raw); continue; }
          cells = [cells.slice(0, extra + 1).join(", ")].concat(cells.slice(extra + 1));
        } else {
          out.problems.push("Line " + (r + 1) + ": " + cells.length + " columns, but the heading row has " + parts.length);
          rows.push(raw); continue;
        }
      }
      var lab = labelCol >= 0 ? cells[labelCol] : "";
      rows.push([lab].concat(src.map(function (j) { return cells[j]; })).join(","));
    }
    out.text = rows.join("\n");
    return out;
  }
  return { normalise: normalise, ORDER: ORDER };
});
