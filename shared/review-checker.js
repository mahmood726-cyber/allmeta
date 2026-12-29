/* shared/review-checker.js - "published-review checker": does a published review's reported pooled result follow from its own study table?
 * The study table is pooled with every between-study variance estimator and interval in shared/as-published.js plus the fixed-effect model,
 * and the reported estimate and interval are compared with each. Pooling is shared/ma-core.js (checked against metafor).
 *   check(studies, reported, o)
 *     studies  [{yi, vi}] on the analysis scale (log for ratios), as shared/analyse-my-data.js toEffects gives them
 *     reported { est, lo, hi, k, I2, estimator, ci }  est/lo/hi are numbers or strings on the DISPLAYED scale (a string keeps its printed decimals);
 *              estimator/ci (optional) are what the paper says it used (REML DL PM ML HE HS SJ FE; z hk hkf)
 *     o        { back, scale, units }  back = analysis scale -> displayed scale; units = how many last-printed-digit units count as agreeing (default 1)
 *   -> { verdict, label, reasons[], matches[], nearest, grid, kTable, ... }
 * verdict: 'matches' | 'matches-their-method' | 'does-not-match' | 'cannot-check'.  The wording never says a review is wrong:
 * it says what reproduces from the printed table and what does not, and a table typed from a paper can itself hold a copying slip.
 */
(function (global) {
  'use strict';
  function core() { return global.AlmMaCore || global.MaCore || (typeof require === 'function' ? require('./ma-core.js') : null); }
  function asp() { return global.AlmAsPublished || (typeof require === 'function' ? require('./as-published.js') : null); }
  var LABEL = { 'matches': 'Matches', 'matches-their-method': 'Matches with their method', 'does-not-match': 'Does not match their own table', 'cannot-check': 'Cannot be checked' };
  var DEFAULT = { estimator: 'REML', ci: 'z' };
  function num(v) { if (typeof v === 'number') return v; if (v === null || v === undefined) return NaN; var s = String(v).replace(',', '.').trim(); return s === '' ? NaN : Number(s); }
  function decimals(v) { if (typeof v !== 'string') return null; var m = /^\s*[-+]?\d*[.,](\d+)\s*$/.exec(v); return m ? m[1].length : (/^\s*[-+]?\d+\s*$/.test(v) ? 0 : null); }
  function unit(v, fallback) { var d = decimals(v); return Math.pow(10, -(d === null ? fallback : d)); }
  function name(g) { var a = asp(), e = a.ESTIMATORS.filter(function (x) { return x[0] === g.estimator; })[0], c = a.INTERVALS.filter(function (x) { return x[0] === g.ci; })[0];
    return g.estimator === 'FE' ? 'fixed effect (inverse variance)' : (e ? e[1] : g.estimator) + ', ' + (c ? c[1].replace(/^Usual/, 'usual') : g.ci); }
  function call(g) { return g.estimator === 'FE' ? 'rma(yi, vi, method = "FE")' : asp().rCall(g.estimator, g.ci); }
  function check(studies, reported, o) {
    o = o || {}; reported = reported || {};
    var C = core(), A = asp(), back = o.back || function (x) { return x; }, k = (studies || []).length, tolU = o.units === undefined ? 1 : o.units;
    var est = num(reported.est), lo = num(reported.lo), hi = num(reported.hi), haveCI = isFinite(lo) && isFinite(hi), reasons = [];
    if (!C || !A || k < 2 || !isFinite(est)) return { verdict: 'cannot-check', label: LABEL['cannot-check'], reasons: [k < 2 ? 'The study table needs at least two studies.' : 'The reported pooled estimate is missing or not a number.'], matches: [], grid: [], k: k };
    var yi = studies.map(function (s) { return s.yi; }), vi = studies.map(function (s) { return s.vi; });
    var r = A.compare(studies, { estimator: 'REML', ci: 'z', back: back, scale: o.scale }), grid = r.grid.filter(function (g) { return !g.error; });
    try { var f = C.pool(yi, vi, { method: 'FE' }); grid.push({ estimator: 'FE', ci: 'z', est: back(f.mu), lo: back(f.ciLo), hi: back(f.ciHi), tau2: 0, I2: f.I2, mu: f.mu, ciLo: f.ciLo, ciHi: f.ciHi, pi: null }); } catch (e) { /* fixed effect not available */ }
    var uE = unit(reported.est, 2) * tolU, uL = unit(reported.lo, 2) * tolU, uH = unit(reported.hi, 2) * tolU, eps = 1e-9;
    grid.forEach(function (g) {
      g.dEst = Math.abs(g.est - est); g.dLo = haveCI ? Math.abs(g.lo - lo) : 0; g.dHi = haveCI ? Math.abs(g.hi - hi) : 0;
      g.okEst = g.dEst <= uE + eps; g.okCI = haveCI ? (g.dLo <= uL + eps && g.dHi <= uH + eps) : null; g.ok = g.okEst && (g.okCI === null || g.okCI);
      // distance in units of the reported interval's half-width (or of the estimate's scale when no interval is given), for the nearest combination
      var w = haveCI ? Math.max(Math.abs(hi - lo) / 2, 1e-12) : Math.max(Math.abs(est), 1e-12); g.dist = Math.max(g.dEst, g.dLo, g.dHi) / w;
    });
    var matches = grid.filter(function (g) { return g.ok; }), isDef = function (g) { return g.estimator === DEFAULT.estimator && g.ci === DEFAULT.ci; };
    var stated = reported.estimator ? grid.filter(function (g) { return g.estimator === reported.estimator && (!reported.ci || g.ci === reported.ci); }) : [];
    var kOK = true, kTable = k, kRep = num(reported.k);
    if (isFinite(kRep) && kRep !== k) { kOK = false; reasons.push('The paper reports ' + kRep + ' studies but the table you entered has ' + k + '. Pooling cannot be compared until the two lists agree (a study may be missing, extra or counted twice).'); }
    var verdict;
    if (!kOK) verdict = 'does-not-match';
    else if (matches.some(isDef)) { verdict = 'matches'; reasons.push('The reported ' + (haveCI ? 'estimate and interval follow' : 'estimate follows') + ' from this table with ' + name(grid.filter(isDef)[0]) + ' (' + call(grid.filter(isDef)[0]) + ').'); }
    else if (matches.length) {
      verdict = 'matches-their-method';
      var sm = stated.filter(function (g) { return g.ok; });
      reasons.push('Not with the default (' + name({ estimator: 'REML', ci: 'z' }) + '), but it does with: ' + matches.map(function (g) { return name(g); }).join('; ') + '.');
      if (reported.estimator) reasons.push(sm.length ? 'This is the method the paper states.' : 'The paper states ' + reported.estimator + (reported.ci ? ' with ' + reported.ci : '') + ', which does not reproduce it; the match above is a different method.');
      else reasons.push('The paper does not say (here) which method it used, so this is the method that reproduces its numbers, not necessarily the one it named.');
      if (matches.length > 3) reasons.push('Because ' + matches.length + ' of ' + grid.length + ' combinations agree at the printed precision, these numbers cannot tell the methods apart.');
    } else {
      verdict = 'does-not-match';
      var near = grid.slice().sort(function (a, b) { return a.dist - b.dist; })[0], estOnly = grid.filter(function (g) { return g.okEst; });
      var mn = Math.min.apply(null, grid.map(function (g) { return g.est; })), mx = Math.max.apply(null, grid.map(function (g) { return g.est; }));
      if (estOnly.length && haveCI) reasons.push('The estimate follows from this table (' + estOnly.map(function (g) { return name(g); }).join('; ') + ') but the reported interval does not follow from any combination of method and interval tried.');
      else if (est < mn - uE - eps || est > mx + uE + eps) reasons.push('The reported estimate ' + est + ' lies outside every combination tried (' + mn.toFixed(4) + ' to ' + mx.toFixed(4) + '). Check that the table holds the studies, outcome and effect measure that were pooled.');
      else reasons.push('No combination of method and interval reproduces the reported numbers.');
      reasons.push('Closest: ' + name(near) + ' gives ' + near.est.toFixed(3) + ' (' + near.lo.toFixed(3) + ' to ' + near.hi.toFixed(3) + ') against reported ' + est + (haveCI ? ' (' + lo + ' to ' + hi + ')' : '') + '.');
      reasons.push('This does not show the review is wrong: a number may be mis-copied into the table, the review may have used study data or adjustments that its table does not print, or a method not tried here.');
    }
    var i2 = num(reported.I2), refit = matches[0] || (stated[0]) || grid.filter(isDef)[0];
    if (isFinite(i2) && refit && Math.abs(refit.I2 - i2) > 1.5) reasons.push('Reported I-squared ' + i2 + '% against ' + refit.I2.toFixed(1) + '% from this table (' + name(refit) + ').');
    return { verdict: verdict, label: LABEL[verdict], reasons: reasons, matches: matches, nearest: grid.slice().sort(function (a, b) { return a.dist - b.dist; })[0], grid: grid, k: k, reportedK: isFinite(kRep) ? kRep : null, call: matches[0] ? call(matches[0]) : null };
  }
  var api = { check: check, LABEL: LABEL, name: name, call: call, decimals: decimals };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmReviewChecker = api;
})(typeof window !== 'undefined' ? window : globalThis);
