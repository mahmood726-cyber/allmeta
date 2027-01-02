/* shared/xlsx-read.js -- reads the sheets of an Excel workbook (.xlsx, .xlsm) in the browser, without a library and without
 * sending the file anywhere: a zip file of XML parts (ECMA-376), unpacked with the browser's own DecompressionStream.
 *
 *   open(bytes)                 -> Promise of { sheets: [{ name, hidden, rows, merges, hiddenRows }] }; rows: arrays of text, as Excel shows
 *                                  plain numbers, percentages and dates (other number formats are not applied, so no digit is lost)
 *   table(sheet, test)          -> { text, headerRow, title, notes }: the sheet as tab-separated text with one header row. test(text) says whether the
 *                                  page recognises a table; the first of the top 20 rows that gives one is the header, so that
 *                                  a title above the table does no harm. A merged heading above the header ("Treatment" over
 *                                  "events" and "total") is joined to the names below it when only that makes sense of them.
 *                                  A cell merged over several rows (a study name beside its arms) is repeated in each of them.
 */
(function (global) {
  "use strict";
  var MAX = 150e6; // bytes after unpacking
  function u16(b, i) { return b[i] | b[i + 1] << 8; }
  function u32(b, i) { return (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0; }

  // ---------- zip ----------
  function entries(b) {
    var e = b.length - 22, stop = Math.max(0, e - 65535), o = {}, dec = new TextDecoder(); while (e >= stop && u32(b, e) !== 0x06054b50) e--;
    if (e < stop || e < 0) throw new Error("The file is damaged or not an Excel workbook.");
    for (var n = u16(b, e + 10), p = u32(b, e + 16); n > 0; n--) {
      if (u32(b, p) !== 0x02014b50) throw new Error("The file is damaged.");
      var len = u16(b, p + 28); if (u16(b, p + 8) & 1) throw new Error("The workbook is protected with a password. Save a copy without one.");
      o["/" + dec.decode(b.subarray(p + 46, p + 46 + len)).replace(/^\//, "").toLowerCase()] = { method: u16(b, p + 10), size: u32(b, p + 20), at: u32(b, p + 42) }; p += 46 + len + u16(b, p + 30) + u16(b, p + 32);
    }
    return o;
  }
  function part(b, e, spent) {
    var s = e.at + 30 + u16(b, e.at + 26) + u16(b, e.at + 28), raw = b.subarray(s, s + e.size);
    if (e.method === 0) return Promise.resolve(new TextDecoder().decode(raw));
    if (e.method !== 8) return Promise.reject(new Error("The workbook uses a kind of compression this page cannot read."));
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser is too old to open Excel files. Copy the table in Excel and paste it instead."));
    var r = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), dec = new TextDecoder(), out = [];
    return (function next() { return r.read().then(function (q) { if (q.done) { out.push(dec.decode()); return out.join(""); } spent.n += q.value.length; if (spent.n > MAX) { r.cancel(); throw new Error("The workbook is too large to open here. Copy the table in Excel and paste it instead."); } out.push(dec.decode(q.value, { stream: true })); return next(); }); })();
  }

  // ---------- XML ----------
  var ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
  function text(s) { return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, function (m, e) { return e.charAt(0) !== "#" ? (Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : m) : String.fromCodePoint(Math.min(0x10ffff, /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))); }); }
  function excelText(s) { return text(s).replace(/_x([0-9A-F]{4})_/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); }); }
  // calls on(name, attributes, open, close) for each tag and words(text) for what is between them; name spaces are dropped
  function walk(xml, on, words) {
    var re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<(\/?)([^\s\/>]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g, q;
    while ((q = re.exec(xml))) { if (q[6] !== undefined) { if (words) words(q[6], false); } else if (q[1] !== undefined) { if (words) words(q[1], true); } else if (q[3]) on(q[3].replace(/^.*:/, ""), q[4], !q[2], !!q[2] || !!q[5]); }
  }
  function attr(a, n) { var q = new RegExp("(?:^|\\s)(?:\\w+:)?" + n + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')").exec(a || ""); return q ? text(q[1] !== undefined ? q[1] : q[2]) : null; }
  function strings(xml) { // the shared strings; phonetic hints (rPh) are not part of the text
    var L = [], cur = "", inT = false, ph = 0;
    walk(xml, function (n, a, open, close) { if (n === "si") { if (open) cur = ""; if (close) L.push(cur); } else if (n === "rPh") ph += (open ? 1 : 0) - (close ? 1 : 0); else if (n === "t") inT = open && !close; }, function (t, raw) { if (inT && !ph) cur += raw ? t : excelText(t); });
    return L;
  }
  // which cell styles are dates, and which percentages
  function styles(xml) {
    var code = {}, kinds = [], inX = false;
    walk(xml, function (n, a, open, close) { if (n === "numFmt" && open) code[attr(a, "numFmtId")] = attr(a, "formatCode") || ""; else if (n === "cellXfs") inX = open && !close; else if (n === "xf" && inX && open) kinds.push(attr(a, "numFmtId")); });
    return kinds.map(function (id) { var i = Number(id), f = code[id]; if (f === undefined) return i === 9 || i === 10 ? "percent" : i >= 14 && i <= 17 || i === 22 ? "date" : ""; f = f.split(";")[0].replace(/"[^"]*"|\\.|\[[^\]]*\]|_./g, ""); return /%/.test(f) ? "percent" : /^\s*y+\s*$/i.test(f) ? "year" : /[yd]/i.test(f) && !/general/i.test(f) ? "date" : ""; });
  }
  function number(v, kind, from1904) {
    var x = Number(v); if (v === "" || !isFinite(x)) return v;
    if (kind === "percent") return String(Number((x * 100).toPrecision(15))) + "%";
    if (kind === "date" || kind === "year") { var d = new Date(Date.UTC(1899, 11, 30) + (Math.floor(x) + (from1904 ? 1462 : x < 60 ? 1 : 0)) * 864e5); if (x >= 1 && !isNaN(d)) return kind === "year" ? String(d.getUTCFullYear()) : d.toISOString().slice(0, 10); }
    return String(Number(x.toPrecision(15)));
  }
  function column(ref) { var n = 0; for (var i = 0; i < ref.length; i++) { var c = ref.charCodeAt(i) & 223; if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; }
  function sheet(xml, S, K, from1904) {
    var rows = [], merges = [], hiddenRows = 0, hiddenCols = [], uncalculated = 0, r = -1, c = -1, cell = null, grab = false, ph = 0, L;
    walk(xml, function (n, a, open, close) {
      if (n === "row" && open) { r = attr(a, "r") ? Number(attr(a, "r")) - 1 : r + 1; c = -1; if (!(r >= 0 && r < 1048576)) throw new Error("The file is damaged."); L = rows[r] = []; if (/^(1|true)$/.test(attr(a, "hidden"))) hiddenRows++; }
      else if (n === "c") { if (open) { var ref = attr(a, "r"); c = ref ? column(ref) : c + 1; cell = { t: attr(a, "t"), s: attr(a, "s"), v: "", f: false }; if (!L || c < 0 || c > 16383) cell = null; }
        if (close && cell) { if (cell.f && cell.v === "") uncalculated++; var v = cell.v; v = cell.t === "s" ? S[Number(v)] || "" : cell.t === "inlineStr" || cell.t === "str" ? excelText(v) : cell.t === "b" ? (v === "1" ? "TRUE" : "FALSE") : cell.t === "e" ? "NA" : cell.t === "d" ? v.slice(0, 10) : number(v.trim(), K[Number(cell.s || 0)], from1904); L[c] = v.replace(/\s+/g, " ").trim(); cell = null; } }
      else if (n === "f" && open && cell) cell.f = true;   // a formula; with no stored result (<v>) the cell is empty here
      else if (n === "rPh") ph += (open ? 1 : 0) - (close ? 1 : 0);
      else if (n === "v" || n === "t") grab = open && !close;
      else if (n === "col" && open && /^(1|true)$/.test(attr(a, "hidden"))) { for (var hc = Number(attr(a, "min")) - 1, he = Math.min(Number(attr(a, "max")) - 1, 16383); hc <= he && hiddenCols.length < 200; hc++) if (hc >= 0) hiddenCols.push(hc); }
      else if (n === "mergeCell" && open) { var q = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i.exec(attr(a, "ref") || ""); if (q) merges.push({ r0: q[2] - 1, r1: q[4] - 1, c0: column(q[1]), c1: column(q[3]) }); }
    }, function (t) { if (grab && !ph && cell) cell.v += t; });
    for (var i = 0; i < rows.length; i++) { rows[i] = rows[i] || []; for (var j = 0; j < rows[i].length; j++) if (rows[i][j] === undefined) rows[i][j] = ""; }
    return { rows: rows, merges: merges, hiddenRows: hiddenRows, hiddenCols: hiddenCols, uncalculated: uncalculated };
  }
  function path(base, target) { if (target.charAt(0) === "/") return target.toLowerCase(); var L = base.split("/").slice(0, -1); target.split("/").forEach(function (p) { if (p === "..") L.pop(); else if (p !== ".") L.push(p); }); return L.join("/").toLowerCase(); }

  function open(bytes) {
    return Promise.resolve().then(function () {
      var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), spent = { n: 0 };
      if (u32(b, 0) === 0xe011cfd0) throw new Error("This is an old Excel file (.xls) or one with a password. Open it in Excel, save it as .xlsx without a password, and choose that file; or copy the table and paste it.");
      if (u32(b, 0) !== 0x04034b50) throw new Error("This is not an Excel workbook.");
      var E = entries(b), get = function (n) { return E[n] ? part(b, E[n], spent) : Promise.resolve(""); };
      if (E["/content.xml"] && !E["/_rels/.rels"]) throw new Error("This is an OpenDocument file. Save it as .xlsx or .csv and choose that file.");
      function rels(xml, base) { var o = {}; walk(xml, function (n, a, op) { if (n === "Relationship" && op) o[attr(a, "Id")] = { type: String(attr(a, "Type")).replace(/^.*\//, ""), to: path(base, attr(a, "Target") || "") }; }); return o; }
      return get("/_rels/.rels").then(function (x) {
        var R = rels(x, "/"), k = Object.keys(R).filter(function (i) { return R[i].type === "officeDocument"; })[0], main = k ? R[k].to : "/xl/workbook.xml"; if (/\.bin$/.test(main)) throw new Error("This is a binary Excel file (.xlsb). Save it as .xlsx and choose that file."); if (!E[main]) throw new Error("This is not an Excel workbook.");
        return Promise.all([get(main), get(main.replace(/([^\/]+)$/, "_rels/$1.rels"))]).then(function (w) {
          var W = rels(w[1], main), list = [], d1904 = false, find = function (t) { var i = Object.keys(W).filter(function (q) { return W[q].type === t; })[0]; return i ? get(W[i].to) : Promise.resolve(""); };
          walk(w[0], function (n, a, op) { if (!op) return; if (n === "workbookPr") d1904 = /^(1|true)$/.test(attr(a, "date1904")); if (n === "sheet") { var id = (/(?:^|\s)\w+:id\s*=\s*["']([^"']*)/.exec(a) || [])[1], q = W[id]; if (q && q.type === "worksheet") list.push({ name: attr(a, "name") || "Sheet", hidden: /hidden/i.test(attr(a, "state") || ""), to: q.to }); } });
          if (!list.length) throw new Error("The workbook has no sheet with cells.");
          return Promise.all([find("sharedStrings"), find("styles")]).then(function (q) {
            var S = strings(q[0]), K = styles(q[1]), out = [];
            return list.reduce(function (p, s) { return p.then(function () { return get(s.to); }).then(function (x) { out.push(Object.assign({ name: s.name, hidden: s.hidden }, sheet(x, S, K, d1904))); }); }, Promise.resolve()).then(function () { return { sheets: out }; });
          });
        });
      });
    });
  }

  // ---------- one table out of a sheet ----------
  function quote(x) { return /["\t]|^#/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }
  function filled(r) { return r.filter(function (x) { return x !== undefined && x !== ""; }).length; }
  function colName(j) { var n = ""; for (j += 1; j > 0; j = Math.floor((j - 1) / 26)) n = String.fromCharCode(65 + (j - 1) % 26) + n; return n; }
  function table(sh, test) {
    var R = sh.rows, top = [], tries = [], best = null, most = 0;
    for (var i = 0; i < R.length && top.length < 20; i++) if (filled(R[i])) { top.push(i); most = Math.max(most, filled(R[i])); }
    if (top.length < 2) return null;
    function names(i) { return R[i].filter(function (x) { return x && isNaN(Number(x.replace("%", ""))); }).length; }
    // The rows below row i, with merged cells repeated downwards. A merged number is repeated only as a year or as the name of the
    // study (a column that says so, or the first one when no column says so); elsewhere (one n beside three arms) it may be the total of the rows, so it stays where it is and is named.
    function below(i, title, over) {
      var rows = [], at = {}, rep = {}, left = {}, wide = Math.max.apply(null, R.map(function (r) { return r.length; })), first = Math.min.apply(null, R.slice(i).filter(filled).map(function (r) { return r.findIndex(function (x) { return x; }); }));
      for (var r = i + 1; r < R.length; r++) if (filled(R[r])) { at[r] = rows.length; rows.push(R[r].slice()); }
      // What a heading says by itself, else what the heading above it says: "Study" over "no", but not "Study results" over "mean".
      function count(t) { return /(^|[^a-z])n(obs)?([^a-z]|$)|size|total|number of|sample|participant|patient|people|person|events|randomi[sz]ed/i.test(t) || /^(mean|average|median|sd|se|sem|effect|estimate|or|rr|hr|md|smd|p|weight)\b|^(result|outcome)s?$/i.test(t); }
      function yearly(t) { return /year(?!s|ly)/i.test(t); }
      function named(t) { return /study|studies|trial|author|citation|publication|source|\bid\b|^(name|reference|ref|label|record|paper|slab|studlab)$/i.test(t); }
      function group(t) { return /^((first |lead )?authors?|study|studies|trials?|publication|citation|source|reference|ref|paper|record|studlab|id)([ _-]*(id|identifier|no|nr|num|number|name|label|code|reference|ref|#))?[.:]?$/i.test(t); }
      function kind(c) { var t = title(c), o = over(c); return count(t) ? "count" : yearly(t) ? "year" : named(t) ? "study" : count(o) ? "count" : yearly(o) ? "year" : group(o) ? "study" : ""; }
      for (var j = 0, known = false; j < wide; j++) known = known || kind(j) === "study";
      function repeats(c) { var k = kind(c); return k === "year" || k === "study" || !k && c === first && !known; }
      sh.merges.forEach(function (m) {
        if (m.r0 <= i || m.r1 === m.r0) return; var c = m.c0, v = (R[m.r0] || [])[c], more = []; if (!v) return;
        for (var r = m.r0 + 1; r <= m.r1 && r < R.length; r++) if (at[r] !== undefined) more.push(at[r]); if (!more.length) return;
        if (!isNaN(Number(v.replace("%", ""))) && !repeats(c)) { left[c] = true; return; }
        more.forEach(function (q) { rows[q][c] = v; }); rep[c] = true;
      });
      function cols(o) { return Object.keys(o).map(Number); } return { rows: rows, repeated: cols(rep), left: cols(left) };
    }
    function make(i, above) {
      var head = R[i].slice(), w = head.length;
      var j, cols = [], over = above === undefined ? [] : R[above].slice(); if (above !== undefined) sh.merges.forEach(function (m) { if (m.r0 <= above && m.r1 >= above) for (var c = m.c0; c <= m.c1; c++) over[c] = (R[m.r0] || [])[m.c0] || ""; });
      if (above !== undefined) sh.merges.forEach(function (m) { if (m.r0 === above && m.r1 === i) for (var c = m.c0; c <= m.c1; c++) { head[c] = over[c]; over[c] = ""; } });
      var down = below(i, function (c) { return String(head[c] || "").trim(); }, function (c) { return String(over[c] || "").trim(); }), body = down.rows; body.forEach(function (r) { w = Math.max(w, r.length); });
      for (j = 0; j < w; j++) { if (over[j]) head[j] = (over[j] + " " + (head[j] || "")).trim(); if (head[j] || body.some(function (r) { return r[j]; })) cols.push(j); }
      return { i: i, joined: above !== undefined, repeated: down.repeated.map(function (c) { return head[c]; }), left: down.left.map(function (c) { return head[c]; }), text: [head].concat(body).map(function (r) { return cols.map(function (c) { return quote(r[c] || ""); }).join("\t"); }).join("\n"), rows: body.length };
    }
    top.forEach(function (i, n) { if (n === top.length - 1 && R.length <= i + 1 || names(i) < 2) return; var u = top[n - 1]; if (u !== undefined && u === i - 1 && filled(R[u]) > 1 && sh.merges.some(function (m) { return m.r0 <= u && m.r1 >= u && m.c1 > m.c0; })) tries.push([i, u]); tries.push([i]); });
    tries.forEach(function (t) { if (best) return; var x = make(t[0], t[1]); if (x.rows && test(x.text)) best = x; });
    if (!best) { var pick = [1, 0.8, 0.6].map(function (f) { return tries.filter(function (t) { return t.length === 1 && filled(R[t[0]]) >= f * most; })[0]; }).filter(Boolean)[0]; best = make(pick ? pick[0] : top[0]); if (!best.rows) return null; best.guess = true; }
    var notes = []; if (best.i > top[0] && !best.joined || best.joined && best.i - 1 > top[0]) notes.push("The names of the columns were taken from row " + (best.i + 1) + " of the sheet; what is above it was left out.");
    if (best.joined) notes.push("The headings in rows " + best.i + " and " + (best.i + 1) + " of the sheet were joined.");
    function named(L) { return L.map(function (x) { return x || "(no name)"; }).join(", "); }
    if (best.repeated.length) notes.push("Cells merged over several rows were repeated in each of those rows (" + named(best.repeated) + ").");
    if (best.left.length) notes.push("A number in " + named(best.left) + " is merged over several rows. It was not repeated, because it may be the total of those rows. Fill in the number for each row.");
    if (sh.uncalculated) notes.push(sh.uncalculated + (sh.uncalculated === 1 ? " cell holds a formula that has" : " cells hold formulas that have") + " no stored result (the file was probably written by a program that did not calculate them), so " + (sh.uncalculated === 1 ? "it was" : "they were") + " read as empty. Open the file in Excel, save it and upload it again, or paste the values.");
    // A hidden column is read like any other (the page cannot know it was hidden on purpose). Found by the 1 Jan 2027 sweep: a hidden "SE" column
    // beside a visible one, or a hidden column of variances, changed the table without a word. Named with its heading, so the person can check.
    if (sh.hiddenCols && sh.hiddenCols.length) {
      var hn = sh.hiddenCols.map(function (j) { var h = (sh.rows[best.i] || [])[j]; return (h ? "'" + h + "'" : "column " + colName(j)) + " (" + colName(j) + ")"; });
      notes.push((hn.length === 1 ? "A column is" : hn.length + " columns are") + " hidden in the sheet but included here: " + hn.slice(0, 6).join(", ") + (hn.length > 6 ? ", ..." : "") + ". If it is not meant to be analysed, delete it from the box.");
    }
    if (sh.hiddenRows) notes.push(sh.hiddenRows + (sh.hiddenRows === 1 ? " row is" : " rows are") + " hidden in the sheet (perhaps by a filter) but included here.");
    return { text: best.text, headerRow: best.i + 1, recognised: !best.guess, notes: notes };
  }
  // A text file in the encodings that Excel writes.
  function decode(bytes) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); if (b[0] === 255 && b[1] === 254) return new TextDecoder("utf-16le").decode(b); if (b[0] === 254 && b[1] === 255) return new TextDecoder("utf-16be").decode(b);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { return new TextDecoder("windows-1252").decode(b); }
  }
  var api = { open: open, table: table, decode: decode };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else global.AlmXlsx = api;
})(typeof window !== "undefined" ? window : globalThis);
