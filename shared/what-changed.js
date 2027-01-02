/* shared/what-changed.js - why did the pooled result move between two versions of a dataset?
 *
 * Studies are matched by name. Each study added, removed or corrected is one change. The move in the pooled estimate
 * (and in each confidence limit and tau-squared) is shared out between the changes by their Shapley value: the average
 * effect of making that change over every order in which the changes could have been made. The shares add up exactly to
 * the total move, which leave-one-out or one-at-a-time differences do not, because every study alters the weights of
 * the others.
 *
 * Up to EXACT_MAX changes every subset is fitted (2^n fits). Above that, orders are sampled in reversed pairs with a
 * fixed seed; the shares still add up exactly and the largest simulation error is reported.
 *
 * If the conclusion changed (side of no effect on which the interval lies), the smallest set of changes that is enough
 * on its own to turn the old conclusion into the new one is found (exact mode only).
 *
 * Needs shared/analyse-my-data.js (window.AlmAnalyse / require). No DOM.
 */
(function (global) {
  "use strict";
  var EXACT_MAX = 11, PAIRS = 200, KEYS = ["mu", "lo", "hi", "tau2"];
  function engine() { return global.AlmAnalyse || (typeof require !== "undefined" ? require("./analyse-my-data.js") : null); }
  function key(s) { return String(s).normalize("NFKC").toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ").trim(); }
  function side(r) { return r.lo > 0 ? 1 : r.hi < 0 ? -1 : 0; }

  function read(text, measure, name) {
    var A = engine(), t = A.parseTable(text);
    if (!t.rows.length) throw new RangeError("The " + name + " data are empty or have no header row.");
    var d = A.detect(t); if (!d.type) throw new RangeError("The " + name + " data were not recognised. " + d.reasons[0]);
    if (["dta", "network", "dose-response"].indexOf(d.type) >= 0) throw new RangeError("The " + name + " data are not a kind this page pools.");
    var fx = A.toEffects(t, d, { measure: measure }), m = d.mapping, seen = Object.create(null);
    var list = fx.studies.map(function (s) {
      var row = t.rows[s.row - 1], nm = m.label === undefined ? "" : key(row[m.label]); seen[nm] = (seen[nm] || 0) + 1;
      return { s: s, row: row, name: nm, year: m.year === undefined ? "" : key(row[m.year]) };
    });
    return { table: t, det: d, fx: fx, list: list, by: Object.create(null), order: [], repeats: Object.keys(seen).filter(function (k) { return seen[k] > 1; }), named: m.label !== undefined };
  }
  // Give the entries of one study the same key in both versions. A name used once in each version is the match. Rows
  // sharing a name (or without one) are paired by equal numbers, then by year, and only without years by their order:
  // two "Smith" rows told apart by a year column are two studies, not one corrected.
  function match(o, n) {
    var names = Object.create(null), id = 0;
    [["o", o], ["n", n]].forEach(function (v) { v[1].list.forEach(function (e) { (names[e.name] = names[e.name] || { o: [], n: [] })[v[0]].push(e); }); });
    Object.keys(names).forEach(function (nm) {
      var g = names[nm], single = nm !== "" && g.o.length <= 1 && g.n.length <= 1;
      function pair(test) { g.o.forEach(function (a) { if (a.key) return; var b = g.n.filter(function (x) { return !x.key && test(a, x); })[0]; if (b) a.key = b.key = "k" + (++id); }); }
      var same = function (a, b) { return a.s.yi === b.s.yi && a.s.vi === b.s.vi; };
      if (!single) { pair(function (a, b) { return same(a, b) && a.year === b.year; }); pair(same); pair(function (a, b) { return a.year && a.year === b.year; }); }
      pair(function (a, b) { return single || !a.year || !b.year; });
      g.o.concat(g.n).forEach(function (e) { if (!e.key) e.key = "k" + (++id); });
    });
    [o, n].forEach(function (v) { v.list.forEach(function (e) { v.by[e.key] = e; v.order.push(e.key); }); });
  }
  // the numbers of one study that differ, as typed: "events1 4 -> 14"
  function cellChanges(o, n, ro, rn) {
    var out = [], mo = o.det.mapping, mn = n.det.mapping;
    Object.keys(mn).forEach(function (role) {
      if (role === "label" || role === "year" || mo[role] === undefined) return;
      var a = ro[mo[role]], b = rn[mn[role]]; if (a !== b && Number(a) !== Number(b)) out.push({ column: n.table.headers[mn[role]], from: a, to: b });
    });
    return out;
  }

  function plan(oldText, newText, opts) {
    opts = opts || {}; var A = engine(), o = read(oldText, opts.measure, "earlier"), n = read(newText, opts.measure, "current");
    if (o.det.type !== n.det.type && !(/^effect/.test(o.det.type) && /^effect/.test(n.det.type))) throw new RangeError("The two versions hold different kinds of data (" + o.det.type + " and " + n.det.type + "), so they cannot be compared.");
    if (o.fx.scale !== n.fx.scale || o.fx.measure !== n.fx.measure) throw new RangeError("The two versions use different effect measures (" + o.fx.measure + " and " + n.fx.measure + "), so they cannot be compared.");
    if (!o.named || !n.named) throw new RangeError("Both versions need a column of study names, so the studies can be matched.");
    match(o, n);
    var changes = [], same = 0;
    o.order.forEach(function (k) {
      var a = o.by[k], b = n.by[k];
      if (!b) changes.push({ kind: "removed", study: a.s.label, key: k, from: a.s, to: null, cells: [] });
      else if (a.s.yi !== b.s.yi || a.s.vi !== b.s.vi) changes.push({ kind: "corrected", study: b.s.label, key: k, from: a.s, to: b.s, cells: cellChanges(o, n, a.row, b.row) });
      else same++;
    });
    n.order.forEach(function (k) { if (!o.by[k]) changes.push({ kind: "added", study: n.by[k].s.label, key: k, from: null, to: n.by[k].s, cells: [] }); });
    var idx = {}; changes.forEach(function (c, i) { idx[c.key] = i; });
    // Studies in the order of the new version, then removed ones; which are in depends on the changes already made.
    var slots = n.order.map(function (k) { return idx[k] === undefined ? { fixed: n.by[k].s } : { c: idx[k] }; });
    o.order.forEach(function (k) { if (!n.by[k]) slots.push({ c: idx[k] }); });
    var nch = changes.length, removed = changes.filter(function (c) { return c.kind === "removed"; }).length;
    var least = o.order.length - removed;
    if (nch && least < 2) throw new RangeError("Fewer than two studies are in both versions, so the move cannot be shared out between the changes.");
    var fits = 0, memo = Object.create(null);
    function value(on) { // on: array of booleans, change i made or not
      var id = ""; for (var i = 0; i < nch; i++) id += on[i] ? "1" : "0";
      if (memo[id]) return memo[id];
      var st = []; slots.forEach(function (q) { var s = q.fixed || (on[q.c] ? changes[q.c].to : changes[q.c].from); if (s) st.push(s); });
      fits++; var an = A.analyse({ type: n.fx.type, measure: n.fx.measure, scale: n.fx.scale, studies: st, dropped: [] }, opts.analyse || {});
      return (memo[id] = { mu: an.mu, lo: an.lo, hi: an.hi, tau2: an.tau2, I2: an.I2, k: an.k, shown: an.shown });
    }
    return { old: o, now: n, changes: changes, same: same, value: value, fits: function () { return fits; } };
  }
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function compare(oldText, newText, opts) {
    opts = opts || {}; var p = plan(oldText, newText, opts), ch = p.changes, n = ch.length, none = ch.map(function () { return false; }), all = ch.map(function () { return true; });
    var a = p.value(none), b = p.value(all), exact = n <= (opts.exactMax === undefined ? EXACT_MAX : opts.exactMax), mcse = 0, minimal = null;
    var hasNull = p.now.fx.scale !== "logit", flipped = hasNull && side(a) !== side(b);
    ch.forEach(function (c) { c.share = {}; KEYS.forEach(function (k) { c.share[k] = 0; }); });
    if (exact) {
      var N = 1 << n, val = Array(N), w = [], f = [1], i, m, s; for (i = 1; i <= n; i++) f[i] = f[i - 1] * i;
      for (s = 0; s < n; s++) w[s] = f[s] * f[n - s - 1] / f[n];
      var bits = function (x) { var q = 0; while (x) { q += x & 1; x >>= 1; } return q; };
      for (m = 0; m < N; m++) val[m] = p.value(ch.map(function (_, j) { return !!(m & (1 << j)); }));
      for (i = 0; i < n; i++) for (m = 0; m < N; m++) if (!(m & (1 << i))) { var g = w[bits(m)], v0 = val[m], v1 = val[m | (1 << i)]; KEYS.forEach(function (k) { ch[i].share[k] += g * (v1[k] - v0[k]); }); }
      if (flipped) {
        var best = null; for (m = 1; m < N; m++) if (side(val[m]) === side(b)) { var z = bits(m), gap = Math.abs(val[m].mu - b.mu); if (!best || z < best.z || (z === best.z && gap < best.gap)) best = { m: m, z: z, gap: gap }; }
        minimal = { changes: ch.map(function (_, j) { return j; }).filter(function (j) { return best.m & (1 << j); }), shown: val[best.m].shown, ways: 0 };
        for (m = 1; m < N; m++) if (bits(m) === best.z && side(val[m]) === side(b)) minimal.ways++;
      }
    } else {
      var r = rng(20261225), pairs = opts.pairs || Math.max(20, Math.min(PAIRS, Math.floor(3000 / n))), sum2 = ch.map(function () { return 0; });
      for (var t = 0; t < pairs; t++) {
        var ord = ch.map(function (_, j) { return j; }); for (var u = n - 1; u > 0; u--) { var q = Math.floor(r() * (u + 1)), h = ord[u]; ord[u] = ord[q]; ord[q] = h; }
        var pairMu = ch.map(function () { return 0; });
        [ord, ord.slice().reverse()].forEach(function (seq) {
          var on = none.slice(), prev = a; seq.forEach(function (j) { on[j] = true; var v = p.value(on); KEYS.forEach(function (k) { ch[j].share[k] += (v[k] - prev[k]) / (2 * pairs); }); pairMu[j] += (v.mu - prev.mu) / 2; prev = v; });
        });
        pairMu.forEach(function (x, j) { sum2[j] += x * x; });
      }
      ch.forEach(function (c, j) { var se = Math.sqrt(Math.max(0, sum2[j] / pairs - c.share.mu * c.share.mu) / (pairs - 1)); if (se > mcse) mcse = se; });
    }
    ch.forEach(function (c, j) { var on = none.slice(); on[j] = true; var v = p.value(on); c.alone = { mu: v.mu - a.mu, side: side(v), shown: v.shown }; });
    return { type: p.now.det.type, measure: p.now.fx.measure, scale: p.now.fx.scale, before: a, after: b, sideBefore: side(a), sideAfter: side(b), hasNull: hasNull, flipped: flipped,
      countBefore: ACount(p.old.fx), countAfter: ACount(p.now.fx), changes: ch, unchanged: p.same, exact: exact, mcse: mcse, minimal: minimal, fits: p.fits(), repeats: p.old.repeats.concat(p.now.repeats), droppedBefore: p.old.fx.dropped.map(function (d) { return d.label; }), droppedNow: p.now.fx.dropped.map(function (d) { return d.label; }) };
  }

  function ACount(fx) { return engine().independenceText(fx.studies) ? engine().countText(fx.studies) : undefined; }
  function f(x) { if (!isFinite(x)) return "NA"; var a = Math.abs(x); return x.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3); }
  function side2(s) { return s === 0 ? "includes no effect" : s > 0 ? "lies wholly above no effect" : "lies wholly below no effect"; }
  function label(c) { return c.study + " " + c.kind + (c.cells.length ? " (" + c.cells.map(function (x) { return x.column + " " + x.from + " \u2192 " + x.to; }).join("; ") + ")" : ""); }
  // sorted by size of the share in the estimate
  function ranked(r) { return r.changes.slice().sort(function (x, y) { return Math.abs(y.share.mu) - Math.abs(x.share.mu); }); }
  // a share on the analysis scale as readers see it: a factor for ratios, a difference otherwise
  function showShare(r, v) { return r.scale === "log" ? "\u00d7 " + Math.exp(v).toFixed(3) : (v >= 0 ? "+" : "\u2212") + Math.abs(v).toFixed(3); }
  function summary(r) {
    var S = [], c = r.changes, cnt = function (k) { return c.filter(function (x) { return x.kind === k; }).length; };
    if (!c.length) { S.push("Every study gives the same numbers in both versions, so the pooled result is the same."); return S; }
    S.push(r.unchanged + (r.countBefore || r.countAfter ? " effect rows are unchanged;" : " studies are unchanged;") + " " + cnt("added") + " added, " + cnt("removed") + " removed, " + cnt("corrected") + " corrected.");
    S.push("The pooled result moved from " + f(r.before.shown.est) + " (95% CI " + f(r.before.shown.lo) + " to " + f(r.before.shown.hi) + ", " + (r.countBefore || r.before.k + " studies") + ") to " + f(r.after.shown.est) + " (" + f(r.after.shown.lo) + " to " + f(r.after.shown.hi) + ", " + (r.countAfter || r.after.k + " studies") + ").");
    var top = ranked(r)[0], total = r.after.mu - r.before.mu;
    if (c.length > 1) S.push("The largest single share comes from " + label(top) + ": " + showShare(r, top.share.mu) + (Math.abs(total) > 0 ? " of the total " + showShare(r, total) : "") + (r.scale === "log" ? " (shares multiply to the total)." : r.scale === "identity" ? " (shares add to the total)." : " (shares add to the total on the analysis scale)."));
    if (r.hasNull) {
      if (!r.flipped) S.push("The conclusion is the same: the confidence interval " + side2(r.sideAfter) + " in both versions.");
      else {
        S.push("The conclusion changed: the confidence interval " + (r.sideBefore === 0 ? "included no effect" : r.sideBefore > 0 ? "lay wholly above no effect" : "lay wholly below no effect") + " and now " + side2(r.sideAfter) + ".");
        if (r.minimal) { var mm = r.minimal; S.push((mm.changes.length === 1 ? "One change is enough on its own to do that: " : mm.changes.length + " changes together are enough to do that, and no smaller set is: ") + mm.changes.map(function (j) { return label(c[j]); }).join("; ") + "." + (mm.ways > 1 ? " (" + mm.ways + " sets of that size would do it; this one ends closest to the current estimate.)" : "")); }
      }
    }
    if (!r.exact) S.push("With " + c.length + " changes the shares are averaged over a random sample of orders (fixed seed); the largest simulation error is " + r.mcse.toPrecision(2) + " on the analysis scale.");
    if (r.repeats.length) S.push("A study name appears more than once (" + r.repeats.filter(function (x, i, all) { return all.indexOf(x) === i; }).map(function (x) { return x || "no name"; }).join(", ") + "); those rows were matched by equal numbers, then by year, then in the order they appear.");
    if (r.droppedBefore.length || r.droppedNow.length) S.push("Rows that could not be used were left out: " + (r.droppedBefore.length ? "earlier version " + r.droppedBefore.join(", ") : "") + (r.droppedBefore.length && r.droppedNow.length ? "; " : "") + (r.droppedNow.length ? "current version " + r.droppedNow.join(", ") : "") + ".");
    S.push("A renamed study counts as one removed and one added. The shares describe how the arithmetic moved, not which version is right.");
    return S;
  }
  var api = { compare: compare, summary: summary, ranked: ranked, label: label, showShare: showShare, EXACT_MAX: EXACT_MAX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmWhatChanged = api;
})(typeof window !== "undefined" ? window : globalThis);
