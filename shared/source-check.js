/* shared/source-check.js - is each typed number in the paper's own words?
 *
 * check(cells, text) looks for every number of one study in text pasted from its paper (abstract, results, a table)
 * and gives each a verdict with the sentence it rests on:
 *   together  found in one sentence with the numbers it belongs with (events with their total; estimate with both limits)
 *   alone     found, but no sentence holds it together with those numbers: it may be a different quantity
 *   percent   the count is not written out, but a percentage in the text equals events / total to the decimals printed
 *   sign      only the size is there: typed with a minus sign the text does not print ("a reduction of 0.42"), or
 *             typed without the one it does print
 *   rounded   the text gives it to fewer decimals than typed
 *   near      not there, but a number ONE typing slip away is (named, with its sentence)
 *   absent    not there in any of these forms
 * Read as numbers, not as characters: 0·78, .78, 12,345, 12 345, "twelve", a true minus sign. "12 150" may be one number
 * or two cells of a table row, so it is read both ways. A number followed by %
 * never matches a count, nor does one with a unit of time or dose or inside a name (12 weeks, 5 mg, COVID-19); the 95
 * of "95% CI" and P values never match anything. 3×10⁵ and 1.5e-3 are one number. Any dash in use as a minus is one.
 * 0,78 is a decimal comma; other single commas are too (12,5) when the text has no decimal points.
 *
 * It compares numbers with the text given. It cannot tell whether that sentence is about the right outcome or arm.
 * No DOM, no network, no language model.
 */
(function (global) {
  "use strict";
  var GROUPS = [["ev1", "n1"], ["ev0", "n0"], ["m1", "sd1", "n1"], ["m0", "sd0", "n0"], ["est", "lo", "hi"], ["est", "se"], ["est", "vi"], ["events", "total"], ["r", "n"]];
  var SIGNED = { m1: 1, m0: 1, est: 1, lo: 1, hi: 1, r: 1 };
  var COUNT = { ev1: 1, n1: 1, ev0: 1, n0: 1, events: 1, total: 1, n: 1 };
  var ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  var TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  var WORDS = {}; ONES.forEach(function (w, i) { WORDS[w] = i; }); TENS.forEach(function (w, i) { WORDS[w] = 20 + 10 * i; for (var j = 1; j < 10; j++) { WORDS[w + "-" + ONES[j]] = WORDS[w + " " + ONES[j]] = 20 + 10 * i + j; } }); WORDS.none = 0; WORDS.no = 0;
  var WORD_RE = "(?:" + TENS.join("|") + ")(?:[- ](?:" + ONES.slice(1, 10).join("|") + "))?|" + ONES.slice().sort(function (a, b) { return b.length - a.length; }).join("|") + "|none|no(?= (?:events?|deaths?|cases?|patients?|participants?))";
  var MINUS = "\u2212", MID = "\u00b7\u2219\u22c5\u2027\u30fb", TOKEN;
  var SUP = "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079", DASH = /[-\u2010-\u2015\u2212\ufe63\uff0d]/;
  var PCT = "(?:%|\uff05|\ufe6a|per ?cent|pct\\b)", PCT_AT = new RegExp("^\\s?" + PCT, "i"), CI_AT = new RegExp("^\\s?" + PCT + "\\s*[-\\u2010-\\u2015]?\\s*(?:CI|IC|CrI|CL|confidence|credible|prediction)", "i");
  // the 12 of "12-15%", "12 to 15%", "12 v 15%"
  var PCT_LATER = new RegExp("^\\s?(?:[-\\u2010-\\u2015]|to|or|and|vs?\\.?|versus)\\s?\\d+(?:[." + MID + ",]\\d+)?\\s?" + PCT, "i");
  var UNIT = /^(?:st|nd|rd|th)\b|^[-\u2010-\u2015\s]?(?:[mk\u00b5\u03bc]?g|mcg|m?l|mmol|mm ?hg|[cmk]?m|h|hrs?|hours?|days?|weeks?|wks?|months?|years?|yrs?|minutes?|mins?|seconds?)(?![A-Za-z])/i;
  var EXPO = new RegExp("^(?:\\s?[\u00d7x*]\\s?10(?:\\^\\s?([-\u2212]?\\d+)|([-\u2010-\u2015\u2212]\\d+)(?![\\d.])|(\u207b?[" + SUP + "]+))|e([-+\u2212]?\\d+)(?![\\w.]))", "i");
  // digits with thousands separators, or plain digits; then a decimal part with any of the points in use
  TOKEN = new RegExp("\\b(" + WORD_RE + ")\\b|(\\d{1,3}(?:[,\u2009\u202f\u00a0'\u2019 ]\\d{3})+(?!\\d)|\\d+)?(?:([." + MID + "])(\\d+))?", "gi");

  // A line break inside a sentence, as in text copied from a PDF, not the end of a table row: a bracket is still open, the
  // next line opens one, the words on either side of the break cannot end or start a row, or a long line goes on in lower case.
  var LINK = "of|to|and|or|in|from|by|than|vs\\.?|versus|with|for|among|between|was|were|is|the|out of|compared";
  var LINK_END = new RegExp("(?:(?:^|[\\s(])(?:" + LINK + "|a|an|CI|HR|RR|OR|MD|SMD|ratio|difference)[,:]?|[=(\\[/])\\s*$"), LINK_START = new RegExp("^\\s*(?:[(\\[]\\s?[-\\u2010-\\u2015\\u2212.\\dA-Za-z]|(?:" + LINK + ")\\s)");
  function wrapped(line, rest) {
    if (/^\n[^\S\n]*\n/.test(rest)) return false;     // a blank line
    var open = Math.max(line.lastIndexOf("("), line.lastIndexOf("[")), shut = Math.max(line.lastIndexOf(")"), line.lastIndexOf("]"));
    return (open > shut && line.length - open < 120) || LINK_END.test(line) || LINK_START.test(rest) ||
      (/^\s*[a-z]/.test(rest) && /[^\n\t]{50}$/.test(line));     // a long line that goes on in lower case is prose
  }
  function sentences(text) {
    var out = [], re = /(?:[.?!]["')\]]*\s+(?=[A-Z(\[])|\n+)/g, at = 0, m;
    while ((m = re.exec(text))) {
      if (m[0][0] === "\n" && wrapped(text.slice(Math.max(at, m.index - 200), m.index), text.slice(m.index, m.index + 40))) continue;
      out.push([at, m.index + m[0].length]); at = m.index + m[0].length;
    }
    if (at < text.length) out.push([at, text.length]); return out;
  }
  // numbers of a text: { v, dec, pct, neg, from, to, s (sentence index) }
  function tokens(text) {
    var out = [], sen = sentences(text), si = 0, m, points = new RegExp("\\d[." + MID + "]\\d").test(text), zeros = /(^|[^\d.,])0,\d/.test(text), comma = /(\d+),(\d+)(?![\d,]|\.\d)/y; TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(text))) {
      if (!m[0]) { TOKEN.lastIndex++; continue; }
      // a decimal comma, not a thousands separator or a list
      comma.lastIndex = m.index; var cm = !m[1] && !/[\d.,]/.test(text[m.index - 1] || " ") && comma.exec(text);
      if (cm && (cm[1] === "0" || (zeros && !points) || (cm[2].length !== 3 && !points))) { m = [cm[0], undefined, cm[1], ",", cm[2]]; m.index = comma.lastIndex - cm[0].length; TOKEN.lastIndex = comma.lastIndex; }
      // 12,150,25,148 is a comma-separated row, not 12150 and 25148
      if (m[2] && m[2].indexOf(",") > 0 && (/^,\d/.test(text.slice(m.index + m[2].length)) || /\d,$/.test(text.slice(Math.max(0, m.index - 2), m.index)))) {
        var cell = m.index; m = [/^\d+/.exec(m[2])[0]]; m[2] = m[0]; m.index = cell; TOKEN.lastIndex = cell + m[0].length;
      }
      var from = m.index, to = from + m[0].length, before = text[from - 1] || " ", after = text.slice(to, to + 14), v, dec = 0;
      if (m[1]) v = WORDS[m[1].toLowerCase()];
      else {
        if (/[A-Za-z_]/.test(before) && !/(^|[^A-Za-z])[nN]$/.test(text.slice(0, from))) continue;          // T4, HbA1c, IL6
        dec = m[4] ? m[4].length : 0; v = Number((m[2] || "0").replace(/\D/g, "") + (m[4] ? "." + m[4] : ""));
      }
      if (/\bhundred(?: and)? $/i.test(text.slice(Math.max(0, from - 13), from)) || /^[- ](?:hundred|thousand|million|billion)/i.test(after)) continue;
      if (new RegExp("^\u207b?[" + SUP + "]").test(after) || (/^10$/.test(m[0]) && /^\^/.test(after))) { TOKEN.lastIndex = to + /^\^?\s?\S*/.exec(text.slice(to))[0].length; continue; } // 5\u00b2 is not 5
      var ex = m[1] ? null : EXPO.exec(text.slice(to, to + 14));
      if (ex) {
        var pw = (ex[1] || ex[2] || ex[4] || ex[3].replace("\u207b", "-").replace(new RegExp("[" + SUP + "]", "g"), function (c) { return SUP.indexOf(c); })).replace(/^[\u2010-\u2015\u2212]/, "-");
        v = Number(String(v) + "e" + Number(pw)); dec = 0; to += ex[0].length; TOKEN.lastIndex = to; after = text.slice(to, to + 14);
      }
      if (v <= 1 && dec && /\bp(?:[- ]?values?)?\s?(?:of\s|[<=>\u2264\u2265]\s?)$/i.test(text.slice(Math.max(0, from - 12), from))) continue; // a P value
      if (/^(?:90|95|99)$/.test(m[0]) && /\b(?:CI|IC|CrI)[ :,]?$/i.test(text.slice(Math.max(0, from - 5), from))) continue;
      while (si < sen.length - 1 && from >= sen[si][1]) si++;
      var pct = PCT_AT.test(after) || PCT_LATER.test(text.slice(to, to + 24));
      if (pct && CI_AT.test(text.slice(to, to + 30))) continue; // the 95 of 95% CI
      // a minus, not the dash of a range (0.60-1.01) or a hyphen in a word
      var gap = / /.test(before) && DASH.test(text[from - 2] || "") ? 1 : 0, sign = text[from - 1 - gap] || " ", pre = text.slice(Math.max(0, from - 9), from - 1 - gap), neg = false;
      if (DASH.test(sign)) {
        if (gap) neg = /(?:^|[(\[,;:=<>]|\bto|\band)\s?$/i.test(pre) || (sign === MINUS && !/\d\)?\s?$/.test(pre));     // "(- 0.80 to - 0.04)"
        else neg = !/\d\)?$/.test(pre) && !/\d\s$/.test(pre) && (sign === MINUS || !/[A-Za-z]$/.test(pre) || dec > 0);   // "MD-0.42", not "IL-6"
      }
      var name = !neg && !gap && DASH.test(sign) && /[A-Za-z]$/.test(pre);
      var unit = name || UNIT.test(after);
      out.push({ v: v, dec: dec, pct: pct, unit: unit, r2: /\br\s?[2\u00b2]\s?[=:]\s?$/i.test(text.slice(Math.max(0, from - 7), from)), neg: neg, from: neg ? from - 1 - gap : from, to: to, s: si });
      // "12 150" with an ordinary space: a thousands separator, or two cells of a table copied as one line
      // (followed by a word it is prose: "12 345 patients")
      if (m[2] && m[2].indexOf(" ") > 0 && !/^\s*(?!(?:vs?|versus|and)\b)[a-z]/i.test(after)) {
        var row = out.length, parts = m[0].split(" "), pos = from;
        parts.forEach(function (q, i) {
          var last = i === parts.length - 1, point = last && m[4] ? q.length - m[4].length - 1 : q.length;
          out.push({ v: Number(q.slice(0, point).replace(/\D/g, "") + (point < q.length ? "." + m[4] : "")), dec: last ? dec : 0, pct: last && pct, neg: neg && i === 0,
            from: neg && i === 0 ? pos - 1 - gap : pos, to: pos + q.length, s: si, row: row });
          pos += q.length + 1;
        });
      }
    }
    return { list: out, sentences: sen };
  }
  function decimals(s) { var m = /\.(\d+)$/.exec(String(s).trim()); return m ? m[1].length : 0; }
  function round(x, d) { var p = Math.pow(10, d); return Math.round((x + (x < 0 ? -1 : 1) * 1e-12) * p) / p; }
  function plain(x) { var s = String(Math.abs(x)); return s.replace(/^0\./, "."); }
  // One slip apart: a digit wrong, left out or added, two neighbours exchanged, or the point one place out.
  function slip(a, b) {
    if (a === b) return null; a = Math.abs(a); b = Math.abs(b);
    var x = plain(a), y = plain(b), i;
    if (x === y) return null;
    if (a > 0 && b > 0 && (x.indexOf(".") >= 0 || y.indexOf(".") >= 0) && (Math.abs(a / b - 10) < 1e-9 || Math.abs(b / a - 10) < 1e-9)) return "decimal point one place out";
    if (x.length === y.length) {
      var d = []; for (i = 0; i < x.length; i++) if (x[i] !== y[i]) d.push(i);
      if (d.length === 1 && x[d[0]] !== "." && y[d[0]] !== ".") return "one digit different";
      if (d.length === 2 && d[1] === d[0] + 1 && x[d[0]] === y[d[1]] && x[d[1]] === y[d[0]] && x[d[0]] !== "." && x[d[1]] !== ".") return "two digits exchanged";
      return null;
    }
    var L = x.length > y.length ? x : y, S = L === x ? y : x; if (L.length !== S.length + 1) return null;
    for (i = 0; i < L.length; i++) if (L[i] !== "." && L.slice(0, i) + L.slice(i + 1) === S) return L === x ? "one digit too many" : "one digit left out";
    return null;
  }

  // cells: [{ role, column, typed }] of one study
  function check(cells, text) {
    text = String(text || ""); var T = tokens(text), toks = T.list;
    cells = cells.map(function (c) { var s = String(c.typed).trim(); return { role: c.role, column: c.column, typed: c.typed, v: s === "" ? NaN : Number(s), dec: decimals(s) }; });
    var byRole = {}; cells.forEach(function (c) { byRole[c.role] = c; });
    function usable(c, t) { return !((t.pct || t.unit) && COUNT[c.role]) && !(t.r2 && c.role === "r"); }
    // One cell of "12 150" counts only if the others are typed numbers too, or one slip from it: else it is 12150.
    toks = toks.filter(function (t) { return t.row === undefined || toks.every(function (u) { return u.row !== t.row || u === t || cells.some(function (c) { return Math.abs(c.v) === u.v || slip(c.v, u.v); }); }); });
    function exact(c, t) { return usable(c, t) && Math.abs(Math.abs(c.v) - t.v) <= 1e-9 * Math.max(1, t.v); }
    function hits(c, f) { return toks.filter(function (t) { return f(c, t); }); }
    function rounded(c, t) { return usable(c, t) && t.dec > 0 && t.dec < c.dec && Math.abs(round(Math.abs(c.v), t.dec) - t.v) < 1e-9; }
    cells.forEach(function (c) {
      c.h = isFinite(c.v) ? hits(c, exact) : [];
      if (SIGNED[c.role] && c.v) { var right = c.h.filter(function (t) { return t.neg === c.v < 0; }); if (right.length) c.h = right; }
    });
    function partners(c) { var best = []; GROUPS.forEach(function (g) { if (g.indexOf(c.role) < 0) return; var have = g.filter(function (r) { return r !== c.role && byRole[r]; }); if (g.every(function (r) { return byRole[r]; }) && have.length > best.length) best = have; }); return best; }
    // the hit whose sentence holds most partners; each number of the text can stand for one typed number only
    function bestHit(c, list) {
      var ps = partners(c), top = null;
      list.forEach(function (t) {
        var used = [t], n = 0, near = 0;
        ps.forEach(function (r) {
          var q = byRole[r].h.filter(function (u) { return u.s === t.s && !used.some(function (w) { return u.from < w.to && w.from < u.to; }); }).sort(function (a, b) { return Math.abs(a.from - t.from) - Math.abs(b.from - t.from); })[0];
          if (q) { used.push(q); n++; near += Math.abs(q.from - t.from); }
        });
        if (!top || n > top.n || (n === top.n && near < top.near)) top = { t: t, n: n, near: near, of: ps.length, used: used };
      });
      return top;
    }
    var out = cells.map(function (c) {
      var o = { role: c.role, column: c.column, typed: c.typed, verdict: "absent", sentence: "", marks: [], other: null, slip: null };
      function rest(t, more) { var s = T.sentences[t.s]; o.sentence = text.slice(s[0], s[1]).replace(/\s+$/, ""); o.marks = [t].concat(more || []).map(function (u) { return [u.from - s[0], u.to - s[0]]; }).sort(function (a, b) { return a[0] - b[0]; }); }
      if (!isFinite(c.v)) { o.verdict = "unreadable"; return o; }
      var b = bestHit(c, c.h);
      if (b) {
        o.verdict = b.n === b.of ? "together" : "alone"; if (c.v < 0 && !b.t.neg && b.of === 0) o.verdict = "sign"; if (c.v < 0 && !c.h.some(function (t) { return t.neg; })) o.verdict = "sign";
        if (c.v > 0 && SIGNED[c.role] && c.h.every(function (t) { return t.neg; })) o.verdict = "sign";
        rest(b.t, b.used.slice(1)); if (o.verdict !== "alone") return o;
      }
      var tot = { ev1: "n1", ev0: "n0", events: "total" }[c.role];
      if (tot && byRole[tot] && byRole[tot].v > 0 && c.v > 0 && !(b && b.n)) { // events given as a percentage of the typed total
        var p = 100 * c.v / byRole[tot].v, pt = toks.filter(function (t) { return t.pct && t.v > 0 && Math.abs(round(p, t.dec) - t.v) < 1e-9; });
        // whole-number percentages of large totals fit many counts, so they are not accepted as support
        pt = pt.filter(function (t) { return 100 / byRole[tot].v >= Math.pow(10, -t.dec) / 2; });
        if (pt.length) { o.verdict = "percent"; o.other = pt[0].v; rest(pt[0]); return o; }
      }
      if (b) return o;
      var r = hits(c, rounded); if (r.length) { o.verdict = "rounded"; o.other = r[0].v; rest(r[0]); return o; }
      var near = []; toks.forEach(function (t) { if (!usable(c, t) || (COUNT[c.role] && t.dec)) return; var s = slip(c.v, t.v); if (s) { var bh = bestHit(c, [t]); near.push({ t: t, s: s, n: bh.n, used: bh.used }); } });
      // a number already claimed by another typed number of this study is a poor suggestion
      near = near.filter(function (q) { return !cells.some(function (d) { return d !== c && d.h.indexOf(q.t) >= 0 && bestHit(d, d.h).t === q.t; }); });
      near.sort(function (x, y) { return y.n - x.n; });
      if (near.length && (String(Math.abs(c.v)).replace(".", "").length > 1 || near[0].n > 0)) { o.verdict = "near"; o.other = near[0].t.v; o.slip = near[0].s; o._s = near[0].t.s; rest(near[0].t, near[0].used.slice(1)); }
      return o;
    });
    // A right number is not held against its mistyped partner: "alone" becomes "together" when every partner is either
    // in its sentence or has its likely correct value there.
    out.forEach(function (o, i) {
      if (o.verdict !== "alone") return; var c = cells[i];
      var good = c.h.filter(function (t) { return partners(c).every(function (r) { var j = cells.indexOf(byRole[r]), q = out[j]; return q.verdict === "near" ? q._s === t.s : byRole[r].h.some(function (u) { return u.s === t.s && (u.to <= t.from || t.to <= u.from); }); }); })[0];
      if (good) { o.verdict = "together"; var s = T.sentences[good.s]; o.sentence = text.slice(s[0], s[1]).replace(/\s+$/, ""); o.marks = [[good.from - s[0], good.to - s[0]]]; }
    });
    out.forEach(function (o) { delete o._s; });
    return out;
  }
  var TEXT = {
    together: "In the text, with the numbers it belongs with", alone: "In the text, but not in one sentence with the numbers it belongs with", percent: "Not written as a count; fits a percentage in the text",
    sign: "In the text, but the minus sign differs; check the direction", rounded: "In the text with fewer decimals", near: "Not in the text; a number one slip away is", absent: "Not in the text", unreadable: "Not a number"
  };
  function ok(v) { return v === "together" || v === "percent"; }
  var api = { check: check, tokens: tokens, slip: slip, TEXT: TEXT, ok: ok };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSourceCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
