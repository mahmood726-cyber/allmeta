/* ROC / AUC trial-level surrogate validation and the AUC-based surrogate threshold effect (STE).
 * Method: Zhu X, Yu T, Xiao D. An alternative method to validate surrogate endpoints in oncology.
 *   BMC Med Res Methodol 2026;26, doi:10.1186/s12874-026-02846-9 (open access).
 * Per trial: surrogate treatment effect y (oriented so larger = more benefit; for a hazard ratio pass 1 - HR or -log HR) and
 * the final-outcome status d (1 = significant improvement in the final outcome, 0 = otherwise).
 *   AUC = P(Y_D >= Y_notD), ties count 1/2 (Mann-Whitney); 95% CI by DeLong (normal limits, cut at 0 and 1).
 *   STE = Youden-optimal cut-off: the c that maximises sensitivity + specificity - 1, "positive" meaning y >= c.
 *   splitValidation: random split into a computing and a validation half; the STE from the computing half is applied to
 *   the validation half; repeated (1000 times in the paper). Reported as the median with the 2.5 and 97.5 percentiles, which is
 *   what the paper's Table 3 shows (its values are single fractions such as 13/16); the means are returned too.
 * Independent implementation from the paper's description. The parts exist in R (pROC: roc(), ci.auc(), coords(x = "best",
 * best.method = "youden")); no R package was found that names the cut-off an STE or repeats the split. Not compared with pROC yet.
 * The authors' code is on GitHub (not read). DeLong (1988) is the standard non-parametric AUC variance (pROC default), the paper does not name
 * its estimator ("non-parametric ROC analysis"), so CI limits may differ slightly from its software.
 */
(function (global) {
  'use strict';
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function normQ(p) { // Acklam
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    if (p < 0.02425 || p > 1 - 0.02425) { // tails: the central formula is not valid here (a 99% interval needs p = 0.995)
      const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
      const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
      const u = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p))), x = (((((c[0] * u + c[1]) * u + c[2]) * u + c[3]) * u + c[4]) * u + c[5]) / ((((d[0] * u + d[1]) * u + d[2]) * u + d[3]) * u + 1);
      return p < 0.5 ? x : -x;
    }
    const q = p - 0.5, t = q * q; return (((((a[0] * t + a[1]) * t + a[2]) * t + a[3]) * t + a[4]) * t + a[5]) * q / (((((b[0] * t + b[1]) * t + b[2]) * t + b[3]) * t + b[4]) * t + 1);
  }
  function clean(y, d, who) {
    if (y.length !== d.length) throw new RangeError(who + ': y and d must have equal length');
    const Y = [], D = [];
    for (let i = 0; i < y.length; i++) {
      if (y[i] === null || y[i] === undefined || d[i] === null || d[i] === undefined || !isFinite(y[i])) continue; // trials missing either value are dropped
      if (d[i] !== 0 && d[i] !== 1) throw new RangeError(who + ': d must be 0 or 1');
      Y.push(+y[i]); D.push(d[i]);
    }
    return { Y, D };
  }
  function aucDeLong(Y, D, level) {
    const pos = [], neg = [];
    for (let i = 0; i < Y.length; i++) (D[i] === 1 ? pos : neg).push(Y[i]);
    const m = pos.length, n = neg.length;
    if (m < 2 || n < 2) throw new RangeError('rocAuc: need at least 2 trials with d=1 and 2 with d=0');
    const psi = (x, z) => x > z ? 1 : (x === z ? 0.5 : 0);
    const v10 = pos.map((x) => neg.reduce((s, z) => s + psi(x, z), 0) / n);
    const v01 = neg.map((z) => pos.reduce((s, x) => s + psi(x, z), 0) / m);
    const auc = v10.reduce((a, b) => a + b, 0) / m;
    const s10 = v10.reduce((s, v) => s + (v - auc) * (v - auc), 0) / (m - 1), s01 = v01.reduce((s, v) => s + (v - auc) * (v - auc), 0) / (n - 1);
    const se = Math.sqrt(s10 / m + s01 / n), z = normQ(1 - (1 - level) / 2);
    return { auc, se, lo: Math.max(0, auc - z * se), hi: Math.min(1, auc + z * se), intervalUsable: se > 0, nPos: m, nNeg: n };
  }
  // Youden cut-off. rule: 'observed' (the smallest observed y giving the maximum; "positive" = y >= c) or 'midpoint' (between that value and the next lower one).
  function youden(Y, D, rule) {
    const vals = Array.from(new Set(Y)).sort((a, b) => a - b), P = D.filter((x) => x === 1).length, N = D.length - P;
    let best = null;
    for (let k = 0; k < vals.length; k++) {
      const c = vals[k]; let tp = 0, tn = 0;
      for (let i = 0; i < Y.length; i++) { if (Y[i] >= c && D[i] === 1) tp++; if (Y[i] < c && D[i] === 0) tn++; }
      const se = tp / P, sp = tn / N, j = se + sp - 1;
      if (best === null || j > best.j + 1e-12) best = { cutoff: c, se, sp, j, k };
    }
    if (rule === 'midpoint' && best.k > 0) best.cutoff = (vals[best.k] + vals[best.k - 1]) / 2;
    return best;
  }
  function rocAuc(y, d, opts) {
    opts = opts || {}; const level = opts.level || 0.95, { Y, D } = clean(y, d, 'rocAuc');
    const a = aucDeLong(Y, D, level), yd = youden(Y, D, opts.cutoffRule || 'observed');
    // ROC points: (1 - specificity, sensitivity) for every observed cut-off, plus the corner points
    const vals = Array.from(new Set(Y)).sort((p, q) => q - p), P = a.nPos, N = a.nNeg, roc = [[0, 0]];
    for (const c of vals) { let tp = 0, fp = 0; for (let i = 0; i < Y.length; i++) if (Y[i] >= c) { if (D[i] === 1) tp++; else fp++; } roc.push([fp / N, tp / P]); }
    return { n: Y.length, nPos: P, nNeg: N, auc: a.auc, se: a.se, lo: a.lo, hi: a.hi, intervalUsable: a.intervalUsable, ste: yd.cutoff, sensitivity: yd.se, specificity: yd.sp, accuracy: (yd.se * P + yd.sp * N) / Y.length, roc };
  }
  function splitValidation(y, d, opts) {
    opts = opts || {}; const R = opts.R || 1000, frac = opts.fraction || 0.5, r = rng(opts.seed === undefined ? 20261230 : opts.seed), { Y, D } = clean(y, d, 'splitValidation');
    const got = { sensitivity: [], specificity: [], accuracy: [], ste: [] }; let used = 0, idx = Y.map((_, i) => i);
    for (let t = 0; t < R; t++) {
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp; }
      const nc = Math.round(idx.length * frac), comp = idx.slice(0, nc), val = idx.slice(nc);
      const yc = comp.map((i) => Y[i]), dc = comp.map((i) => D[i]);
      if (dc.reduce((a, b) => a + b, 0) < 1 || dc.every((x) => x === 1)) continue;
      const c = youden(yc, dc, opts.cutoffRule || 'observed').cutoff; let tp = 0, tn = 0, p = 0, q = 0;
      for (const i of val) { if (D[i] === 1) { p++; if (Y[i] >= c) tp++; } else { q++; if (Y[i] < c) tn++; } }
      if (!p || !q) continue; got.sensitivity.push(tp / p); got.specificity.push(tn / q); got.accuracy.push((tp + tn) / (p + q)); got.ste.push(c); used++;
    }
    if (!used) throw new RangeError('splitValidation: no split had trials of both kinds in both halves');
    const out = { R: used, interval: {}, mean: {} };
    for (const k of Object.keys(got)) {
      const s = got[k].sort((a, b) => a - b), at = (p) => { const h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (h - i) * (s[Math.min(i + 1, s.length - 1)] - s[i]); };
      out[k] = at(0.5); out.interval[k] = [at(0.025), at(0.975)]; out.mean[k] = s.reduce((a, b) => a + b, 0) / s.length;
    }
    return out;
  }
  const api = { rocAuc, splitValidation, _youden: youden, _aucDeLong: aucDeLong };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmSurrogateRoc = api;
})(typeof window !== 'undefined' ? window : globalThis);
