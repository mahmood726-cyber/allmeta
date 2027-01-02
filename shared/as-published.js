/* shared/as-published.js - "match the paper's method": pool the same studies with the between-study variance estimator and the
 * interval a paper used, and show every other combination beside it. Read-only: the page's own result is never replaced.
 * Pooling is shared/ma-core.js (checked against metafor); R call lines are metafor::rma.
 *   compare(studies, o)  o: { estimator, ci, back, scale, level } -> { chosen, grid, spread, rCall }
 * estimators: REML DL PM ML HE HS SJ.  ci: 'z' (usual Wald), 'hk' (Hartung-Knapp, t on k-1 df), 'hkf' (Hartung-Knapp, variance factor >= 1).
 */
(function (global) {
  'use strict';
  function core() { return global.AlmMaCore || global.MaCore || (typeof require === 'function' ? require('./ma-core.js') : null); }
  var EST = [['REML', 'Restricted maximum likelihood (REML)'], ['DL', 'DerSimonian-Laird'], ['PM', 'Paule-Mandel'], ['ML', 'Maximum likelihood'], ['HE', 'Hedges'], ['HS', 'Hunter-Schmidt'], ['SJ', 'Sidik-Jonkman']];
  var CI = [['z', 'Usual z interval'], ['hk', 'Hartung-Knapp'], ['hkf', 'Hartung-Knapp, variance factor at least 1']];
  // Settings a paper may have used, to set both menus at once. Labelled as possibilities, never as a claim about any paper.
  var PRESETS = [['', 'Choose what the paper may have used'], ['DL|z', 'DerSimonian-Laird with the usual interval (RevMan inverse variance, many older reviews)'], ['REML|z', 'REML with the usual interval (metafor default)'], ['REML|hkf', 'REML with Hartung-Knapp, variance factor at least 1 (this page\'s default)'], ['REML|hk', 'REML with Hartung-Knapp, as metafor reports it'], ['DL|hk', 'DerSimonian-Laird with Hartung-Knapp'], ['PM|z', 'Paule-Mandel with the usual interval']];
  // With few studies Hartung-Knapp uses a t distribution on k-1 degrees of freedom, which is why such intervals look very wide. The q below 1 case is handled by the dashboard caution.
  function fewNote(r) {
    if (!r || !r.chosen || r.chosen.error || r.ci === 'z' || r.k >= 5) return null;
    // Very similar results can make Hartung-Knapp narrower than z, so the note compares the two instead of assuming it.
    var z = r.grid.filter(function (g) { return g.estimator === r.estimator && g.ci === 'z' && !g.error; })[0], c = r.chosen;
    if (!z || c.ciHi - c.ciLo <= z.ciHi - z.ciLo) return null;
    return { k: r.k, text: 'With ' + r.k + ' studies Hartung-Knapp uses a t distribution on ' + (r.k - 1) + ' degree' + (r.k === 2 ? '' : 's') + ' of freedom, so its interval is wider than the usual z interval from the same variance estimator. A paper that reports it is not at fault; the extra width mostly reflects how few studies there are.' };
  }
  var Z975 = 1.959963984540054;
  var TEST = { z: 'z', hk: 'knha', hkf: 'adhoc' };
  function fit(C, yi, vi, est, ci, back) {
    var p = C.pool(yi, vi, { method: est, knha: ci !== 'z', knhaFloor: ci === 'hkf' }), k = yi.length;
    var pi = k >= 3 ? C.predictionInterval({ mu: p.mu, se: p.se, tau2: p.tau2, k: k }) : null;
    // With test = "z", predict() in metafor uses the normal quantile; with Hartung-Knapp it uses t on k-1 df, as predictionInterval() does.
    if (pi && ci === 'z') pi = { lo: p.mu - Z975 * pi.sePred, hi: p.mu + Z975 * pi.sePred };
    return { est: back(p.mu), lo: back(p.ciLo), hi: back(p.ciHi), tau2: p.tau2, I2: p.I2, pi: pi ? { lo: back(pi.lo), hi: back(pi.hi) } : null, mu: p.mu, ciLo: p.ciLo, ciHi: p.ciHi };
  }
  function rCall(est, ci) { return 'rma(yi, vi, method = "' + est + '", test = "' + TEST[ci] + '")'; }
  function compare(studies, o) {
    o = o || {}; var C = core(), k = studies.length, back = o.back || function (x) { return x; };
    if (!C || k < 2) return null;
    var yi = studies.map(function (s) { return s.yi; }), vi = studies.map(function (s) { return s.vi; });
    var est = o.estimator || 'REML', ci = o.ci || 'hk', grid = [];
    EST.forEach(function (e) { CI.forEach(function (c) { var r; try { r = fit(C, yi, vi, e[0], c[0], back); } catch (x) { r = { error: x.message }; } r.estimator = e[0]; r.ci = c[0]; grid.push(r); }); });
    var chosen = grid.filter(function (g) { return g.estimator === est && g.ci === ci; })[0] || null;
    var ok = grid.filter(function (g) { return !g.error; }), spread = null;
    if (ok.length) {
      var lo = function (f) { return Math.min.apply(null, ok.map(f)); }, hi = function (f) { return Math.max.apply(null, ok.map(f)); };
      var nullV = o.scale === 'logit' || o.scale === 'proportion' ? null : 0, excl = nullV === null ? null : ok.filter(function (g) { return g.ciLo > nullV || g.ciHi < nullV; }).length;
      spread = { n: ok.length, estMin: lo(function (g) { return g.est; }), estMax: hi(function (g) { return g.est; }), loMin: lo(function (g) { return g.lo; }), hiMax: hi(function (g) { return g.hi; }), excludesNull: excl,
        tau2Min: lo(function (g) { return g.tau2; }), tau2Max: hi(function (g) { return g.tau2; }) };
    }
    return { k: k, estimator: est, ci: ci, chosen: chosen, grid: grid, spread: spread, rCall: rCall(est, ci), estimators: EST, cis: CI };
  }
  var api = { compare: compare, PRESETS: PRESETS, fewNote: fewNote, ESTIMATORS: EST, INTERVALS: CI, rCall: rCall };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmAsPublished = api;
})(typeof window !== 'undefined' ? window : globalThis);
