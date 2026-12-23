/* cinema-auto: compute the three statistical CINeMA domains (imprecision, heterogeneity, incoherence) per
 * network comparison from the user's own network data.
 *
 * !! UNVERIFIED AGAINST THE CINeMA MANUAL / WEB APP !!
 * These are the rules AS THE AUTHOR UNDERSTANDS THEM from Nikolakopoulou et al., PLoS Med 2020;17:e1003082 and
 * Papakonstantinou et al., F1000Research 2020;9:829. The development environment could not browse, so the exact
 * thresholds and conventions below were NOT checked against the published text or the CINeMA web app. Check every
 * item in UNVERIFIED (exported) against the CINeMA manual before relying on a rating. No concordance with the
 * CINeMA web app is claimed. Domains remain a suggestion: the reviewer overrides any of them.
 *
 * Rules implemented
 *   zones      : the user sets a range of clinical equivalence [lo, hi] on the effect scale (the scale of the input
 *                effects; log scale for ratio measures). An interval is in zone "left" if it extends below lo, zone
 *                "equivalence" if it intersects the closed range [lo, hi], zone "right" if it extends above hi.
 *   imprecision: zones spanned by the 95% CI of the NMA effect: 1 -> No concerns, 2 -> Some, 3 -> Major.
 *   heterogeneity: zones spanned by the 95% prediction interval minus zones spanned by the CI:
 *                0 -> No, 1 -> Some, 2 -> Major. PI = est +/- t(df) * sqrt(se^2 + tau^2); with tau^2 = 0 the PI is the CI.
 *   incoherence: SIDE (node-split) p-value where the comparison has direct and indirect evidence; otherwise (and
 *                where SIDE is not computable) the global design-by-treatment p-value. p > 0.10 -> No, 0.01 <= p <= 0.10 ->
 *                Some, p < 0.01 -> Major. Not assessable (null) when neither test exists (no closed loop).
 * The NMA numbers come from the repo's existing engine (shared/cinema-nma-engine.js, a generated verbatim slice of the
 * netmeta-validated engine in nma-inconsistency/index.html); this file adds only interval/zone/threshold logic.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AlmCinemaAuto = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UNVERIFIED = [
    'Imprecision/heterogeneity zone-count thresholds (1/2/3 zones; extra zones beyond the CI) are the author\'s reading of the paper, not checked against the manual.',
    'Closed equivalence range: an interval ending exactly on lo or hi is treated as inside the equivalence zone (CINeMA convention for ties unknown).',
    'Incoherence p-value cut-offs 0.10 and 0.01 and the boundary convention (p = 0.10 or 0.01 -> Some) are the author\'s reading; the CINeMA web app may also weigh the size of the SIDE difference.',
    'Global design-by-treatment p-value is used for comparisons without direct evidence with the same cut-offs; CINeMA\'s exact handling is unchecked.',
    'Prediction interval: t quantile with df = (number of studies - 2), centred on the NMA estimate with sqrt(se^2 + tau^2); netmeta/CINeMA may use another df or tau estimator. tau^2 defaults to REML.',
    'Zones are computed for each comparison as "a vs b" (a before b in code-unit order, effect a minus b) with the range exactly as entered; an asymmetric range is not mirrored for the reverse orientation.',
    'The three remaining domains (within-study bias, reporting bias, indirectness) are not computed.'
  ];

  const DEFAULT_THRESHOLDS = { some: 0.10, major: 0.01 };
  const fin = x => typeof x === 'number' && Number.isFinite(x);

  // ---- zones ----
  function zonesOf(lower, upper, range) {
    if (!fin(lower) || !fin(upper) || upper < lower) throw new RangeError('interval must be finite with lower <= upper');
    if (!range || !fin(range.lo) || !fin(range.hi) || range.lo > range.hi) throw new RangeError('range of equivalence needs finite lo <= hi');
    const z = [];
    if (lower < range.lo) z.push('left');
    if (upper >= range.lo && lower <= range.hi) z.push('equivalence');
    if (upper > range.hi) z.push('right');
    return z;
  }
  const LEVEL = ['none', 'some', 'major'];
  const LEVEL_TEXT = { none: 'No concerns', some: 'Some concerns', major: 'Major concerns' };
  const f3 = x => (fin(x) ? (Math.abs(x) < 5e-4 ? '0.000' : x.toFixed(3)) : 'NA');
  const iv = (l, u) => '[' + f3(l) + ', ' + f3(u) + ']';
  const zoneText = zs => zs.join(' + ');

  function rateImprecision(ci, range) {
    const zs = zonesOf(ci.lower, ci.upper, range);
    const rating = LEVEL[zs.length - 1];
    return { rating, zones: zs, reason: 'NMA 95% CI ' + iv(ci.lower, ci.upper) + ' lies in ' + zs.length + ' zone' + (zs.length > 1 ? 's' : '') +
      ' (' + zoneText(zs) + ') relative to the range of equivalence ' + iv(range.lo, range.hi) + ': ' + LEVEL_TEXT[rating] + '.' };
  }

  function rateHeterogeneity(ci, pi, range) {
    if (!pi) return { rating: null, reason: 'Not assessable: no prediction interval (' + 'too few studies for the t quantile).' };
    const zc = zonesOf(ci.lower, ci.upper, range), zp = zonesOf(pi.lower, pi.upper, range);
    const extra = zp.length - zc.length;
    const rating = LEVEL[Math.max(0, Math.min(2, extra))];
    return { rating, zonesCI: zc, zonesPI: zp, reason: 'Prediction interval ' + iv(pi.lower, pi.upper) + ' reaches ' + zp.length + ' zone' + (zp.length > 1 ? 's' : '') +
      ' (' + zoneText(zp) + '), CI ' + iv(ci.lower, ci.upper) + ' reaches ' + zc.length + ' (' + zoneText(zc) + '): ' +
      extra + ' additional zone' + (extra === 1 ? '' : 's') + ': ' + LEVEL_TEXT[rating] + '.' };
  }

  function rateIncoherence(p, source, thresholds) {
    const th = Object.assign({}, DEFAULT_THRESHOLDS, thresholds || {});
    const name = source === 'side' ? 'Node-splitting (SIDE) p' : 'Global design-by-treatment p';
    if (!fin(p)) return { rating: null, source, reason: 'Not assessable: no node-split and no testable global inconsistency (the network has no closed loop).' };
    const rating = p > th.some ? 'none' : p < th.major ? 'major' : 'some';
    return { rating, source, p, reason: name + ' = ' + (p < 0.001 ? '< 0.001' : p.toFixed(3)) + ' (cut-offs: > ' + th.some + ' no, < ' + th.major + ' major, otherwise some): ' + LEVEL_TEXT[rating] + '.' };
  }

  // ---- t quantile (independent of the engine; used only for the prediction interval) ----
  function lgam(z) {
    const c = [57.1562356658629235, -59.5979603554754912, 14.1360979747417471, -0.491913816097620199, 0.339946499848118887e-4,
      0.465236289270485756e-4, -0.983744753048795646e-4, 0.158088703224912494e-3, -0.210264441724104883e-3, 0.217439618115212643e-3,
      -0.164318106536763890e-3, 0.844182239838527433e-4, -0.261908384015814087e-4, 0.368991826595316234e-5];
    let y = z, t = z + 5.24218750000000000; t = (z + 0.5) * Math.log(t) - t;
    let s = 0.999999999999997092;
    for (let j = 0; j < 14; j++) s += c[j] / ++y;
    return t + Math.log(2.5066282746310005 * s / z);
  }
  function betacf(a, b, x) {
    const tiny = 1e-300; let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < tiny) d = tiny; d = 1 / d; let h = d;
    for (let m = 1; m <= 500; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break;
    }
    return h;
  }
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function ptCdf(t, df) { const x = df / (df + t * t), tail = 0.5 * ibeta(x, df / 2, 0.5); return t > 0 ? 1 - tail : tail; }
  function qt(p, df) {
    if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
    let lo = -1, hi = 1;
    while (ptCdf(lo, df) > p) lo *= 2;
    while (ptCdf(hi, df) < p) hi *= 2;
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (ptCdf(mid, df) < p) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  // ---- computation from the engine ----
  function contrast(fit, a, b) {
    const ia = fit.idx[a], ib = fit.idx[b];
    const ga = ia > 0 ? fit.beta[ia - 1] : 0, gb = ib > 0 ? fit.beta[ib - 1] : 0;
    const vaa = ia > 0 ? fit.cov[ia - 1][ia - 1] : 0, vbb = ib > 0 ? fit.cov[ib - 1][ib - 1] : 0;
    const vab = ia > 0 && ib > 0 ? fit.cov[ia - 1][ib - 1] : 0;
    return { est: ga - gb, se: Math.sqrt(vaa + vbb - 2 * vab) };
  }

  /* compute(engine, rows, opts): engine = AlmCinemaNmaEngine (or the page engine), rows = engine.parse() output
   * opts: { range:{lo,hi}, tauMethod:'REML'|'DL'|'PM'|'ML'|'FE' (default REML), piDf (default studies - 2), thresholds } */
  function compute(engine, rows, opts) {
    opts = opts || {};
    const range = opts.range;
    zonesOf(0, 0, range);   // validates the range
    const issue = engine.inputIssue(rows);
    if (issue) throw new Error(issue);
    const method = opts.tauMethod || 'REML';
    const tau2 = engine.estimateTau2(rows, method);
    const fit = engine.fitNMA(rows, undefined, tau2);
    const splits = new Map(engine.nodeSplit(rows, undefined, tau2).map(s => [s.comparison, s]));
    const g = engine.dbt(rows, tau2);
    const nStudies = new Set(rows.map(r => r.study)).size;
    const piDf = opts.piDf != null ? opts.piDf : nStudies - 2;
    const tq = piDf >= 1 && tau2 > 0 ? qt(0.975, piDf) : NaN;
    const z = engine.Z975;
    const direct = new Set(rows.map(r => JSON.stringify([r.A, r.B].sort())));
    const trts = fit.trts.slice().sort();
    const out = [];
    for (let i = 0; i < trts.length; i++) for (let j = i + 1; j < trts.length; j++) {
      const a = trts[i], b = trts[j], c = contrast(fit, a, b);
      const ci = { lower: c.est - z * c.se, upper: c.est + z * c.se };
      let pi = ci, piNote = '';
      if (tau2 > 0) {
        if (fin(tq)) { const h = tq * Math.sqrt(c.se * c.se + tau2); pi = { lower: c.est - h, upper: c.est + h }; }
        else pi = null;
      } else piNote = ' (tau^2 = 0, so the prediction interval equals the CI)';
      const hasDirect = direct.has(JSON.stringify([a, b]));
      const split = splits.get(engine.comparisonLabel(a, b));
      let incoh;
      if (hasDirect && split) incoh = rateIncoherence(split.p, 'side', opts.thresholds);
      else {
        incoh = rateIncoherence(g.p, 'global', opts.thresholds);
        if (hasDirect && !split) incoh.reason = 'No indirect evidence to split against; using the global test. ' + incoh.reason;
        if (!hasDirect) incoh.reason = 'No direct evidence; ' + incoh.reason;
      }
      const het = rateHeterogeneity(ci, pi, range);
      if (piNote && het.rating) het.reason += piNote;
      out.push({
        key: engine.comparisonLabel(a, b), a, b, evidence: hasDirect ? (split ? 'mixed' : 'direct only') : 'indirect only',
        est: c.est, se: c.se, ci, pi,
        imprecision: rateImprecision(ci, range), heterogeneity: het, incoherence: incoh
      });
    }
    return { comparisons: out, tau2, tauMethod: method, nStudies, piDf, tq, range, global: { Q: g.Q, df: g.df, p: g.p }, unverified: UNVERIFIED };
  }

  return { compute, zonesOf, rateImprecision, rateHeterogeneity, rateIncoherence, qt, ptCdf, LEVEL_TEXT, UNVERIFIED, DEFAULT_THRESHOLDS };
});
