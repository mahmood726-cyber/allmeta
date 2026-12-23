/* cinema-auto: compute the three statistical CINeMA domains (imprecision, heterogeneity, incoherence) per
 * network comparison from the user's own network data.
 *
 * Rules follow Nikolakopoulou et al., PLoS Med 2020;17:e1003082 (doi 10.1371/journal.pmed.1003082) and, for the exact
 * implemented tables, Papakonstantinou et al., Campbell Systematic Reviews 2020;16:e1080 (doi 10.1002/cl2.1080;
 * sections 4.4-4.6, Tables 4 and 5). Quotations and verdicts: validation/b10-cinema-auto/RULE_VERIFICATION.md.
 * Figures 3/4 of both papers were not readable in the text source; where a rule is only pinned by the text and worked
 * examples, that is stated in the verification file. No concordance with the CINeMA web app output is claimed.
 * Domains remain a suggestion: the reviewer overrides any of them.
 *
 * Rules implemented (the range of equivalence [lo, hi] must contain the no-effect value 0 of the effect scale; log
 * scale for ratio measures; "estimate side" = sign of the NMA estimate, an estimate of exactly 0 takes the worse side)
 *   crossings c(interval): the interval formed by the null effect and the clinically important value on the side
 *                opposite to the estimate is [0, opp] (opp = lo for an estimate > 0, hi for an estimate < 0). c = number of its
 *                two ends the interval extends beyond: crosses the null (lower < 0, or upper > 0) + extends beyond opp.
 *   imprecision: 95% Wald CI entirely inside [lo, hi] -> No concerns; otherwise c = 0 -> No, 1 -> Some, 2 -> Major.
 *   heterogeneity: c(prediction interval) - c(CI): 0 -> No, 1 -> Some, 2 -> Major (Campbell Table 4).
 *                PI = est +/- t(df) * sqrt(se^2 + tau^2); with tau^2 = 0 the PI is the CI.
 *   incoherence: both direct and indirect evidence (SIDE): p > 0.10 -> No; otherwise areas a/b/c = below / inside / above
 *                [lo, hi]; the number of areas in which the direct and indirect 95% CIs agree (both in or both out)
 *                3 -> No, 2 -> Some, 0/1 -> Major (Campbell Table 5, "common areas").
 *                only direct or only indirect evidence: global design-by-treatment p < 0.05 -> Major, 0.05-0.10 -> Some,
 *                > 0.10 -> No; not estimable (no closed loop) -> Major.
 * The NMA numbers come from the repo's existing engine (shared/cinema-nma-engine.js, a generated verbatim slice of the
 * netmeta-validated engine in nma-inconsistency/index.html); this file adds only interval/zone/threshold logic.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AlmCinemaAuto = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UNVERIFIED = [
    'Prediction interval: the papers give PI = est +/- t(df) * sqrt(tau^2 + se^2) but not the df or the tau^2 estimator used by the CINeMA web app (netmeta). Here df = number of studies - 2 by default (selectable: k - 1 or the normal quantile) and tau^2 defaults to REML.',
    'Ties at an interval end exactly on 0, lo or hi are not specified in the papers; here an end exactly on lo/hi is inside the range of equivalence, and "crossing" or "extending beyond" a limit needs a strict inequality.',
    'An NMA estimate of exactly 0 has no favoured side in the papers; here the worse of the two orientations is used.',
    'The "common areas" column of Campbell Table 5 is read as the number of areas (of 3) in which the direct and indirect CIs agree; the literal reading contradicts the paper\'s own worked example and the PLoS Med scenarios (Figures 3/4c were not available as text).',
    'Heterogeneity "number of crossings" is read as defined in the header (null line + opposite clinically important value); Figure 4b was not available as text. The text examples reproduce.',
    'The range is applied as entered to each "a vs b" orientation (a before b in code-unit order, effect a minus b); an asymmetric range is not mirrored for the reverse orientation.',
    'The three remaining domains (within-study bias, reporting bias, indirectness) are not computed.'
  ];

  // global design-by-treatment test only (Campbell 2020 s4.6 rule 3); the SIDE rule uses p > 0.10 -> no concerns
  const DEFAULT_THRESHOLDS = { some: 0.10, major: 0.05 };
  const fin = x => typeof x === 'number' && Number.isFinite(x);

  // ---- zones / crossings ----
  function checkRange(range) {
    if (!range || !fin(range.lo) || !fin(range.hi) || range.lo > range.hi) throw new RangeError('range of equivalence needs finite lo <= hi');
    if (range.lo > 0 || range.hi < 0) throw new RangeError('the range of equivalence must contain the no-effect value (0; 1 for ratios)');
  }
  function checkInterval(lower, upper) {
    if (!fin(lower) || !fin(upper) || upper < lower) throw new RangeError('interval must be finite with lower <= upper');
  }
  // areas a / b / c of Campbell 2020 Fig 4: below / inside (closed) / above the range of equivalence
  function zonesOf(lower, upper, range) {
    checkInterval(lower, upper); checkRange(range);
    const z = [];
    if (lower < range.lo) z.push('left');
    if (upper >= range.lo && lower <= range.hi) z.push('equivalence');
    if (upper > range.hi) z.push('right');
    return z;
  }
  function crossingsOne(l, u, side, range) {
    return side > 0 ? (l < 0 ? 1 : 0) + (l < range.lo ? 1 : 0) : (u > 0 ? 1 : 0) + (u > range.hi ? 1 : 0);
  }
  // number of crossings of the interval [0, opposite important value]; est = point estimate (default: interval midpoint)
  function crossings(iv, range, est) {
    checkInterval(iv.lower, iv.upper); checkRange(range);
    const e = fin(est) ? est : (iv.lower + iv.upper) / 2;
    if (e > 0) return crossingsOne(iv.lower, iv.upper, 1, range);
    if (e < 0) return crossingsOne(iv.lower, iv.upper, -1, range);
    return Math.max(crossingsOne(iv.lower, iv.upper, 1, range), crossingsOne(iv.lower, iv.upper, -1, range));
  }
  const LEVEL = ['none', 'some', 'major'];
  const LEVEL_TEXT = { none: 'No concerns', some: 'Some concerns', major: 'Major concerns' };
  const f3 = x => (fin(x) ? (Math.abs(x) < 5e-4 ? '0.000' : x.toFixed(3)) : 'NA');
  const iv = (l, u) => '[' + f3(l) + ', ' + f3(u) + ']';
  const zoneText = zs => zs.join(' + ');
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  function rateImprecision(ci, range, est) {
    const zs = zonesOf(ci.lower, ci.upper, range);
    const inside = zs.length === 1 && zs[0] === 'equivalence';
    const c = crossings(ci, range, est);
    const rating = inside ? 'none' : LEVEL[c];
    return { rating, zones: zs, crossings: c, reason: 'NMA 95% CI ' + iv(ci.lower, ci.upper) + ' vs range of equivalence ' + iv(range.lo, range.hi) + ': ' +
      (inside ? 'entirely inside the range of equivalence' : 'crosses ' + plural(c, 'boundary') + ' of the interval between the null effect and the clinically important value favouring the other intervention') +
      ': ' + LEVEL_TEXT[rating] + '.' };
  }

  function rateHeterogeneity(ci, pi, range, est) {
    if (!pi) return { rating: null, reason: 'Not assessable: no prediction interval (' + 'too few studies for the t quantile).' };
    const e = fin(est) ? est : (ci.lower + ci.upper) / 2;
    const cc = crossings(ci, range, e), cp = crossings(pi, range, e);
    const extra = Math.max(0, Math.min(2, cp - cc));
    const rating = LEVEL[extra];
    return { rating, crossingsCI: cc, crossingsPI: cp, zonesCI: zonesOf(ci.lower, ci.upper, range), zonesPI: zonesOf(pi.lower, pi.upper, range),
      reason: 'Prediction interval ' + iv(pi.lower, pi.upper) + ' crosses ' + plural(cp, 'boundary') + ' of the interval between the null effect and the clinically important value favouring the other intervention, CI ' +
      iv(ci.lower, ci.upper) + ' crosses ' + cc + ': ' + LEVEL_TEXT[rating] + '.' };
  }

  /* rateIncoherence(p, source, thresholds, side)
   *   source 'side'  : side = { direct:{lower,upper}, indirect:{lower,upper}, range }; p > thresholds.some -> none, else the agreement table
   *   source 'global': design-by-treatment p; > some -> none, < major -> major, otherwise some; not estimable -> major */
  function rateIncoherence(p, source, thresholds, side) {
    const th = Object.assign({}, DEFAULT_THRESHOLDS, thresholds || {});
    if (source === 'side') {
      if (!side || !side.direct || !side.indirect || !side.range) throw new RangeError('SIDE rating needs the direct and indirect confidence intervals and the range');
      const ptxt = 'Node-splitting (SIDE) p = ' + (p < 0.001 ? '< 0.001' : p.toFixed(3));
      if (!fin(p)) throw new RangeError('SIDE p must be finite');
      if (p > th.some) return { rating: 'none', source, p, reason: ptxt + ' > ' + th.some + ': evidence of incoherence is weak: ' + LEVEL_TEXT.none + '.' };
      const zd = zonesOf(side.direct.lower, side.direct.upper, side.range), zi = zonesOf(side.indirect.lower, side.indirect.upper, side.range);
      const all = ['left', 'equivalence', 'right'];
      const agree = all.filter(a => zd.includes(a) === zi.includes(a)).length;
      const rating = agree === 3 ? 'none' : agree === 2 ? 'some' : 'major';
      return { rating, source, p, agree, direct: side.direct, indirect: side.indirect,
        reason: ptxt + '; direct CI ' + iv(side.direct.lower, side.direct.upper) + ' in ' + zoneText(zd) + ', indirect CI ' + iv(side.indirect.lower, side.indirect.upper) +
        ' in ' + zoneText(zi) + ': the two agree on ' + agree + ' of 3 areas: ' + LEVEL_TEXT[rating] + '.' };
    }
    if (!fin(p)) return { rating: 'major', source, reason: 'Global design-by-treatment test not estimable (the network has no closed loop): ' + LEVEL_TEXT.major + '.' };
    const rating = p > th.some ? 'none' : p < th.major ? 'major' : 'some';
    return { rating, source, p, reason: 'Global design-by-treatment p = ' + (p < 0.001 ? '< 0.001' : p.toFixed(3)) + ' (cut-offs: > ' + th.some + ' no, < ' + th.major + ' major, otherwise some): ' + LEVEL_TEXT[rating] + '.' };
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
   * opts: { range:{lo,hi}, tauMethod:'REML'|'DL'|'PM'|'ML'|'FE' (default REML), piDfRule 'k-2' (default) | 'k-1' | 'z', piDf (explicit number, overrides the rule), thresholds } */
  function compute(engine, rows, opts) {
    opts = opts || {};
    const range = opts.range;
    checkRange(range);   // validates the range
    const issue = engine.inputIssue(rows);
    if (issue) throw new Error(issue);
    const method = opts.tauMethod || 'REML';
    const tau2 = engine.estimateTau2(rows, method);
    const fit = engine.fitNMA(rows, undefined, tau2);
    const splits = new Map(engine.nodeSplit(rows, undefined, tau2).map(s => [s.comparison, s]));
    const g = engine.dbt(rows, tau2);
    const nStudies = new Set(rows.map(r => r.study)).size;
    // df rule for the prediction interval (selectable; default k - 2 is unchanged): 'k-2', 'k-1', or 'z' (normal quantile).
    const piDfRule = opts.piDfRule || 'k-2';
    if (['k-2', 'k-1', 'z'].indexOf(piDfRule) < 0) throw new Error('piDfRule must be k-2, k-1 or z');
    const piDf = opts.piDf != null ? opts.piDf : piDfRule === 'k-1' ? nStudies - 1 : piDfRule === 'z' ? Infinity : nStudies - 2;
    const tq = tau2 > 0 ? (piDfRule === 'z' && opts.piDf == null ? engine.Z975 : piDf >= 1 ? qt(0.975, piDf) : NaN) : NaN;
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
      if (hasDirect && split) {
        incoh = rateIncoherence(split.p, 'side', opts.thresholds, {
          direct: { lower: split.direct.mean - z * split.direct.se, upper: split.direct.mean + z * split.direct.se },
          indirect: { lower: split.indirect.mean - z * split.indirect.se, upper: split.indirect.mean + z * split.indirect.se }, range });
      } else {
        incoh = rateIncoherence(g.p, 'global', opts.thresholds);
        if (hasDirect && !split) incoh.reason = 'No indirect evidence to split against; using the global test. ' + incoh.reason;
        if (!hasDirect) incoh.reason = 'No direct evidence; ' + incoh.reason;
      }
      const het = rateHeterogeneity(ci, pi, range, c.est);
      if (piNote && het.rating) het.reason += piNote;
      out.push({
        key: engine.comparisonLabel(a, b), a, b, evidence: hasDirect ? (split ? 'mixed' : 'direct only') : 'indirect only',
        est: c.est, se: c.se, ci, pi,
        imprecision: rateImprecision(ci, range, c.est), heterogeneity: het, incoherence: incoh
      });
    }
    return { comparisons: out, tau2, tauMethod: method, nStudies, piDf, piDfRule, tq, range, global: { Q: g.Q, df: g.df, p: g.p }, unverified: UNVERIFIED };
  }

  return { compute, zonesOf, crossings, rateImprecision, rateHeterogeneity, rateIncoherence, qt, ptCdf, LEVEL_TEXT, UNVERIFIED, DEFAULT_THRESHOLDS };
});
