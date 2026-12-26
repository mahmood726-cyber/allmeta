/* shared/citation-import.js: readers for reference files that the Screen and Extract pages accept.
 *
 *   parseNbib(text)       PubMed / MEDLINE tagged format (.nbib)
 *   parseBibtex(text)     BibTeX (.bib): nested braces, "quoted" and bare values, LaTeX accents, " and " authors
 *   isBibtex(text)        does the text hold BibTeX entries?
 *   csvDelimiter(text)    "," ";" or TAB: the one that makes a title column in the first row ("," otherwise)
 *   CSV_NAMES             column names used by common exports (Zotero, Scopus, Web of Science, Covidence, Rayyan)
 *
 * Records are { title, abstract, authors:[], year, journal, doi, pmid, keywords:[] }.
 * Browser global: window.AlmCitationImport. Node: module.exports. */
(function (global) {
  "use strict";

  var CSV_NAMES = {
    title: ["title", "article title", "primary title", "ti"],
    abstract: ["abstract", "abstract note", "ab"],
    authors: ["authors", "author", "author(s)", "au"],
    year: ["year", "publication year", "published year", "pubyear", "py"],
    journal: ["journal", "source title", "publication title", "journal/book", "source", "jo", "publication"]
  };

  function blank() { return { authors: [], keywords: [] }; }

  function parseNbib(text) {
    var recs = [], cur = null, last = null;
    function flush() { if (cur && (cur.title || cur.abstract)) recs.push(cur); cur = null; last = null; }
    String(text).replace(/^\uFEFF/, "").split(/\r\n?|\n/).forEach(function (line) {
      if (/^\s{6}\S/.test(line)) { if (cur && last) cur[last] += " " + line.trim(); return; }
      var m = line.match(/^([A-Z]+)\s*-\s?(.*)$/);
      if (!m) return;
      var tag = m[1], val = m[2].trim(); last = null;
      if (tag === "PMID") { flush(); cur = blank(); cur.pmid = val; return; }
      if (!cur) cur = blank();
      if (tag === "TI") { cur.title = (cur.title ? cur.title + " " : "") + val; last = "title"; }
      else if (tag === "AB") { cur.abstract = (cur.abstract ? cur.abstract + " " : "") + val; last = "abstract"; }
      else if (tag === "AU") { if (val) cur.authors.push(val); }
      else if (tag === "DP") cur.year = (val.match(/\d{4}/) || [""])[0];
      else if (tag === "TA" || tag === "JT") { if (!cur.journal) cur.journal = val; }
      else if (tag === "LID" || tag === "AID") { var d = /\[doi\]/i.test(val) && val.match(/10\.\d{4,}\/[^\s\[\]]+/); if (d && !cur.doi) cur.doi = d[0]; }
      else if (tag === "MH" || tag === "OT") { if (val) cur.keywords.push(val.replace(/^\*/, "")); }
    });
    flush();
    return recs;
  }

  // ---- BibTeX ----
  var ACCENT = { '"': "\u0308", "'": "\u0301", "`": "\u0300", "^": "\u0302", "~": "\u0303", "=": "\u0304", ".": "\u0307",
    u: "\u0306", v: "\u030C", H: "\u030B", c: "\u0327", k: "\u0328", r: "\u030A" };
  var LETTER = { ss: "\u00DF", o: "\u00F8", O: "\u00D8", ae: "\u00E6", AE: "\u00C6", oe: "\u0153", OE: "\u0152", l: "\u0142", L: "\u0141", aa: "\u00E5", AA: "\u00C5", i: "i", j: "j" };
  function unlatex(s) {
    return String(s)
      .replace(/\\(["'`^~=.])\s*(?:\{\s*\\?([A-Za-z])\s*\}|\\?([A-Za-z]))/g, function (m, a, x, y) { return (x || y) + ACCENT[a]; })
      .replace(/\\([uvHckr])(?:\s*\{\s*\\?([A-Za-z])\s*\}|\s+([A-Za-z]))/g, function (m, a, x, y) { return (x || y) + ACCENT[a]; })
      .replace(/\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i|j)(?![A-Za-z])\s*(?:\{\})?/g, function (m, a) { return LETTER[a]; })
      .replace(/\\([&%_$#{}])/g, function (m, c) { return c === "{" || c === "}" ? "" : c; })
      .replace(/\\(?:emph|textit|textbf|textsc|textsuperscript|textsubscript|mathrm|text)\s*(?=\{)/g, "")
      .replace(/[{}]/g, "").replace(/---?/g, "\u2013").replace(/([^\\])~/g, "$1 ")
      .replace(/\s+/g, " ").trim().normalize("NFC");
  }
  // " and " separates authors only outside braces: {Research and Development Group} is one author.
  function splitAnd(s) {
    var out = [], depth = 0, cur = "";
    s.split(/(\s+and\s+|[{}])/i).forEach(function (t) {
      if (t === "{") depth++; else if (t === "}") depth--;
      if (!depth && /^\s+and\s+$/i.test(t)) { out.push(cur); cur = ""; } else cur += t;
    });
    out.push(cur);
    return out;
  }
  function isBibtex(text) { return /^\s*@[A-Za-z]+\s*[{(]\s*[^\s,{}()]*\s*,/m.test(String(text)); }
  function parseBibtex(text) {
    var s = String(text).replace(/^\uFEFF/, ""), recs = [], re = /@([A-Za-z]+)\s*[{(]/g, m, macro = {};
    s.replace(/@string\s*[{(]\s*([\w-]+)\s*=\s*(?:"([^"]*)"|\{([^{}]*)\})/gi, function (x, k, a, b) { macro[k.toLowerCase()] = a != null ? a : b; return x; });
    while ((m = re.exec(s)) !== null) {
      if (/^(comment|string|preamble)$/i.test(m[1])) continue;
      var i = s.indexOf(",", re.lastIndex), f = {};
      if (i < 0) break;
      // an entry without a citation key starts with its first field; skipping to the comma lost that field
      if (s.slice(re.lastIndex, i).indexOf("=") >= 0) i = re.lastIndex; else i++;
      for (;;) {
        var h = /^[\s,]*([A-Za-z][\w:.+\/-]*)\s*=\s*/.exec(s.slice(i, i + 400));
        if (!h) break;
        i += h[0].length;
        var parts = [];
        for (;;) {                                    // value parts joined by "#"
          var ch = s[i], start, depth;
          if (ch === "{") {
            for (start = ++i, depth = 1; i < s.length && depth; i++) { if (s[i] === "\\") i++; else if (s[i] === "{") depth++; else if (s[i] === "}") depth--; }
            parts.push(s.slice(start, i - 1));
          } else if (ch === '"') {
            for (start = ++i, depth = 0; i < s.length && !(s[i] === '"' && !depth); i++) { if (s[i] === "\\") i++; else if (s[i] === "{") depth++; else if (s[i] === "}") depth--; }
            parts.push(s.slice(start, i)); i++;
          } else {
            var bare = /^[^\s,#})]*/.exec(s.slice(i, i + 200))[0]; parts.push(Object.prototype.hasOwnProperty.call(macro, bare.toLowerCase()) ? macro[bare.toLowerCase()] : bare); i += bare.length;
          }
          var cat = /^\s*#\s*/.exec(s.slice(i, i + 50));
          if (!cat) break;
          i += cat[0].length;
        }
        f[h[1].toLowerCase()] = parts.join("");
      }
      re.lastIndex = i;
      if (!f.title && !f.abstract) continue;
      recs.push({
        title: unlatex(f.title || ""), abstract: unlatex(f.abstract || ""),
        authors: splitAnd(f.author || "").map(unlatex).filter(function (a) { return a && a !== "others"; }),
        year: ((f.year || f.date || "").match(/\d{4}/) || [""])[0],
        journal: unlatex(f.journal || f.journaltitle || f.booktitle || ""),
        doi: (f.doi || "").replace(/\\_/g, "_").replace(/[{}]/g, "").trim(), pmid: (f.pmid || "").replace(/\D/g, ""),
        keywords: unlatex(f.keywords || "").split(/[;,]/).map(function (k) { return k.trim(); }).filter(Boolean)
      });
    }
    return recs;
  }

  function csvDelimiter(text) {
    var first = String(text).replace(/^\uFEFF/, "").replace(/^\s*\n/, "").split(/\r|\n/, 1)[0];
    var best = [",", ";", "\t"].filter(function (d) {
      return first.split(d).some(function (c) { return CSV_NAMES.title.indexOf(c.replace(/^\s*"|"\s*$/g, "").trim().toLowerCase()) >= 0; });
    });
    // A header that is just "title" has no delimiter to tell; keep the comma.
    return best.length ? best[0] : ",";
  }

  var api = { parseNbib: parseNbib, parseBibtex: parseBibtex, isBibtex: isBibtex, csvDelimiter: csvDelimiter, CSV_NAMES: CSV_NAMES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCitationImport = api;
})(typeof window !== "undefined" ? window : globalThis);
