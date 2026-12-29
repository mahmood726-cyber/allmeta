/* shared/review-checker.js - "published-review checker": does a published review's reported pooled result follow from its own study table?
 * The study table is pooled with every between-study variance estimator and interval in shared/as-published.js plus the fixed-effect model,
 * and the reported estimate and interval are compared with each. Pooling is shared/ma-core.js (checked against metafor).
 *   check(studies, reported, o)
 *     studies  [{yi, vi}] on the analysis scale (log for ratios), as shared/analyse-my-data.js toEffects gives them
 *     reported { est, lo, hi, k, I2, estimator, ci }  est/lo/hi are numbers or strings on the DISPLAYED scale (a string keeps its printed decimals);
 *              estimator/ci (optional) are what the paper says it used (REML DL PM ML HE HS SJ FE; z hk hkf)
 *     o        { back, scale, units }  back = analysis scale -> displayed scale; units = how many last-printed-digit units count as agreeing (default 1)
 *   -> { verdict, label, reasons[], matches[], nearest, grid, kTable, ... }
 *   checkTable(variants, reported, o)  variants: [{ studies, back, scale, what }], the reader's own choice first; the others (another effect
 *     measure, trials without events left out, the two groups the other way round) are tried only when that one does not match.
 * verdict: 'matches' | 'matches-their-method' | 'matches-other-method' (not the one the paper states) | 'matches-another-way' (see checkTable)
 *          | 'does-not-match' | 'cannot-check'.  The wording never says a review is wrong:
 * it says what reproduces from the printed table and what does not, and a table typed from a paper can itself hold a copying slip.
 */
(function (global) {
  'use strict';
  function core() { return global.AlmMaCore || global.MaCore || (typeof require === 'function' ? require('./ma-core.js') : null); }
  function asp() { return global.AlmAsPublished || (typeof require === 'function' ? require('./as-published.js') : null); }
  var LABEL = { 'matches': 'Matches', 'matches-their-method': 'Matches with their method', 'matches-other-method': 'Matches with a different method', 'matches-another-way': 'Matches when the table is pooled another way', 'does-not-match': 'Not reproduced from this table', 'cannot-check': 'Cannot be checked' };
  var DEFAULT = { estimator: 'REML', ci: 'z' };
  function num(v) { if (typeof v === 'number') return v; if (v === null || v === undefined) return NaN; var s = clean(v); return s === '' ? NaN : Number(s); }
  // Journals print a raised dot (0\u00b749), a decimal comma and a typographic minus.
  function clean(v) { return String(v).trim().replace(/[\u2212\u2013]/g, '-').replace(/[\u00b7\u2219\u22c5]/g, '.').replace(',', '.').replace(/\s*%$/, ''); }
  function blank(v) { return v === null || v === undefined || String(v).trim() === ''; }
  function decimals(v) { if (typeof v !== 'string') return null; v = clean(v); var m = /^\s*[-+]?\d*[.,](\d+)\s*$/.exec(v); return m ? m[1].length : (/^\s*[-+]?\d+\s*$/.test(v) ? 0 : null); }
  function unit(v, fallback) { var d = decimals(v); return Math.pow(10, -(d === null ? fallback : d)); }
  function name(g) { var a = asp(), e = a.ESTIMATORS.filter(function (x) { return x[0] === g.estimator; })[0], c = a.INTERVALS.filter(function (x) { return x[0] === g.ci; })[0];
    return g.estimator === 'FE' ? 'fixed effect (inverse variance)' : (e ? e[1] : g.estimator) + ', ' + (c ? c[1].replace(/^Usual/, 'usual') : g.ci); }
  function stateName(e, c) { var a = asp(), pick = function (L, x) { var f = L.filter(function (y) { return y[0] === x; })[0]; return f ? f[1] : x; };
    return [e ? (e === 'FE' ? 'fixed effect (inverse variance)' : pick(a.ESTIMATORS, e)) : '', c ? pick(a.INTERVALS, c).replace(/^Usual/, 'usual') : ''].filter(Boolean).join(', '); }
  function list(gs) { return gs.length > 3 ? gs.length + ' combinations, for example ' + name(gs[0]) : gs.map(name).join('; '); }
  function call(g) { return g.estimator === 'FE' ? 'rma(yi, vi, method = "FE")' : asp().rCall(g.estimator, g.ci); }
  function check(studies, reported, o) {
    o = o || {}; reported = reported || {};
    var C = core(), A = asp(), back = o.back || function (x) { return x; }, k = (studies || []).length, tolU = o.units === undefined ? 1 : o.units;
    var est = num(reported.est), lo = num(reported.lo), hi = num(reported.hi), haveCI = isFinite(lo) && isFinite(hi), reasons = [];
    if (!C || !A || k < 2 || !isFinite(est)) return { verdict: 'cannot-check', label: LABEL['cannot-check'], reasons: [k < 2 ? 'The study table needs at least two studies.' : 'The reported pooled estimate is missing or not a number.'], matches: [], grid: [], k: k };
    function cannot(t) { return { verdict: 'cannot-check', label: LABEL['cannot-check'], reasons: [t], matches: [], grid: [], k: k }; }
    // A limit that was typed but not understood must not be left out of the comparison without a word.
    if (!haveCI && !(blank(reported.lo) && blank(reported.hi))) return cannot('Type both limits of the interval, one number in each box, or leave both empty.');
    if (haveCI && !(lo < hi)) return cannot('The lower limit is not below the upper limit. Check the two boxes.');
    if (!blank(reported.k) && !isFinite(num(reported.k))) return cannot('The number of studies is not a number.');
    if (!blank(reported.I2) && !isFinite(num(reported.I2))) return cannot('I-squared is not a number.');
    if ((o.scale === 'logit' || o.scale === 'proportion') && Math.max(Math.abs(est), haveCI ? hi : 0) > 1) return cannot('Type a proportion between 0 and 1 (0.234, not 23.4%).');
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
    var says = !!(reported.estimator || reported.ci), saysName = says ? stateName(reported.estimator, reported.ci) : '';
    // The fixed-effect model is tried with the usual interval only.
    var stated = says ? grid.filter(function (g) { return (!reported.estimator || g.estimator === reported.estimator) && (!reported.ci || g.ci === reported.ci); }) : [], sm = stated.filter(function (g) { return g.ok; });
    var kOK = true, kTable = k, kRep = num(reported.k);
    if (isFinite(kRep) && kRep !== k) { kOK = false; reasons.push('The paper reports ' + kRep + ' studies but the table you entered has ' + k + '. The two cannot be compared until the lists agree: a row may be missing or extra here, or the paper may count studies another way.' + (matches.length ? ' The pooled numbers themselves do follow from the ' + k + ' rows entered (' + list(matches) + ').' : '')); }
    var verdict;
    if (!kOK) verdict = 'cannot-check';
    else if (matches.length && says && !sm.length) {
      verdict = 'matches-other-method';
      reasons.push('The reported numbers follow from this table with: ' + list(matches) + '.');
      reasons.push(stated.length ? 'You entered ' + saysName + ' as the method the paper states; here that does not reproduce it (it gives ' + show(stated[0]) + ').' : 'You entered ' + saysName + ' as the method the paper states; that combination is not tried here.');
    }
    else if (matches.some(isDef)) { verdict = 'matches'; reasons.push('The reported ' + (haveCI ? 'estimate and interval follow' : 'estimate follows') + ' from this table with ' + name(grid.filter(isDef)[0]) + ' (' + call(grid.filter(isDef)[0]) + ').'); }
    else if (matches.length) {
      verdict = 'matches-their-method';
      reasons.push('Not with the default (' + name({ estimator: 'REML', ci: 'z' }) + '), but it does with: ' + list(matches) + '.');
      if (says) reasons.push('The method the paper states, ' + saysName + ', reproduces them.');
      else reasons.push('You did not enter which method the paper states, so this is a method that reproduces its numbers, not necessarily the one it used.');
    } else {
      verdict = 'does-not-match';
      var near = grid.slice().sort(function (a, b) { return a.dist - b.dist; })[0], estOnly = grid.filter(function (g) { return g.okEst; });
      var mn = Math.min.apply(null, grid.map(function (g) { return g.est; })), mx = Math.max.apply(null, grid.map(function (g) { return g.est; }));
      if (estOnly.length && haveCI) reasons.push('The estimate follows from this table (' + list(estOnly) + ') but the reported interval does not follow from any combination of method and interval tried.');
      else if (!haveCI) reasons.push('No combination of method and interval reproduces the reported estimate' + (est < mn - uE - eps || est > mx + uE + eps ? ' (the combinations give ' + mn.toFixed(4) + ' to ' + mx.toFixed(4) + ')' : '') + '. No interval was typed, so only the estimate was compared and the other readings of the table (another effect measure, another transformation) were not tried; type both limits for the fuller check.');
      else if (est < mn - uE - eps || est > mx + uE + eps) reasons.push('The reported estimate ' + est + ' lies outside every combination tried (' + mn.toFixed(4) + ' to ' + mx.toFixed(4) + '). Check that the table holds the studies, outcome and effect measure that were pooled.');
      else reasons.push('No combination of method and interval reproduces the reported numbers.');
      reasons.push('Closest: ' + name(near) + ' gives ' + show(near) + ' against reported ' + est + (haveCI ? ' (' + lo + ' to ' + hi + ')' : '') + '.');
      reasons.push('This does not show the review is wrong: a number may be mis-copied into the table, the review may have used study data or adjustments that its table does not print, or a method not tried here (for example Mantel-Haenszel or Peto pooling).');
    }
    if (kOK && matches.length > 3) reasons.push('Because ' + matches.length + ' of ' + grid.length + ' combinations agree at the printed precision, these numbers cannot tell the methods apart.');
    if (kOK && matches.length && haveCI && Math.max(uE, uL, uH) > (hi - lo) / 8) reasons.push('The numbers are printed with few decimals for so narrow an interval, so this agreement is weak evidence.');
    // I-squared is printed either from Q (RevMan, and the fixed-effect row here) or from tau-squared (metafor): both count.
    var i2 = num(reported.I2), refit = sm[0] || matches[0] || stated[0] || grid.filter(isDef)[0], qI2 = grid.filter(function (g) { return g.estimator === 'FE'; })[0];
    var i2ok = (matches.length ? matches : [refit]).concat(qI2 || []).some(function (g) { return g && Math.abs(g.I2 - i2) <= 1.5; });
    if (kOK && isFinite(i2) && refit && !i2ok) reasons.push('Reported I-squared ' + i2 + '% against ' + refit.I2.toFixed(1) + '% from this table (' + name(refit) + ').');
    return { verdict: verdict, label: LABEL[verdict], reasons: reasons, matches: matches, nearest: grid.slice().sort(function (a, b) { return a.dist - b.dist; })[0], grid: grid, k: k, reportedK: isFinite(kRep) ? kRep : null, call: matches[0] ? call(sm[0] || matches.filter(isDef)[0] || matches[0]) : null };
    function show(g) { var d = Math.max(3, decimals(reported.est) || 0); return g.est.toFixed(d) + ' (' + g.lo.toFixed(d) + ' to ' + g.hi.toFixed(d) + ')'; }
  }
  // Proportion transformations a paper may have pooled on, with metafor's formulae (escalc measure PFT, PAS, PR) and back-transforms.
  // items: [{ x, n }]. Freeman-Tukey: yi = (asin(sqrt(x/(n+1))) + asin(sqrt((x+1)/(n+1)))) / 2, vi = 1/(4(n+0.5)); the back-transform
  // is Miller's (1978) with the harmonic mean of the sample sizes, as transf.ipft.hm. Arcsine: yi = asin(sqrt(x/n)), vi = 1/(4n), back = sin^2.
  function proportionVariants(items, rows) {
    var n = items.length, hm = n / items.reduce(function (a, it) { return a + 1 / it.n; }, 0), cl = function (t) { return Math.min(Math.max(t, 0), Math.PI / 2); };
    function mk(what, f, bk, scale) { return { studies: items.map(function (it, i) { var r = f(it.x, it.n); return { yi: r[0], vi: r[1], label: it.label, row: rows ? rows[i] : undefined }; }), back: bk, scale: scale || 'proportion', what: what, auto: true, noflip: true }; }
    // Below the value of 0 out of hm, and above that of hm out of hm, the inverse turns back; there it is 0 and 1, as in transf.ipft.hm.
    var ends = [0, hm].map(function (x) { return (Math.asin(Math.sqrt(x / (hm + 1))) + Math.asin(Math.sqrt((x + 1) / (hm + 1)))) / 2; });
    function ipft(t) { if (t <= ends[0]) return 0; if (t >= ends[1]) return 1; t = 2 * t; var st = Math.sin(t), v = 1 - Math.pow(st + (st - 1 / st) / hm, 2); return 0.5 * (1 - Math.sign(Math.cos(t)) * Math.sqrt(Math.max(v, 0))); }
    return [
      mk('on the Freeman-Tukey double-arcsine scale (metafor PFT)', function (x, m) { return [(Math.asin(Math.sqrt(x / (m + 1))) + Math.asin(Math.sqrt((x + 1) / (m + 1)))) / 2, 1 / (4 * (m + 0.5))]; }, ipft),
      mk('on the arcsine square-root scale (metafor PAS)', function (x, m) { return [Math.asin(Math.sqrt(x / m)), 1 / (4 * m)]; }, function (t) { return Math.pow(Math.sin(cl(t)), 2); }),
      mk('as raw proportions (metafor PR)', function (x, m) { var a = x, b = m - x; if (a === 0 || b === 0) { a += 0.5; b += 0.5; } var q = a / (a + b); return [q, q * (1 - q) / (a + b)]; }, function (t) { return t; }, 'proportion')
    ];
  }
  function flip(v) { return { studies: v.studies.map(function (s) { return { yi: -s.yi, vi: s.vi }; }), back: v.back, scale: v.scale, what: 'with the two groups the other way round' + (v.what ? ', ' + v.what : '') }; }
  function checkTable(variants, reported, o) {
    var first = variants[0], run = function (v) { return check(v.studies, reported, { back: v.back, scale: v.scale, units: (o || {}).units }); }, res = run(first);
    // Without an interval, one number would agree with one of so many combinations too easily.
    if (blank(reported.lo) || blank(reported.hi) || !(res.verdict === 'does-not-match' || (res.verdict === 'cannot-check' && res.grid.length && !res.matches.length))) return res;
    var all = variants.slice(1); variants.forEach(function (v) { if ((v.scale === 'log' || v.scale === 'identity') && !v.noflip) all.push(flip(v)); });
    for (var i = 0; i < all.length; i++) {
      var r = run(all[i]);
      if (/^matches/.test(r.verdict)) {
        r.variant = all[i];
        // Nobody chose the first measure: finding the one that fits is not "another way".
        if (first.auto && all[i].auto) { r.reasons.unshift('No effect measure was chosen; the reported numbers follow when the table is pooled ' + all[i].what + '.'); return r; }
        r.reasons.unshift('Pooled as entered' + (first.what ? ' (' + first.what + ')' : '') + ' the table does not give the reported numbers, but ' + all[i].what + ' it does. Check that this is how the paper pooled it.');
        r.verdict = 'matches-another-way'; r.label = LABEL[r.verdict]; return r;
      }
    }
    return res;
  }
  var api = { check: check, checkTable: checkTable, proportionVariants: proportionVariants, LABEL: LABEL, name: name, call: call, decimals: decimals };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmReviewChecker = api;
})(typeof window !== 'undefined' ? window : globalThis);
