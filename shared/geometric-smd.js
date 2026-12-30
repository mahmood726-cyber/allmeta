/* Geometric standardized mean difference for unequal variances: delta_w = (mu1-mu0) / (sigma1^w * sigma0^(1-w)).
 * Method: Shi J, Zhang X, Lin L, Kwan HY, Tong T. Geometric standardized mean difference and its application to meta-analysis.
 *   arXiv:2506.03639 (2025). Independent implementation from the paper's printed formulas (13), (16), (17), (18), (19); authors' code not read.
 *   Cohen type  d_w = (m1-m0) / (S1^w S0^(1-w)); SE from (16) (uses n-1); Hedges type g_w = d_w * B(n1-1,w) * B(n0-1,1-w),
 *   B(v,w) = (2/v)^(w/2) Gamma(v/2)/Gamma((v-w)/2) (exact) or 1-(2+w)w/(4v-1) (approx). CI is normal, as in (18).
 * Pooling here is plain inverse-variance fixed-effect and DerSimonian-Laird random-effects on the per-study values; the paper's own
 * pooling in its example is a robust-variance model, so pooled numbers are not claimed to match it.
 * w = 0.5 is the paper's example setting. Choose w from domain knowledge; w = 1 or 0 gives Glass' delta of the case or control group.
 */
(function (global) {
  'use strict';
  function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (let j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function zq(p) { let lo = -10, hi = 10; const phi = (x) => 0.5 * (1 + erf(x / Math.SQRT2)); for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  function erf(x) { const s = Math.sign(x); x = Math.abs(x); let sum = x, term = x; for (let n = 1; n < 80; n++) { term *= -x * x / n; sum += term / (2 * n + 1); if (Math.abs(term) < 1e-17) break; } if (x > 4) return s; return s * 2 / Math.sqrt(Math.PI) * sum; }
  function B(v, w, approx) { if (w === 0) return 1; return approx ? 1 - (2 + w) * w / (4 * v - 1) : Math.pow(2 / v, w / 2) * Math.exp(lgamma(v / 2) - lgamma((v - w) / 2)); }
  function one(s, w, o) {
    const { m1, m0, s1, s0, n1, n0 } = s;
    if (![m1, m0, s1, s0, n1, n0].every(Number.isFinite) || !(s1 > 0) || !(s0 > 0) || !(n1 > 3) || !(n0 > 3)) throw new RangeError('geometricSMD: each study needs finite m1,m0, sd>0 in both arms and n>3 in both arms');
    const d = (m1 - m0) / (Math.pow(s1, w) * Math.pow(s0, 1 - w));
    const a = n1 - 1, b = n0 - 1;
    const seD = Math.sqrt(d * d / 2 * (w * w / a + (1 - w) * (1 - w) / b) + (a * Math.pow(s0 * s0 / (s1 * s1), w) + b * Math.pow(s1 * s1 / (s0 * s0), 1 - w)) / (a * b));
    const c = B(a, w, o.approx) * B(b, 1 - w, o.approx);
    const g = d * c, se = seD * c, z = zq(1 - (1 - o.level) / 2);
    return { d, seD, g, se, lo: g - z * se, hi: g + z * se };
  }
  function geometricSMD(studies, opts) {
    const o = Object.assign({ w: 0.5, level: 0.95, approx: false }, opts || {});
    if (!(o.w >= 0 && o.w <= 1)) throw new RangeError('geometricSMD: w must be in [0,1]');
    if (!(o.level > 0 && o.level < 1)) throw new RangeError('geometricSMD: level must be between 0 and 1, such as 0.95');
    if (!Array.isArray(studies) || studies.length < 1) throw new RangeError('geometricSMD: need at least one study');
    const per = studies.map((s) => one(s, o.w, o));
    let pooled = null;
    if (per.length >= 2) {
      const z = zq(1 - (1 - o.level) / 2), wi = per.map((p) => 1 / (p.se * p.se)), sw = wi.reduce((x, y) => x + y, 0);
      const fe = per.reduce((x, p, i) => x + wi[i] * p.g, 0) / sw, Q = per.reduce((x, p, i) => x + wi[i] * (p.g - fe) * (p.g - fe), 0);
      const tau2 = Math.max(0, (Q - (per.length - 1)) / (sw - wi.reduce((x, y) => x + y * y, 0) / sw));
      const wr = per.map((p) => 1 / (p.se * p.se + tau2)), swr = wr.reduce((x, y) => x + y, 0), re = per.reduce((x, p, i) => x + wr[i] * p.g, 0) / swr, sr = Math.sqrt(1 / swr);
      pooled = { fixed: { est: fe, se: Math.sqrt(1 / sw), lo: fe - z / Math.sqrt(sw), hi: fe + z / Math.sqrt(sw) }, random: { est: re, se: sr, lo: re - z * sr, hi: re + z * sr, tau2 }, Q };
    }
    return { w: o.w, studies: per, pooled, note: 'Per-study intervals are normal-theory (paper eq 18). Pooling is plain inverse variance, not the paper robust-variance model. Choose w from domain knowledge.' };
  }
  const api = { geometricSMD, biasFactor: B };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmGeometricSMD = api;
})(typeof window !== 'undefined' ? window : globalThis);
