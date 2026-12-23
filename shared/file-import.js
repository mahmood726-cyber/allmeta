/* AlmImport: read .xlsx and RevMan (.rm5/.revman) files in the browser into tab-separated text for Analyse my data.
 * No library: a small zip reader (stored and deflate, via DecompressionStream) and regex XML readers.
 * Legacy .xls and password-protected files are refused with a clear message. Nothing is uploaded. */
(function (global) {
  "use strict";
  var MAX_ENTRY = 40e6;
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function td(bytes) { return new TextDecoder("utf-8").decode(bytes); }
  function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser cannot unzip files; export the sheet as CSV and open that."));
    var ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter(); w.write(bytes); w.close();
    return new Response(ds.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  // zip: returns { name -> {method, csize, usize, off} } from the central directory
  function readZip(b) {
    var eocd = -1; for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("Not a zip file (an .xlsx is a zip). If this is an old .xls file, save it as .xlsx or CSV first.");
    var n = u16(b, eocd + 10), off = u32(b, eocd + 16), ents = {};
    for (var e = 0; e < n; e++) {
      if (u32(b, off) !== 0x02014b50) throw new Error("The zip directory is damaged.");
      var flag = u16(b, off + 8), method = u16(b, off + 10), csize = u32(b, off + 20), usize = u32(b, off + 24), nl = u16(b, off + 28), xl = u16(b, off + 30), cl = u16(b, off + 32), lh = u32(b, off + 42);
      var name = td(b.subarray(off + 46, off + 46 + nl));
      if (flag & 1) throw new Error("This file is password-protected; remove the password or export as CSV.");
      ents[name] = { method: method, csize: csize, usize: usize, lh: lh };
      off += 46 + nl + xl + cl;
    }
    return ents;
  }
  function entryBytes(b, ent) {
    if (ent.usize > MAX_ENTRY) return Promise.reject(new Error("A part of this file is too large to read here (over 40 MB uncompressed)."));
    var lh = ent.lh; if (u32(b, lh) !== 0x04034b50) return Promise.reject(new Error("The zip is damaged."));
    var start = lh + 30 + u16(b, lh + 26) + u16(b, lh + 28), raw = b.subarray(start, start + ent.csize);
    if (ent.method === 0) return Promise.resolve(raw);
    if (ent.method === 8) return inflateRaw(raw);
    return Promise.reject(new Error("Unsupported zip compression."));
  }
  function unent(s) { return s.replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); }).replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(+d); }).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"); }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref), c = 0; for (var i = 0; i < m[1].length; i++) c = c * 26 + m[1].charCodeAt(i) - 64; return c - 1; }
  function sharedStrings(xml) {
    var out = [], re = /<si\b[^>]*>([\s\S]*?)<\/si>/g, m;
    while ((m = re.exec(xml))) { var t = "", r2 = /<t\b[^>]*>([\s\S]*?)<\/t>/g, q; while ((q = r2.exec(m[1]))) t += q[1]; out.push(unent(t)); }
    return out;
  }
  function sheetRows(xml, sst) {
    var rows = [], reR = /<row\b[^>]*>([\s\S]*?)<\/row>/g, mr;
    while ((mr = reR.exec(xml))) {
      var row = [], reC = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, mc;
      while ((mc = reC.exec(mr[1]))) {
        var attrs = mc[1], body = mc[2] || "", ref = /\br="([A-Z]+\d+)"/.exec(attrs), t = /\bt="(\w+)"/.exec(attrs), v = /<v>([\s\S]*?)<\/v>/.exec(body), val = "";
        if (t && t[1] === "inlineStr") { var tt = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body); val = tt ? unent(tt[1]) : ""; }
        else if (v) val = t && t[1] === "s" ? (sst[+v[1]] === undefined ? "" : sst[+v[1]]) : t && t[1] === "b" ? (v[1] === "1" ? "TRUE" : "FALSE") : unent(v[1]);
        if (ref) { var ci = colIndex(ref[1]); while (row.length < ci) row.push(""); row[ci] = val; } else row.push(val);
      }
      rows.push(row);
    }
    return rows;
  }
  function tsv(rows) {
    var w = Math.max.apply(null, rows.map(function (r) { return r.length; }).concat([0]));
    return rows.map(function (r) { var o = []; for (var i = 0; i < w; i++) o.push(String(r[i] === undefined ? "" : r[i]).replace(/[\t\r\n]+/g, " ")); return o.join("\t"); }).join("\n");
  }
  function xlsxToText(bytes) {
    var ents = readZip(bytes), get = function (n) { return ents[n] ? entryBytes(bytes, ents[n]).then(td) : Promise.resolve(null); };
    if (!ents["xl/workbook.xml"]) return Promise.reject(new Error("This zip is not an Excel workbook (.xlsx)."));
    return Promise.all([get("xl/workbook.xml"), get("xl/_rels/workbook.xml.rels"), get("xl/sharedStrings.xml")]).then(function (a) {
      var wb = a[0], rels = a[1] || "", sheets = [], re = /<sheet\b([^>]*)\/?>/g, m;
      while ((m = re.exec(wb))) { var nm = /\bname="([^"]*)"/.exec(m[1]), rid = /\br:id="([^"]*)"/.exec(m[1]); if (nm && rid) sheets.push({ name: unent(nm[1]), rid: rid[1] }); }
      if (!sheets.length) throw new Error("The workbook has no sheets.");
      var target = null, rr = new RegExp('<Relationship\\b[^>]*\\bId="' + sheets[0].rid + '"[^>]*>'), mm = rr.exec(rels);
      if (mm) { var tg = /\bTarget="([^"]*)"/.exec(mm[0]); if (tg) target = tg[1].replace(/^\//, "").replace(/^(?!xl\/)/, "xl/"); }
      if (!target || !ents[target]) target = "xl/worksheets/sheet1.xml";
      if (!ents[target]) throw new Error("Could not find the first sheet in the workbook.");
      return get(target).then(function (sx) {
        var rows = sheetRows(sx, a[2] ? sharedStrings(a[2]) : []).filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); });
        return { text: tsv(rows), notes: ["Read the first sheet (" + sheets[0].name + ")" + (sheets.length > 1 ? "; this workbook has " + sheets.length + " sheets, the others were ignored. Move the sheet you want to the front, or export it as CSV." : ".")], rows: rows.length };
      });
    });
  }
  // ---- RevMan ----
  function attr(s, name) { var m = new RegExp("\\b" + name + '="([^"]*)"').exec(s); return m ? unent(m[1]) : null; }
  function rm5Outcomes(xml) {
    var studies = {}, rs = /<STUDY\b([^>]*)>/g, m;
    while ((m = rs.exec(xml))) { var id = attr(m[1], "ID"), nm = attr(m[1], "NAME"); if (id && nm && !studies[id]) studies[id] = nm; }
    var outs = [], re = /<(DICH|CONT)_OUTCOME\b([\s\S]*?)<\/\1_OUTCOME>/g, mo;
    while ((mo = re.exec(xml))) {
      var kind = mo[1], head = mo[2], title = (/<NAME>([\s\S]*?)<\/NAME>/.exec(head) || [])[1] || "outcome", rows = [], rd = new RegExp("<" + kind + "_DATA\\b([^>]*?)\\/?>", "g"), md;
      while ((md = rd.exec(head))) {
        var a = md[1], sid = attr(a, "STUDY_ID"), nm2 = studies[sid] || attr(a, "STUDY_ID") || "Study";
        if (kind === "DICH") rows.push([nm2, attr(a, "EVENTS_1"), attr(a, "TOTAL_1"), attr(a, "EVENTS_2"), attr(a, "TOTAL_2")]);
        else rows.push([nm2, attr(a, "MEAN_1"), attr(a, "SD_1"), attr(a, "TOTAL_1"), attr(a, "MEAN_2"), attr(a, "SD_2"), attr(a, "TOTAL_2")]);
      }
      if (!rows.length) continue;
      var header = kind === "DICH" ? ["study", "events_treatment", "n_treatment", "events_control", "n_control"] : ["study", "mean_treatment", "sd_treatment", "n_treatment", "mean_control", "sd_control", "n_control"];
      outs.push({ title: unent(title.replace(/<[^>]+>/g, "")).trim(), kind: kind === "DICH" ? "binary" : "continuous", text: tsv([header].concat(rows)), rows: rows.length });
    }
    return outs;
  }
  function rm5ToText(xml) {
    if (!/<COCHRANE_REVIEW\b|<REVMAN\b|<DICH_OUTCOME\b|<CONT_OUTCOME\b/.test(xml)) throw new Error("This does not look like a RevMan file.");
    var outs = rm5Outcomes(xml);
    if (!outs.length) throw new Error("No dichotomous or continuous outcome data found in this RevMan file (generic inverse-variance outcomes are not read yet).");
    return { text: outs[0].text, outcomes: outs, notes: ["Read outcome 1 of " + outs.length + ": " + outs[0].title + ". RevMan's first group is treated as the treatment group, the second as control; check the direction in your review."], rows: outs[0].rows };
  }
  function fromBytes(name, bytes) {
    var n = String(name || "").toLowerCase();
    if (/\.xls$/.test(n)) return Promise.reject(new Error("Old .xls files are not supported; save as .xlsx or CSV."));
    if (/\.xlsx$/.test(n) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) return Promise.resolve().then(function () { return xlsxToText(bytes); });
    if (/\.(rm5|revman|xml)$/.test(n)) { try { return Promise.resolve(rm5ToText(td(bytes))); } catch (e) { return Promise.reject(e); } }
    return Promise.reject(new Error("Unsupported file type."));
  }
  var api = { fromBytes: fromBytes, xlsxToText: xlsxToText, rm5ToText: rm5ToText };
  global.AlmImport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
