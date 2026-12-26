/* Duplicate review for Screen: which pairs still need a reviewer, and what their decisions mean.
   The page suggests pairs; only a stored reviewer decision sets a record aside. No DOM in here. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScreenDuplicates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function key(a, b) { return JSON.stringify([String(a), String(b)].sort()); }
  function doi(r) { return String(r.doi || '').trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '').toLowerCase(); }
  function pmid(r) { return String(r.pmid || '').trim(); }

  function screened(r) { return [r, r.fullText || {}].some(function (s) { return !!((s.r1 && s.r1.d) || (s.r2 && s.r2.d)); }); }

  function unionFind() {
    var parent = new Map();
    function find(x) {
      var root = x, next;
      while (parent.has(root)) root = parent.get(root);
      while (parent.has(x)) { next = parent.get(x); if (next !== root) parent.set(x, root); x = next; }
      return root;
    }
    return { find: find, join: function (a, b) { a = find(a); b = find(b); if (a === b) return false; parent.set(b, a); return true; } };
  }

  // The numbers in a title, read whole and in order: "0.5" and ".5" are not "5", "2.0" is "2", "1,000" and "1 000" are "1000" ("D3 800" stays 3 and 800).
  // A slash divides only a small proper fraction in lowest terms ("1/2", "3/16"): "5/160 mg" and "10/320 mg" keep both numbers, as do "100/25", "4/5 mg" against "8/10 mg"
  // (4/5 is the only fraction that reads 0.8) and "3/6-month" against "6/12-month".
  // Fractions read as their value ("½" and "1/2" are 0.5, "1½" is 1.5); "0,125" is a decimal (thousands never start with 0);
  // a hyphen after a letter or digit ("D-3 800") starts neither a sign nor a thousands group; a minus after "≤", "≥" or "≈" is a sign.
  // "~20" is about 20, not minus 20 (the sign marker is a private-use character that titles do not contain).
  // A Roman numeral after "phase", "stage", "type", "grade" or "class" is always read as its number, so "phase III" is "phase 3" and
  // "type I" is not "type II"; "type-II" and the one-character "Ⅱ" are "type II".
  // mode "sep" reads "12/23" as the two numbers 12 and 23; mode "mixed" reads "1 1/2" and "1 ½" as 1.5.
  // Two databases write one number in different ways, so some rules have a second reading, named by a letter in alt:
  // "p" reads PubMed's "10(9)" and "10^9" as "109" (a superscript lost in Scopus);
  // "t" keeps "2 100" as 2 and 100; "c" keeps "1,25" as 1 and 25; "s" reads "- 5" as minus 5; "h" reads the hyphen in "Omega-3" as a minus; "r" reads "6 -12" as the range 6 to 12.
  // A dash written for a minus ("–20", "‐20") is that minus, and "+/-" is "±". can collects the letters that apply to this title.
  function titleNumbers(t, mode, alt, can) {
    var s = String(t || "");
    function frac(a, b) { var x = Number(a), y = Number(b), r; if (!(x < y && y <= 16)) return false; while (y) { r = x % y; x = y; y = r; } return x === 1; }
    function use(flag, re) { var hit = re.test(s); if (hit && can && can.indexOf(flag) < 0) can.push(flag); return hit && String(alt || "").indexOf(flag) >= 0; }
    s = s.replace(/[\u2160-\u217f]/g, function (x) { return x.normalize("NFKC"); }).replace(/\b((?:phase|stage|type|grade|class)(?:\s+|\s?-\s?))([ivx]+[ab]?(?:\s?[\/-]\s?[ivx]+[ab]?)*)(?![\p{L}\d])/giu, function (m, w, r) {
      var ok = true, out = r.replace(/[ivx]+/gi, function (x) { var v = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"].indexOf(x.toLowerCase()) + 1; if (!v) ok = false; return String(v); });
      return ok ? w + out : m;
    });
    s = s.replace(/(\d)\s*([\/⁄／])\s*(?=\d)/g, "$1$2");   // "1 / 2" is written "1/2" elsewhere
    if (mode === "mixed") s = s.replace(/(?<![\d.,\/])(\d{1,3})\s+(\d{1,3})[\/⁄](\d{1,3})(?![\d.,\/])/g, function (m, w, a, b) { return frac(a, b) ? String(Number(w) + Number(a) / Number(b)) : m; });
    s = s.replace(mode === "mixed" ? /(?:(\d)\s?)?([¼-¾⅐-⅞])/g : /(\d)?([¼-¾⅐-⅞])/g, function (m, d, f) { var p = f.normalize("NFKC").split("⁄"), v = Number(p[0]) / Number(p[1]); return String(d ? Number(d) + v : v); })
      .normalize("NFKC").replace(/[‐-―−]/g, "-").replace(/\+ ?\/ ?-/g, "±");
    if (use("p", /(?<![\d.,])10(?:\^\(?|\(\^?)-?\d{1,2}/)) s = s.replace(/(?<![\d.,])10(?:\^\(?|\(\^?)(-?\d{1,2})\)?/g, "10$1");
    s = s.replace(/(?<![\d.,\/])(\d{1,3})[\/⁄](\d{1,3})(?![\d.,\/])/g, function (m, a, b) { return mode !== "sep" && frac(a, b) ? String(Number(a) / Number(b)) : m; })
      .replace(/(?<![\d.,])0,(?=\d)/g, "0.").replace(/(\d),(?=\d{3}\b)/g, "$1");
    if (!use("t", /(?<![\p{L}\d.,])(?<![\p{L}\d]-)\d{1,3}[    ]\d{3}\b/u)) s = s.replace(/(?<![\p{L}\d.,])(?<![\p{L}\d]-)(\d{1,3})[    ](?=\d{3}\b)/gu, "$1");
    if (!use("c", /\d,\d{1,2}(?!\d)/)) s = s.replace(/(\d),(?=\d{1,2}(?!\d))/g, "$1.");
    if (use("r", /\d\s+-[.·]?\d/)) s = s.replace(/(\d)\s+-(?=[.·]?\d)/g, "$1 ");
    if (use("h", /\p{L}-[.·]?\d/u)) s = s.replace(/(?<=\p{L})-(?=[.·]?\d)/gu, " ");
    s = use("s", /(?:^|[\s(\[\/:;=<>~≈≤≥])-[  ][.·]?\d/) ? s.replace(/(^|[\s(\[\/:;=<>~≈≤≥])-[  ]?(?=[.·]?\d)/g, "$1") : s.replace(/(^|[\s(\[\/:;=<>~≈≤≥])-(?=[.·]?\d)/g, "$1");
    return (s.match(/?\d*[.·]?\d+/g) || [])
      .map(function (x) { return (x[0] === "" ? -1 : 1) * Number(x.replace("", "").replace("·", ".")); }).join(",");
  }
  // Every reading of a title's numbers. Two titles count as having different numbers only when
  // no reading agrees, so an ambiguous slash, spacing, dash or notation raises no warning.
  function titleNumberKeys(t) {
    var can = [], keys = [titleNumbers(t, "", "", can)], m;
    if (!keys[0]) return [];
    if (/[\/⁄／¼-¾⅐-⅞]/.test(t)) keys.push(titleNumbers(t, "sep"), titleNumbers(t, "mixed"));
    for (m = 1; m < (1 << can.length); m++) keys.push(titleNumbers(t, "", can.filter(function (f, n) { return m >> n & 1; }).join("")));
    return keys.filter(function (k, n) { return keys.indexOf(k) === n; });
  }
  function numbersDiffer(a, b) {
    return a.length > 0 && b.length > 0 && !a.some(function (k) { return b.indexOf(k) >= 0; });
  }

  // Facts that speak against a pair being one paper. Shown to the reviewer; they never decide anything.
  // Numbers written as words or Roman numerals are read as their value: "Part Two" and "part 2" agree, "thirteenth" and "sixteenth" do not.
  // A single letter is a numeral only after a word such as "part": "Drug X" and "vitamin K" hold no number.
  var WORDS = Object.create(null);
  ['i one first', 'ii two second', 'iii three third', 'iv four fourth', 'v five fifth', 'vi six sixth', 'vii seven seventh', 'viii eight eighth', 'ix nine ninth', 'x ten tenth',
    'xi eleven eleventh', 'xii twelve twelfth', 'xiii thirteen thirteenth', 'xiv fourteen fourteenth', 'xv fifteen fifteenth', 'xvi sixteen sixteenth', 'xvii seventeen seventeenth',
    'xviii eighteen eighteenth', 'xix nineteen nineteenth', 'xx twenty twentieth']
    .forEach(function (w, n) { w.split(' ').forEach(function (x) { WORDS[x] = String(n + 1); }); });
  function numberKeys(r) {
    return titleNumberKeys(String(r.title || '').replace(/\b(?:[a-z]{2,}|(?<=\b(?:part|chapter|volume|paper|section|report)\s)[ivx])\b/gi, function (w) { return WORDS[w.toLowerCase()] || w; }));
  }
  var NOTICE = /\b(?:erratum|errata|corrigendum|correction|retraction|retracted|reply|response to|comment(?:ary)? on)\b/i;
  function differences(a, b) {
    var out = [], na = numberKeys(a), nb = numberKeys(b);
    if (NOTICE.test(a.title || '') !== NOTICE.test(b.title || '')) out.push('only one is a correction, retraction, reply or comment');
    if (doi(a) && doi(b) && doi(a) !== doi(b)) out.push('the DOIs differ');
    if (pmid(a) && pmid(b) && pmid(a) !== pmid(b)) out.push('the PubMed IDs differ');
    if (numbersDiffer(na, nb)) out.push('the numbers in the titles differ');
    else if (!na.length !== !nb.length) out.push('only one title has a number');
    if (a.year && b.year && String(a.year) !== String(b.year)) out.push('the years differ');
    return out;
  }

  // The same facts across a whole set of linked copies: a pair with nothing against it can still join two
  // records with different DOIs through a third that has none. Returns a function from record ID to warnings.
  function setDifferences(records, pairs, decisions) {
    var uf = confirmedGroups(decisions), sets = new Map();
    pairs.forEach(function (p) { uf.join(p.a, p.b); });
    records.forEach(function (r) {
      if (r.dupManual) return;
      var g = uf.find(r.id), s = sets.get(g);
      if (!s) sets.set(g, s = { DOIs: new Set(), 'PubMed IDs': new Set(), years: new Set() });
      if (doi(r)) s.DOIs.add(doi(r)); if (pmid(r)) s['PubMed IDs'].add(pmid(r)); if (r.year) s.years.add(String(r.year));
    });
    return function (id) {
      var s = sets.get(uf.find(id)) || {};
      return Object.keys(s).filter(function (k) { return s[k].size > 1; }).map(function (k) { return 'other possible copies of this paper have different ' + k; });
    };
  }

  function confirmedGroups(decisions) {
    var uf = unionFind();
    (decisions || []).forEach(function (d) { if (d.verdict === 'duplicate') uf.join(d.a, d.b); });
    return uf;
  }

  // Sets dup / dupOf from the stored decisions. Records marked by hand (dupManual) keep their mark.
  function apply(records, decisions) {
    var uf = confirmedGroups(decisions), dropped = new Set(), groups = new Map();
    (decisions || []).forEach(function (d) { if (d.verdict === 'duplicate') dropped.add(d.setAside); });
    records.forEach(function (r) {
      if (r.dupManual) { r.dup = true; if (!r.dupOf) r.dupOf = '(manual)'; return; }
      r.dup = false; r.dupOf = null;
      var g = uf.find(r.id); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r);
    });
    groups.forEach(function (g) {
      if (g.length < 2) return;
      // In a chain of copies more than one can be left over: keep the one that was already screened.
      var left = g.filter(function (r) { return !dropped.has(r.id); }), keep = left.find(screened) || left[0] || g[0];
      g.forEach(function (r) { if (r !== keep) { r.dup = true; r.dupOf = keep.id; } });
    });
  }

  // Pairs that still need the reviewer. A pair whose two records are already linked, by a decision or by
  // an earlier pair in this list, is left out: three copies of one paper make two questions, not three.
  // If the reviewer says "different papers" to one of them, the left-out pair comes back.
  function pending(records, pairs, decisions) {
    var decided = new Set((decisions || []).map(function (d) { return key(d.a, d.b); }));
    var byId = new Map(records.map(function (r) { return [r.id, r]; })), uf = confirmedGroups(decisions);
    return (pairs || []).slice().sort(function (p, q) { return (q.exact - p.exact) || (q.score - p.score); }).filter(function (p) {
      var a = byId.get(p.a), b = byId.get(p.b);
      if (!a || !b || a.dupManual || b.dupManual || decided.has(key(p.a, p.b))) return false;
      return uf.join(p.a, p.b);
    });
  }

  // choices: [{pair, setAside}]. Returns the decisions to add and the pairs that contradict an earlier
  // "different papers" decision; those stay on the list for the reviewer.
  function confirm(decisions, choices, by, at) {
    var uf = confirmedGroups(decisions), apart = (decisions || []).filter(function (d) { return d.verdict === 'different'; });
    var added = [], refused = [];
    choices.forEach(function (c) {
      var x = uf.find(c.pair.a), y = uf.find(c.pair.b);
      var clash = apart.find(function (d) { var i = uf.find(d.a), j = uf.find(d.b); return i === j || (i === x && j === y) || (i === y && j === x); });
      if (clash) { refused.push({ pair: c.pair, clash: clash }); return; }
      uf.join(x, y);
      added.push(entry(c.pair, 'duplicate', c.setAside, by, at));
    });
    return { added: added, refused: refused };
  }
  function entry(pair, verdict, setAside, by, at) {
    return { a: pair.a, b: pair.b, verdict: verdict, setAside: setAside || null, exact: !!pair.exact, reason: pair.reason, score: pair.score || 0, by: by, at: at };
  }
  function reject(pairs, by, at) { return pairs.map(function (p) { return entry(p, 'different', null, by, at); }); }

  // A saved project is refused if its duplicate decisions cannot be read, like its other parts.
  function validate(list, records) {
    if (!Array.isArray(list)) throw Error('Invalid duplicate decisions.');
    var ids = new Set(records.map(function (r) { return r.id; })), seen = new Set();
    return list.map(function (d) {
      if (!d || !ids.has(d.a) || !ids.has(d.b) || d.a === d.b || ['duplicate', 'different'].indexOf(d.verdict) < 0 ||
          (d.verdict === 'duplicate' && d.setAside !== d.a && d.setAside !== d.b) ||
          seen.has(key(d.a, d.b)) || !Number.isFinite(Date.parse(d.at))) throw Error('Invalid duplicate decisions.');
      seen.add(key(d.a, d.b));
      return { a: d.a, b: d.b, verdict: d.verdict, setAside: d.verdict === 'duplicate' ? d.setAside : null, exact: !!d.exact,
        reason: String(d.reason || ''), score: Number(d.score) || 0, by: String(d.by || ''), at: d.at };
    });
  }

  // One line per decision or open question about each record, for the CSV export.
  function notes(records, pairs, decisions) {
    var out = new Map();
    function add(id, text) { if (!out.has(id)) out.set(id, []); out.get(id).push(text); }
    (decisions || []).forEach(function (d) {
      [[d.a, d.b], [d.b, d.a]].forEach(function (p) {
        add(p[0], (d.verdict === 'different' ? 'different paper from ' + p[1] :
          d.setAside === p[0] ? 'set aside as a copy of ' + p[1] : p[1] + ' set aside as a copy of this record') +
          ' (' + d.reason + '; ' + d.by + ', ' + d.at + ')');
      });
    });
    pending(records, pairs, decisions).forEach(function (p) {
      add(p.a, 'not reviewed: possible copy ' + p.b + ' (' + p.reason + ')');
      add(p.b, 'not reviewed: possible copy of ' + p.a + ' (' + p.reason + ')');
    });
    return out;
  }
  return { key: key, doi: doi, pmid: pmid, screened: screened, differences: differences, setDifferences: setDifferences, apply: apply, pending: pending, confirm: confirm,
    reject: reject, validate: validate, notes: notes };
});
