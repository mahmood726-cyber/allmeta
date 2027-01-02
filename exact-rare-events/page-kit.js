/* page-kit.js — small helpers for this page: reading a pasted table (comma, semicolon or tab
 * separated; quoted labels; decimal commas), number formatting, file downloads, R literals.
 * Browser: window.AlmPageKit. Node (tests): module.exports. No dependencies.
 */
(function (global) {
  "use strict";

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // Split one line on `delim`, honouring double quotes ("" inside quotes is a literal quote).
  // Returns null for malformed quoting; optionally records the reason in issue.message.
  function splitLine(line, delim, issue) {
    var out = [], cur = "", q = false, wasQuoted = false, i, ch;
    for (i = 0; i < line.length; i++) {
      ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === delim) { out.push(wasQuoted ? cur : cur.trim()); cur = ""; wasQuoted = false; }
      else if (wasQuoted) {
        if (!/\s/.test(ch)) { if (issue) issue.message = "unexpected character after closing quote"; return null; }
      }
      else if (ch === '"' && cur.trim() === "") { q = true; wasQuoted = true; cur = ""; }
      else cur += ch;
    }
    if (q) { if (issue) issue.message = "unterminated quote"; return null; }
    out.push(wasQuoted ? cur : cur.trim());
    return out;
  }

  var NUM = /^[+-]?(\d+(?:\.\d*)?|\.\d+)([eE][+-]?\d+)?$/, NUM_COMMA = /^[+-]?\d+,\d+([eE][+-]?\d+)?$/;
  // A whole-field number, else null. With decimalComma, "1,5" is 1.5.
  function parseNumber(text, decimalComma) {
    var t = String(text == null ? "" : text).trim().replace(/\u2212/g, "-");
    if (decimalComma && NUM_COMMA.test(t)) t = t.replace(",", ".");
    return NUM.test(t) && isFinite(+t) ? +t : null;
  }
  function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, ""); }

  function detectDelimiter(lines, byName) {
    // Header names take precedence over punctuation inside study labels.
    // Use consistent row widths to break ties, but retain malformed rows for validation.
    var best = null, bestHits = 1, bestConsistent = -1;
    ["\t", ";", ","].forEach(function (d) {
      var header = splitLine(lines[0], d);
      if (!header || header.length < 2) return;
      var hits = header.filter(function (f) { return byName[norm(f)]; }).length;
      if (hits < 2) return;
      var consistent = lines.slice(1).filter(function (l) {
        var f = splitLine(l, d);
        if (!f) return false;
        while (f.length > header.length && f[f.length - 1] === "") f.pop();
        return f.length === header.length;
      }).length;
      if (hits > bestHits || (hits === bestHits && consistent > bestConsistent)) {
        best = d; bestHits = hits; bestConsistent = consistent;
      }
    });
    if (best !== null) return best;
    var counts = { "\t": 0, ";": 0, ",": 0 };
    lines.forEach(function (l) { for (var d in counts) { var f = splitLine(l, d); if (f && f.length > 1) counts[d]++; } });
    if (counts["\t"] >= Math.max(1, lines.length / 2)) return "\t";
    if (counts[";"] >= Math.max(1, lines.length / 2)) return ";";
    return ",";
  }

  /* parseTable(text, spec)
   *   spec.columns: [{ key, names: [header synonyms], type: "label" | "number" | "text", required: true|false }]
   *   spec.allowExtra: keep columns whose header is not in spec (returned in row.extra by header name)
   * Without a header row the fields are read in the order of spec.columns.
   * Returns { rows: [{ line, values, extra }], header, delimiter, decimalComma, issues: [..], notes: [..] }.
   * Any entry in issues means the table should not be analysed: nothing is dropped silently.
   */
  function parseTable(text, spec) {
    var res = { rows: [], header: null, extraNames: [], delimiter: ",", decimalComma: false, issues: [], notes: [] };
    var lines = [];
    String(text || "").split(/\r?\n/).forEach(function (l, i) { if (l.trim()) lines.push({ n: i + 1, text: l }); });
    if (!lines.length) { res.issues.push("No data rows."); return res; }
    var cols = spec.columns, byName = Object.create(null);
    cols.forEach(function (c) { [c.key].concat(c.names || []).forEach(function (nm) { byName[norm(nm)] = c; }); });
    var delim = detectDelimiter(lines.map(function (l) { return l.text; }), byName);
    res.delimiter = delim;
    var decimalComma = delim !== ",";

    var first = splitLine(lines[0].text, delim), map = null, start = 0;
    if (first) {
      var hits = first.filter(function (f) { return byName[norm(f)] && parseNumber(f, decimalComma) == null; }).length;
      var numericCells = first.filter(function (f) { return parseNumber(f, decimalComma) != null; }).length;
      if (hits >= 2 || (spec.allowExtra && numericCells === 0 && first.length > 1)) {
        map = []; res.header = first.slice(); start = 1;
        var seen = {};
        first.forEach(function (f, j) {
          var c = byName[norm(f)];
          if (c && seen[c.key]) { res.issues.push("line " + lines[0].n + ': two columns are both read as "' + c.key + '" (' + seen[c.key] + " and " + f + ")"); }
          if (c) { seen[c.key] = f; map[j] = { col: c }; }
          else if (spec.allowExtra) { map[j] = { extra: f }; res.extraNames.push(f); }
          else { map[j] = null; res.notes.push('Column "' + f + '" is not used.'); }
        });
        cols.forEach(function (c) { if (c.required !== false && !seen[c.key]) res.issues.push("line " + lines[0].n + ': the header has no "' + c.key + '" column (accepted names: ' + [c.key].concat(c.names || []).join(", ") + ")"); });
        if (res.issues.length) return res;
      }
    }
    if (!map) {
      if (spec.headerRequired) { res.issues.push("line " + lines[0].n + ": a header row naming the columns is needed (" + cols.map(function (c) { return c.key; }).join(", ") + ", ...)"); return res; }
      map = cols.map(function (c) { return { col: c }; });
    }
    var nRequired = map.filter(function (m) { return m && m.col && m.col.required !== false; }).length;
    var commaDecimals = 0;
    for (var r = start; r < lines.length; r++) {
      var L = lines[r], quoteIssue = {}, f = splitLine(L.text, delim, quoteIssue);
      var bad = function (why) { res.issues.push("line " + L.n + ": " + why); };
      if (!f) { bad(quoteIssue.message); continue; }
      while (f.length > map.length && f[f.length - 1] === "") f.pop();     // trailing separators
      if (f.length > map.length) {
        if (delim === ",") bad(f.length + " fields, expected " + map.length + ". If the numbers use a decimal comma, separate the columns with semicolons or tabs; if a label contains a comma, put it in double quotes");
        else bad(f.length + " fields, expected " + map.length);
        continue;
      }
      if (f.length < (res.header ? map.length : nRequired)) { bad(f.length + " fields, expected " + (res.header ? map.length : nRequired)); continue; }
      var row = { line: L.n, values: {}, extra: {} }, ok = true;
      for (var j = 0; j < f.length && ok; j++) {
        var m = map[j]; if (!m) continue;
        if (m.extra != null) { row.extra[m.extra] = f[j]; continue; }
        var c = m.col;
        if (c.type === "number") {
          if (f[j] === "") { if (c.required !== false) { bad('"' + c.key + '" is empty'); ok = false; } else row.values[c.key] = null; continue; }
          var v = parseNumber(f[j], decimalComma);
          if (v == null) { bad('"' + f[j] + '" is not a number (' + c.key + ")"); ok = false; continue; }
          if (decimalComma && NUM_COMMA.test(f[j].trim())) commaDecimals++;
          row.values[c.key] = v;
        } else row.values[c.key] = f[j];
      }
      if (ok) res.rows.push(row);
    }
    if (commaDecimals) { res.decimalComma = true; res.notes.push(commaDecimals + " value" + (commaDecimals > 1 ? "s were" : " was") + " read with a decimal comma (for example 1,5 as 1.5)."); }
    if (!res.rows.length && !res.issues.length) res.issues.push("No data rows.");
    return res;
  }

  // Number with `sig` significant digits, never in exponent form for ordinary magnitudes.
  function fmt(x, sig) {
    if (x == null || x !== x) return "not available";
    if (x === Infinity) return "infinite"; if (x === -Infinity) return "minus infinite";
    sig = sig || 4;
    if (x === 0) return "0";
    var a = Math.abs(x);
    if (a >= 1e7 || a < 1e-5) return x.toExponential(sig - 1);
    var d = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
    return x.toFixed(Math.min(d, 12));
  }
  function fixed(x, d) { return x == null || x !== x ? "not available" : x.toFixed(d == null ? 3 : d); }
  function fmtP(p) { if (p == null || p !== p) return "not available"; return p < 0.0001 ? "< 0.0001" : p.toFixed(4); }

  function csvCell(v) { var s = v == null ? "" : String(v); if (typeof v === "string" && (/^[=+@\t\r]/.test(s) || (s.charAt(0) === "-" && s !== "-Inf" && isNaN(Number(s))))) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCSV(rows) { return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"; }
  function numOut(x) { return x == null || x !== x ? "" : (x === Infinity ? "Inf" : x === -Infinity ? "-Inf" : String(x)); }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // R literals.
  function rNum(x) { return x == null || x !== x ? "NA" : x === Infinity ? "Inf" : x === -Infinity ? "-Inf" : String(x); }
  function rVec(a) { return "c(" + a.map(rNum).join(", ") + ")"; }
  function rStr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ") + '"'; }
  function rStrVec(a) { return "c(" + a.map(rStr).join(", ") + ")"; }

  // HTML table. head: [text]; body: [[cell]]; the first cell of a row is its header. Cells are escaped.
  function table(caption, head, body, opts) {
    opts = opts || {};
    var h = '<div class="tablewrap" tabindex="0" role="region" aria-label="' + esc(caption) + '"><table' + (opts.id ? ' id="' + esc(opts.id) + '"' : "") + "><caption>" + esc(caption) + "</caption><thead><tr>";
    head.forEach(function (c) { h += '<th scope="col">' + esc(c) + "</th>"; });
    h += "</tr></thead><tbody>";
    body.forEach(function (r) {
      h += "<tr>";
      r.forEach(function (c, i) { h += i === 0 ? '<th scope="row">' + esc(c) + "</th>" : "<td>" + esc(c) + "</td>"; });
      h += "</tr>";
    });
    return h + "</tbody></table></div>";
  }

  // Sets of 2x2 studies (x of n treated, y of m control) that say nothing about an odds ratio: no event in any arm
  // of any study, or an event in every participant, or each study one or the other (a study with a zero column total
  // carries nothing whatever the other studies hold). Returns the reason, or "" when there is something to estimate.
  function noInformation(studies) {
    var ev = 0, non = 0, informative = 0;
    (studies || []).forEach(function (s) {
      var e = s.x + s.y, f = (s.n - s.x) + (s.m - s.y);
      ev += e; non += f; if (e > 0 && f > 0) informative += 1;
    });
    if (!studies || !studies.length) return "";
    if (ev === 0) return "no study has an event in either arm, so the data carry no information on the odds ratio";
    if (non === 0) return "every participant in every study had the event, so the data carry no information on the odds ratio";
    if (informative === 0) return "every study has either no event or an event in every participant, so the data carry no information on the odds ratio";
    return "";
  }

  var api = { noInformation: noInformation, esc: esc, splitLine: splitLine, parseNumber: parseNumber, parseTable: parseTable, fmt: fmt, fixed: fixed, fmtP: fmtP,
    toCSV: toCSV, numOut: numOut, download: download, rNum: rNum, rVec: rVec, rStr: rStr, rStrVec: rStrVec, table: table };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmPageKit = api;
})(typeof window !== "undefined" ? window : globalThis);
