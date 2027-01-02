/* Common-beta beta-binomial model for meta-analysis of rare events that respects randomisation (and the version that ignores it).
 * Method: Mathes T, Schulz M, Kuss O. A beta-binomial model respecting randomization and its comparison to the standard beta-binomial
 *   model that ignores randomization for the meta-analysis of rare events. arXiv:2606.27971 (2026, CC BY 4.0), Table 1 log-likelihoods.
 * Each study is a four-fold table (events yT of nT treated, yC of nC controls). Parameters: b0 = log(beta) (common to all studies and arms),
 *   b1 so that alpha_C = exp(b0 + b1), and theta = log(alpha_T / alpha_C) = the log odds ratio. "Respect" conditions on the total count of
 *   each study (one likelihood term per study joining both arms); "ignor" conditions on nT and nC separately. Zero cells need no correction.
 * USE ONLY WITH (NEARLY) EQUAL ARMS. "Respect" conditions on nT + nC only, so the split between the arms counts as data: with 2:1 allocation and
 *   exactly the same risk in both arms it gives an odds ratio near 1.4, not 1 (the test file shows it). The paper advises against the "ignor"
 *   version with unequal arms; that version gives 1 in the same case. `unequalArms` is true when any study has arms differing by more than 10%.
 * Implemented from the paper's likelihood (Table 1); the authors' SAS code (PROC COUNTREG) was not used. Maximum likelihood by Nelder-Mead
 *   with several starts; the likelihood can be flat as beta -> infinity (no overdispersion): b0 is capped at B0_MAX and `atBoundary` says so.
 * R: the same model is a fixed-effects negative-binomial panel regression, which the paper says econometric packages (plm/pglm) fit; no
 *   meta-analysis package was found that wraps it. Not an R-check of every package.
 */
(function (global) {
  'use strict';
  const B0_MAX = 18;
  function lgam(x) { if (x < 8) { let s = 0; while (x < 8) { s += Math.log(x); x += 1; } return lgam(x) - s; } return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3) + 1 / (1260 * x ** 5) - 1 / (1680 * x ** 7); }
  function zq(p) { let lo = -10, hi = 10; const erf = (x) => { const a = Math.abs(x); if (a < 2.5) { let s = a, t = a; for (let n = 1; n < 300; n++) { t *= -a * a / n; const d = t / (2 * n + 1); s += d; if (Math.abs(d) < 1e-17 * Math.abs(s)) break; } return Math.sign(x) * 1.1283791670955126 * s; } let f = 0; for (let k = 80; k >= 1; k--) f = (k / 2) / (a + f); return Math.sign(x) * (1 - Math.exp(-a * a) / (1.7724538509055159 * (a + f))); }; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (0.5 * (1 + erf(m / Math.SQRT2)) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  function check(studies) {
    if (!Array.isArray(studies) || studies.length < 2) throw new RangeError('bbRandomisation: need at least 2 studies');
    for (const s of studies) for (const k of ['nT', 'nC', 'yT', 'yC']) if (!Number.isInteger(s[k]) || s[k] < 0) throw new RangeError('bbRandomisation: nT, nC, yT, yC must be non-negative integers');
    for (const s of studies) if (s.yT > s.nT || s.yC > s.nC || s.nT < 1 || s.nC < 1) throw new RangeError('bbRandomisation: events cannot exceed the number of participants');
    const tot = (k) => studies.reduce((x, s) => x + s[k], 0);
    if (!tot('yT') || !tot('yC')) throw new RangeError('bbRandomisation: no events in one arm across all studies, so the odds ratio has no finite estimate');
  }
  function ll(p, data, respect) {
    const beta = Math.exp(p[0]), aC = Math.exp(p[0] + p[1]), aT = Math.exp(p[0] + p[1] + p[2]); let l = 0;
    for (const s of data) {
      const nT = s.nT, nC = s.nC, yT = s.yT, yC = s.yC;
      const common = lgam(yC + aC) + lgam(nC - yC + beta) + lgam(yT + aT) + lgam(nT - yT + beta) - lgam(aC) - 2 * lgam(beta) - lgam(aT) - lgam(yC + 1) - lgam(nC - yC + 1) - lgam(yT + 1) - lgam(nT - yT + 1);
      if (respect) l += lgam(nC + nT + 1) + lgam(aC + aT + 2 * beta) - lgam(aC + aT + 2 * beta + nC + nT) + common;
      else l += lgam(nC + 1) + lgam(nT + 1) + lgam(aC + beta) + lgam(aT + beta) - lgam(nC + aC + beta) - lgam(nT + aT + beta) + common;
    }
    return l;
  }
  function nelder(f, x0, step) {
    const n = x0.length; let S = [x0.slice()]; for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += step; S.push(x); } let F = S.map(f);
    for (let it = 0; it < 3000; it++) {
      const o = F.map((_, i) => i).sort((a, b) => F[a] - F[b]); S = o.map(i => S[i]); F = o.map(i => F[i]);
      if (it > 40 && Math.abs(F[n] - F[0]) < 1e-12) break;
      const c = S[0].map((_, j) => S.slice(0, n).reduce((s, x) => s + x[j], 0) / n), t = (k) => c.map((v, j) => v + k * (S[n][j] - v)), r = t(-1), fr = f(r);
      if (fr < F[0]) { const e = t(-2), fe = f(e); if (fe < fr) { S[n] = e; F[n] = fe; } else { S[n] = r; F[n] = fr; } }
      else if (fr < F[n - 1]) { S[n] = r; F[n] = fr; }
      else { const k = fr < F[n] ? t(-0.5) : t(0.5), fk = f(k); if (fk < Math.min(fr, F[n])) { S[n] = k; F[n] = fk; } else for (let i = 1; i <= n; i++) { S[i] = S[0].map((v, j) => v + 0.5 * (S[i][j] - v)); F[i] = f(S[i]); } }
    }
    return { x: S[0], f: F[0] };
  }
  const pen = (p) => (p[0] > B0_MAX ? 1e6 * (p[0] - B0_MAX) : 0);
  function fitFull(data, respect, theta0, starts) { // theta0 undefined: free theta; else fixed
    const free = theta0 === undefined; let best = null;
    for (const s of (starts || [[0, -3], [2, -4], [5, -4], [10, -4], [-1, -1], [B0_MAX - 1, -4]])) {
      const f = free ? (q) => -ll([q[0], q[1], q[2]], data, respect) + pen(q) : (q) => -ll([q[0], q[1], theta0], data, respect) + pen(q);
      const r = nelder(f, free ? [s[0], s[1], 0] : s, 0.7); if (!best || r.f < best.f) best = r;
    }
    return { b0: best.x[0], b1: best.x[1], theta: free ? best.x[2] : theta0, ll: -best.f + (free ? pen(best.x) : pen(best.x)) };
  }
  function bbRandomisation(studies, opts) {
    opts = opts || {}; check(studies);
    const respect = opts.respect !== false, level = opts.level || 0.95, q = Math.pow(zq(1 - (1 - level) / 2), 2) / 2;
    const full = fitFull(studies, respect), llmax = ll([full.b0, full.b1, full.theta], studies, respect);
    const lim = (dir) => { let warm = [full.b0, full.b1]; const g = (th) => { const r = fitFull(studies, respect, th, [[warm[0], warm[1]], [B0_MAX - 1, -4]]); warm = [r.b0, r.b1]; return llmax - r.ll - q; }; let step = 0.5, hi = full.theta + dir * step; for (let i = 0; i < 40 && g(hi) < 0; i++) { step *= 2; hi = full.theta + dir * step; if (Math.abs(step) > 60) return dir * Infinity; } let a = full.theta, b = hi; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (g(m) < 0) a = m; else b = m; } return (a + b) / 2; };
    return { logOR: full.theta, or: Math.exp(full.theta), ci: opts.ci === false ? null : [lim(-1), lim(1)], loglik: llmax, b0: full.b0, b1: full.b1, atBoundary: full.b0 > B0_MAX - 0.5, unequalArms: studies.some((s) => Math.max(s.nT, s.nC) > 1.1 * Math.min(s.nT, s.nC)), respect, k: studies.length, level };
  }
  const api = { bbRandomisation, _ll: ll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmBbRandomisation = api;
})(typeof window !== 'undefined' ? window : globalThis);
