/* SPDX-License-Identifier: GPL-2.0-only
 * Ported in part or in full from: EValue 4.1.4 (GPL-2 only).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* Page-local opt-in calculations. Existing shared engine contracts stay unchanged. */
(function (root) {
  'use strict';
  function finite(name, value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(name + '=' + value + ': expected a finite number');
    return value;
  }
  function ratio(measure, a) {
    const est = finite('est', a.est), tv = a.true == null ? 1 : finite('true', a.true);
    const lo = a.lo == null ? null : finite('lo', a.lo), hi = a.hi == null ? null : finite('hi', a.hi);
    for (const [k,v] of Object.entries({est, true:tv})) if (v < 0) throw new RangeError(k+'='+v+': cannot be negative');
    if (lo != null && lo > est) throw new RangeError('lo='+lo+': exceeds est='+est);
    if (hi != null && hi < est) throw new RangeError('hi='+hi+': below est='+est);
    function rr(x) {
      if (x == null) return null;
      if (measure === 'RR' || a.rare) return x;
      if (measure === 'OR') return Math.sqrt(x);
      return -Math.expm1(-Math.LN2*Math.sqrt(x)) / -Math.expm1(-Math.LN2/Math.sqrt(x));
    }
    const r = rr(est), t = rr(tv), l = rr(lo), h = rr(hi);
    function e(x) { if (x == null) return null; const q = Math.max(x/t,t/x); return q + Math.sqrt(q)*Math.sqrt(q-1); }
    let lower = null, upper = null;
    if (lo != null || hi != null) {
      if (r === t) lower = 1;
      else if (r > t && l != null) lower = l <= t ? 1 : e(l);
      else if (r < t && h != null) upper = h >= t ? 1 : e(h);
    }
    return {point:e(r),lower,upper};
  }
  const base = typeof module !== "undefined" && module.exports ? require("../shared/evalue.js") : root.AlmEValue;
  const stats = typeof module !== "undefined" && module.exports ? require("../shared/stats-qt.js") : root.AlmStats;
  // Page-local extension of the existing RD engine; shared code remains unchanged.
  function seqLength(from, to, by) {
    var del = to - from;
    if (Math.abs(del) / Math.max(Math.abs(to), Math.abs(from)) < 100 * 2.220446049250313e-16) return 1;
    return Math.floor(del / by + 1e-10) + 1;
  }

  // Port of EValue::evalues.RD (Ding & VanderWeele 2016) for a 2x2 table:
  // n11 exposed with the outcome, n10 exposed without, n01 unexposed with,
  // n00 unexposed without. The lower-limit E-value uses EValue's own grid
  // search (grid 1e-4, alpha 0.05), so it reproduces EValue's value exactly.
  function eValuesRD(n11, n10, n01, n00, opts) {
    opts = opts || {};
    var tv = opts["true"] == null ? 0 : opts["true"], grid = opts.grid == null ? 1e-4 : opts.grid;
    var alpha = opts.alpha == null ? 0.05 : finite("alpha", opts.alpha);
    if (alpha < 0 || alpha > 2) throw new RangeError('alpha='+alpha+': normal quantile is undefined, as in EValue');
    var Z = stats.qnorm(1 - alpha / 2);
    [n11, n10, n01, n00].forEach(function (n) { if (!Number.isFinite(n)) throw new RangeError("All four cell counts are required."); });
    if (n11 < 0 || n10 < 0 || n01 < 0 || n00 < 0) throw new RangeError("Negative cell counts are impossible.");
    if (!Number.isFinite(tv)) throw new RangeError("True value must be a finite number.");
    var N = n10 + n11 + n01 + n00, N1 = n10 + n11, N0 = n00 + n01;
    if (!(N1 > 0 && N0 > 0)) throw new RangeError("Both exposure groups need at least one participant.");
    var f = N1 / N, p1 = n11 / N1, p0 = n01 / N0;
    if (p1 < p0) throw new RangeError("RD < 0: relabel the exposure so that the risk difference is positive (as EValue requires).");
    var se1 = Math.sqrt(p1 * (1 - p1) / N1), se0 = Math.sqrt(p0 * (1 - p0) / N0);
    var s2f = f * (1 - f) / N, s2p1 = se1 * se1, s2p0 = se0 * se0;
    var diff = p0 * (1 - f) - p1 * f;
    var estBF = (Math.sqrt((tv + diff) * (tv + diff) + 4 * p1 * p0 * f * (1 - f)) - (tv + diff)) / (2 * p0 * f);
    var estE = base.threshold(estBF);
    if (p1 - p0 <= tv) throw new RangeError("For a risk difference the true value must be below the estimate.");
    var half = Z * Math.sqrt(s2p1 + s2p0), lowerCI = p1 - p0 - half;
    var out = { rd: p1 - p0, rdLo: lowerCI, rdHi: p1 - p0 + half, biasFactor: estBF,
      point: estE, ci: 1, rr: { point: estBF, lo: null, hi: null } };
    if (lowerCI <= tv) return out;
    if (!Number.isFinite(estBF)) { out.ci = null; return out; }
    // grid is consulted only here, as in EValue (which returns lower.Evalue = 1 above without
    // ever reaching seq). R's seq(1, est.BF, grid) checks, in seq.default's order:
    var steps = (estBF - 1) / grid;
    if (!(steps === steps && Math.abs(steps) !== Infinity) && !(grid === 0 && estBF === 1))
      throw new RangeError("invalid '(to - from)/by' in seq(): the grid step must be a positive number (EValue's evalues.RD grid argument).");
    if (steps < 0) throw new RangeError("wrong sign in 'by' argument of seq(): the grid step must be positive (EValue's evalues.RD grid argument).");
    var maxGrid = opts.maxGrid == null ? 5e7 : opts.maxGrid;
    if ((estBF - 1) / grid > 2147483647) throw new RangeError("'by' argument is much too small (as R's seq() reports): the bias factor is too large for EValue's grid search.");
    var n = seqLength(1, estBF, grid), found = null;
    if (n > maxGrid) throw new RangeError("the grid search would need " + n + " steps (bias factor " + estBF.toPrecision(6) + "); this browser page stops at " + maxGrid + ". Use EValue::evalues.RD in R.");
    for (var i = 0; i < n; i++) {
      var bf = Math.min(1 + i * grid, estBF);   // grid = +-Infinity: 0 * Inf is NaN, as in R -> lower.Evalue NA
      if (bf !== bf) break;
      var rdS = p1 - p0 * bf, fS = f + (1 - f) / bf, a = 1 - 1 / bf;
      var low = rdS * fS - Z * Math.sqrt((s2p1 + s2p0 * (bf * bf)) * (fS * fS) + (rdS * rdS) * (a * a) * s2f);
      if (low <= tv) { found = bf; break; }
    }
    out.ci = base.threshold(found);
    return out;
  }

  function calculate(fun, args) {
    if (fun === 'twoXtwoRR') {
      const [a,b,c,d] = ['n11','n10','n01','n00'].map(k => finite(k,args[k]));
      const alpha = args.alpha == null ? .05 : finite('alpha',args.alpha);
      const rr = (a/(a+b))/(c/(c+d));
      const z = alpha < 0 || alpha > 2 ? NaN : stats.qnorm(1-alpha/2);
      const half = z*Math.sqrt(1/a-1/(a+b)+1/c-1/(c+d));
      // R returns point, upper, lower in this order, including NaN/Infinity.
      return [rr,Math.exp(Math.log(rr)+half),Math.exp(Math.log(rr)-half)];
    }
    if (/^evalues\.(RR|OR|HR)$/.test(fun)) return ratio(fun.split('.')[1],args);
    if (fun === 'evalues.RD') {
      const counts = ['n11','n10','n01','n00'].map(k => finite(k,args[k]));
      if (counts.some(n => n < 0)) throw new RangeError('n11/n10/n01/n00='+counts.join(',')+': negative counts');
      try {
        const r = eValuesRD(...counts, args);
        return {'est.Evalue':r.point, 'lower.Evalue':r.ci};
      } catch (e) { throw new RangeError('RD row '+JSON.stringify(args)+': '+e.message); }
    }
    throw new RangeError('function='+fun+': not supported');
  }
  // Explicit tags survive JSON round trips; JSON.stringify would silently turn
  // NaN and Infinity into null. Keep analyzed inputs beside the result.
  function bundle(fun, args) {
    const result = calculate(fun,args);
    return JSON.parse(JSON.stringify({oracleVersion:'EValue 4.1.4',function:fun,inputs:{...args},result},
      (k,v) => typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));
  }
  const api = {calculate,bundle};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EValueParity = api;
})(typeof window === 'undefined' ? globalThis : window);
