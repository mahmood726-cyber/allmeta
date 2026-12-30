/* Bartlett-corrected likelihood-ratio test and confidence interval for the mean in Gaussian random-effects meta-analysis.
 * Method: Michael H. Bartlett adjustment for Gaussian random effects meta-analysis. arXiv:2606.14837 (2026), Proposition 1.
 *   Model Y_i | s_i^2 ~ N(mu, tau^2 + s_i^2), the likelihood-ratio approach of Hardy and Thompson (1996). W = LR statistic for mu = mu0,
 *   corrected statistic W/c with c = 1 + 2*sum(w^3)/(sum(w)*sum(w^2)) - sum(w^2)/(2*sum(w)^2),
 *   w_i = 1/(s_i^2 + tau2_hat_restricted), reference chi-square with 1 df (tau2_hat_restricted maximises the likelihood at mu = mu0). The paper corrects the formula of Noma (2011, Stat Med 30:3304),
 *   which omitted one of three terms.
 * Implemented from the paper's formula. The paper is a 3-page note without a data example; checks are the printed limit
 *   c -> 1 + 3/(2n) when all s_i^2 -> 0, and simulation of the level (validation/bartlett-lrt/RESULTS.md).
 * R: no package found that implements this corrected adjustment (metaLik implements a different higher-order likelihood method); Noma's
 *   2011 code implements the earlier formula. Not an R-check of every package.
 */
(function (global) {
  'use strict';
  function erfc(x) { const z = Math.abs(x), t = 1 / (1 + 0.5 * z); const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x >= 0 ? r : 2 - r; }
  const chi1Sf = (x) => x <= 0 ? 1 : erfc(Math.sqrt(x / 2));
  function chi1Quantile(p) { let lo = 0, hi = 100; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (1 - chi1Sf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  function check(y, s2) {
    if (!Array.isArray(y) || !Array.isArray(s2) || y.length !== s2.length || y.length < 3) throw new RangeError('bartlettLRT: need at least 3 studies and equal-length y and s2');
    for (let i = 0; i < y.length; i++) if (!Number.isFinite(y[i]) || !(s2[i] > 0) || !Number.isFinite(s2[i])) throw new RangeError('bartlettLRT: finite estimates and positive variances required');
  }
  // log-likelihood at (mu, tau2)
  function ll(y, s2, mu, t2) { let l = 0; for (let i = 0; i < y.length; i++) { const v = s2[i] + t2; l -= 0.5 * Math.log(2 * Math.PI * v) + 0.5 * (y[i] - mu) ** 2 / v; } return l; }
  // maximise over tau2 >= 0 for a fixed mu by golden section on a wide bracket; for the unrestricted fit alternate mu (GLS) and tau2
  function tau2ForMu(y, s2, mu) {
    const f = (t2) => -ll(y, s2, mu, t2);
    let hi = 10 * (Math.max(...y.map(v => (v - mu) ** 2)) + Math.max(...s2)) + 1, lo = 0, g = (Math.sqrt(5) - 1) / 2, c = hi - g * (hi - lo), d = lo + g * (hi - lo), fc = f(c), fd = f(d);
    for (let i = 0; i < 200; i++) { if (fc < fd) { hi = d; d = c; fd = fc; c = hi - g * (hi - lo); fc = f(c); } else { lo = c; c = d; fc = fd; d = lo + g * (hi - lo); fd = f(d); } }
    const t2 = (lo + hi) / 2; return f(0) <= f(t2) ? 0 : t2;
  }
  function mle(y, s2) {
    let mu = y.reduce((a, b) => a + b, 0) / y.length, t2 = 0;
    for (let it = 0; it < 500; it++) { t2 = tau2ForMu(y, s2, mu); let sw = 0, sy = 0; for (let i = 0; i < y.length; i++) { const w = 1 / (s2[i] + t2); sw += w; sy += w * y[i]; } const mn = sy / sw; if (Math.abs(mn - mu) < 1e-13) { mu = mn; break; } mu = mn; }
    t2 = tau2ForMu(y, s2, mu); return { mu, tau2: t2, ll: ll(y, s2, mu, t2) };
  }
  // the correction factor c of Proposition 1, at the restricted tau2
  function bartlettC(s2, t2) {
    let S1 = 0, S2 = 0, S3 = 0; for (const v of s2) { const w = 1 / (v + t2); S1 += w; S2 += w * w; S3 += w * w * w; }
    return 1 + 2 * S3 / (S1 * S2) - S2 / (2 * S1 * S1);
  }
  function lrStat(y, s2, mu0, full) { const t2R = tau2ForMu(y, s2, mu0), W = Math.max(0, 2 * (full.ll - ll(y, s2, mu0, t2R))), c = bartlettC(s2, t2R); return { W, c, t2R, Wc: W / c }; }
  // opts: mu0 (default 0), level (default 0.95). Returns the MLE, both p-values and both intervals (by inversion).
  function bartlettLRT(y, s2, opts) {
    opts = opts || {}; check(y, s2);
    const mu0 = opts.mu0 === undefined ? 0 : opts.mu0, level = opts.level || 0.95, full = mle(y, s2), r = lrStat(y, s2, mu0, full), q = chi1Quantile(level);
    const limit = (corrected, dir) => { // find mu with stat = q, going out from the MLE
      const f = (mu) => { const a = lrStat(y, s2, mu, full); return (corrected ? a.Wc : a.W) - q; };
      let step = Math.sqrt(Math.max(...s2) + full.tau2) + 1e-6, hi = full.mu + dir * step; for (let i = 0; i < 60 && f(hi) < 0; i++) { step *= 2; hi = full.mu + dir * step; }
      let a = full.mu, b = hi; for (let i = 0; i < 100; i++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; } return (a + b) / 2;
    };
    return { mu: full.mu, tau2: full.tau2, W: r.W, c: r.c, pLR: chi1Sf(r.W), pBartlett: chi1Sf(r.Wc), ciLR: [limit(false, -1), limit(false, 1)], ciBartlett: [limit(true, -1), limit(true, 1)], level };
  }
  const api = { bartlettLRT, _bartlettC: bartlettC, _chi1Sf: chi1Sf, _mle: mle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmBartlettLRT = api;
})(typeof window !== 'undefined' ? window : globalThis);
