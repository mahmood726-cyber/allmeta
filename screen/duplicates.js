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

  // Facts that speak against a pair being one paper. Shown to the reviewer; they never decide anything.
  var NUMBER = /\d+|\b(?:[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|(?:thir|four|fif|six|seven|eigh|nine)teenth|twentieth)\b/gi;
  var NOTICE = /\b(?:erratum|errata|corrigendum|correction|retraction|retracted|reply|response to|comment(?:ary)? on)\b/i;
  function differences(a, b) {
    var out = [], numbers = function (r) { return (String(r.title || '').match(NUMBER) || []).join(' ').toLowerCase(); };
    if (NOTICE.test(a.title || '') !== NOTICE.test(b.title || '')) out.push('only one is a correction, retraction, reply or comment');
    if (doi(a) && doi(b) && doi(a) !== doi(b)) out.push('the DOIs differ');
    if (pmid(a) && pmid(b) && pmid(a) !== pmid(b)) out.push('the PubMed IDs differ');
    if (numbers(a) !== numbers(b)) out.push('the numbers in the titles differ');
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
