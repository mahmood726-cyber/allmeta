/* shared/analysis-safeguards.js - two read-only "how safe is this result" tables for Analyse my data. They add numbers beside the
 * shown result; they never change it.
 *
 *  clusterCheck(studies, opts)  several effects from one study (same label): cluster-robust (CR2, Satterthwaite) intercept fit by
 *     shared/rve.js (the robumeta / clubSandwich port, checked against the frozen robumeta numbers in hub/shared/tests/fixtures) at
 *     three working correlations, next to the "rows are independent" fit. Returns null when no study has two rows.
 *  fewStudies(studies, opts)    with few studies: the same data pooled with the plain z interval, the Hartung-Knapp interval (what
 *     the page shows) and Hartung-Knapp with the floor Q/df >= 1, plus the t prediction interval. Returns null from 10 studies on.
 * opts.back maps the analysis scale to the shown scale (default identity). Needs ma-core.js; clusterCheck also needs rve.js, stats-qt.js.
 */
(function (global) {
  'use strict';
  function core() { return global.AlmMaCore || global.MaCore || (typeof require === 'function' ? require('./ma-core.js') : null); }
  function rve() { return global.AlmRVE || (typeof require === 'function' ? require('./rve.js') : null); }
  var RHOS = [0.2, 0.5, 0.8];
  function key(s) { return String(s.label).toLowerCase(); }

  function clusterCheck(studies, opts) {
    opts = opts || {}; var back = opts.back || function (x) { return x; }, R = rve();
    var seen = {}; studies.forEach(function (s) { seen[key(s)] = (seen[key(s)] || 0) + 1; });
    var clusters = Object.keys(seen), multi = clusters.filter(function (c) { return seen[c] > 1; });
    if (!multi.length || !R) return null;
    var rows = studies.map(function (s) { return { cluster: key(s), yi: s.yi, vi: s.vi, X: [1] }; });
    var out = { effects: studies.length, studies: clusters.length, multi: multi.length, fits: [], notes: [] };
    RHOS.forEach(function (rho) {
      try {
        var f = R.fitCORR(rows, { rho: rho, method: 'CR2' }), t = R.summary(f)[0];
        out.fits.push({ rho: rho, est: back(t.estimate), lo: back(t.ci_lo), hi: back(t.ci_hi), df: t.df, tau2: f.tau2, p: t.p });
      } catch (e) { out.fits.push({ rho: rho, error: e.message }); }
    });
    var ok = out.fits.filter(function (x) { return !x.error; });
    var minDf = Math.min.apply(null, ok.map(function (x) { return x.df; }));
    if (!ok.length) out.notes.push('The cluster-robust fit could not be made: ' + out.fits[0].error + '.');
    else if (minDf < 4) out.notes.push('Only about ' + (Math.round(minDf * 10) / 10) + ' degrees of freedom: too few studies for cluster-robust intervals to be trusted (rule of thumb: at least 4, better 10 or more studies). Treat these intervals as a rough guide.');
    if (clusters.length < 5) out.notes.push('Fewer than 5 studies in total.');
    if (ok.length > 1 && ok.every(function (x) { return x.tau2 === 0; })) out.notes.push('The three rows are identical because the estimated between-study variance is 0, so the assumed correlation has no effect here.');
    out.minDf = ok.length ? minDf : null;
    return out;
  }

  function fewStudies(studies, opts) {
    opts = opts || {}; var C = core(), k = studies.length, back = opts.back || function (x) { return x; };
    if (!C || k < 2 || k >= 10) return null;
    var yi = studies.map(function (s) { return s.yi; }), vi = studies.map(function (s) { return s.vi; }), method = opts.method || 'REML';
    function fit(o) { var p = C.pool(yi, vi, Object.assign({ method: method }, o)); return { est: back(p.mu), lo: back(p.ciLo), hi: back(p.ciHi), width: p.ciHi - p.ciLo, tau2: p.tau2, se: p.se, p: p }; }
    var wald = fit({ knha: false }), hk = fit({ knha: true }), floor = fit({ knha: true, knhaFloor: true });
    var pi = k >= 3 ? C.predictionInterval({ mu: hk.p.mu, se: hk.p.se, tau2: hk.p.tau2, k: k }) : null;
    var out = { k: k, method: method, wald: wald, hk: hk, hkFloor: floor, pi: pi ? { lo: back(pi.lo), hi: back(pi.hi) } : null, notes: [] };
    var ratio = hk.width / wald.width;
    if (ratio > 1.0001) out.notes.push('With ' + k + ' studies the Hartung-Knapp interval is ' + Math.round((ratio - 1) * 100) + '% wider than the usual z interval, because the z interval ignores that the between-study variance is estimated from very few studies. The page shows the Hartung-Knapp one.');
    else if (ratio < 0.9999) out.notes.push('Here the Hartung-Knapp interval is narrower than the z interval, which happens when the studies agree more than chance allows. Hartung-Knapp with the floor (variance factor at least 1, never narrower than the fixed-effect-style interval) is shown as a cautious alternative. The page shows the plain Hartung-Knapp one, as R metafor does.');
    var nv = opts.nullValue === undefined ? 0 : opts.nullValue;
    if (nv !== null) {
      var ex = function (x) { return x.p.ciLo > nv || x.p.ciHi < nv; };
      if (ex(wald) !== ex(hk)) out.notes.push('The conclusion depends on the interval: the usual z interval ' + (ex(wald) ? 'excludes' : 'includes') + ' no effect, the Hartung-Knapp interval ' + (ex(hk) ? 'excludes' : 'includes') + ' it. ' + (ex(wald) ? 'With few studies the z interval is the one that misleads; do not report a significant result on the z interval alone.' : 'It does so only because it is narrower here, which happens when the studies agree more than chance allows; do not report a significant result on it alone.'));
    }
    if (k < 5) out.notes.push('With fewer than 5 studies even this interval is wide and fragile: do not rely on the between-study variance or on I-squared.');
    return out;
  }
  var api = { clusterCheck: clusterCheck, fewStudies: fewStudies, RHOS: RHOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmSafeguards = api;
})(typeof window !== 'undefined' ? window : globalThis);
