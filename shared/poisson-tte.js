/* Poisson approximation for common-effect meta-analysis of aggregate time-to-event data.
 * Method: White IR, Turner RM, Riley RD, Fisher DJ. A Poisson approximation for meta-analysis of aggregate time-to-event data.
 *   Res Synth Methods 2026, doi:10.1017/rsm.2026.10139 (CC BY 4.0). Implemented from the paper's text (section 3), NOT from the
 *   authors' Stata code (UCL/metafish, GPL-3.0), which was not read.
 * Each study gives log rate (hazard) ratio b, its SE s, and the event counts d1 (treatment) and d0 (control). Pseudo person-time
 *   p0 = 1, p1 = d1/d0 * exp(-b); optional weight w = (1/d1 + 1/d0)/s^2. A Poisson model with a study intercept is fitted; conditional on the
 *   study total this is a binomial model with logit(pi_i) = log(p1_i/p0_i) + beta, solved here by Newton-Raphson (the same ML estimate).
 * Single-zero studies (one arm has 0 events) need person-time per arm (p1, p0) instead of b, s, and weight 1. Double-zero studies are dropped.
 * In R the same fit is glm(d ~ treat + study + offset(log(p)), poisson, weights = w) on the pseudo-data.
 * Only the common-effect model is implemented; the random-effects Poisson (ML, centred treatment) is not.
 * Not a claim of better accuracy than the normal approximation in every setting: see validation/poisson-tte/RESULTS.md.
 */
(function (global) {
  'use strict';
  function zq(p) { let lo = -10, hi = 10; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (0.5 * (1 + erf(m / Math.SQRT2)) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  // erf to about 1e-14 (Taylor series below 2.5, continued fraction of erfc above). The 1.5e-7 polynomial used before moved the
  // normal quantile in the 7th digit (1.9599628 for 1.9599640), which showed in the limits printed to 9 decimals.
  function erf(x) { const a = Math.abs(x); if (a < 2.5) { let s = a, t = a; for (let n = 1; n < 300; n++) { t *= -a * a / n; const d = t / (2 * n + 1); s += d; if (Math.abs(d) < 1e-17 * Math.abs(s)) break; } return Math.sign(x) * 1.1283791670955126 * s; } let f = 0; for (let k = 80; k >= 1; k--) f = (k / 2) / (a + f); return Math.sign(x) * (1 - Math.exp(-a * a) / (1.7724538509055159 * (a + f))); }
  function prep(studies, weighted) {
    if (!Array.isArray(studies) || studies.length < 2) throw new RangeError('poissonTTE: need at least 2 studies');
    const rows = [];
    studies.forEach((s, i) => {
      const d1 = s.d1, d0 = s.d0;
      if (!Number.isInteger(d1) || !Number.isInteger(d0) || d1 < 0 || d0 < 0) throw new RangeError('poissonTTE: study ' + (i + 1) + ': event counts must be non-negative integers');
      if (d1 === 0 && d0 === 0) return; // double zero: no information, excluded
      let off, w = 1;
      if (d1 === 0 || d0 === 0) {
        if (!(s.p1 > 0) || !(s.p0 > 0)) throw new RangeError('poissonTTE: study ' + (i + 1) + ' has a zero arm: give person-time p1 and p0');
        off = Math.log(s.p1 / s.p0);
      } else {
        if (!Number.isFinite(s.b)) throw new RangeError('poissonTTE: study ' + (i + 1) + ': need a finite log ratio b');
        off = Math.log(d1 / d0) - s.b; // log(p1/p0) with p0 = 1
        if (weighted) { if (!(s.se > 0)) throw new RangeError('poissonTTE: study ' + (i + 1) + ': weighted fit needs se > 0'); w = (1 / d1 + 1 / d0) / (s.se * s.se); }
      }
      rows.push({ d1, d: d1 + d0, off, w });
    });
    if (rows.length < 1) throw new RangeError('poissonTTE: no study with events');
    return rows;
  }
  function poissonTTE(studies, opts) {
    opts = opts || {};
    const level = opts.level || 0.95, rows = prep(studies, !!opts.weighted);
    // With no event in one arm over all studies the likelihood has no maximum: refuse instead of printing where the search stopped.
    if (!rows.some(r => r.d1 > 0) || !rows.some(r => r.d1 < r.d)) throw new RangeError('poissonTTE: one arm has no events in any study; the log ratio cannot be estimated');
    let beta = 0, I = 0, done = false;
    for (let it = 0; it < 1000 && !done; it++) {
      let U = 0; I = 0;
      for (const r of rows) { const pi = 1 / (1 + Math.exp(-(r.off + beta))); U += r.w * (r.d1 - r.d * pi); I += r.w * r.d * pi * (1 - pi); }
      // Steps of at most 1: the log likelihood is concave, so this reaches the maximum from any start.
      const step = Math.max(-1, Math.min(1, U / I)); beta += step; done = Math.abs(step) < 1e-12 * (1 + Math.abs(beta));
    }
    if (!done || !Number.isFinite(beta)) throw new RangeError('poissonTTE: the fit did not converge');
    const se = 1 / Math.sqrt(I), z = zq(1 - (1 - level) / 2);
    return { est: beta, se, lo: beta - z * se, hi: beta + z * se, k: rows.length, weighted: !!opts.weighted };
  }
  // Normal approximation (inverse variance, common effect) on the same inputs, for comparison (studies without b and se are left out: see k); and the H diagnostic of section 2.3.
  function normalCommon(studies, level) {
    level = level || 0.95; let sw = 0, sb = 0, k = 0;
    for (const s of studies) { if (!(s.se > 0) || !Number.isFinite(s.b)) continue; const w = 1 / (s.se * s.se); sw += w; sb += w * s.b; k++; }
    if (!k) throw new RangeError('normalCommon: no study with a log ratio and se > 0');
    const est = sb / sw, se = 1 / Math.sqrt(sw), z = zq(1 - (1 - level) / 2);
    return { est, se, lo: est - z * se, hi: est + z * se, k };
  }
  function hDiagnostic(studies, weighted) {
    const ss = studies.filter(s => Number.isFinite(s.b) && s.se > 0), pooled = normalCommon(ss).est; let n = 0, d = 0;
    for (const s of ss) { const w = weighted ? 1 / (s.se * s.se) : 1; n += w * (s.b - pooled) ** 2; d += w; }
    return Math.sqrt(n / d);
  }
  const api = { poissonTTE, normalCommon, hDiagnostic };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmPoissonTTE = api;
})(typeof window !== 'undefined' ? window : globalThis);
