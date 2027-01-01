/* Full-likelihood (conditional likelihood + marginal empirical likelihood) meta-analysis under a Copas-like selection model.
 * Method: Li M, Liu Y, Li P, Qin J. Empirical likelihood meta analysis with publication bias correction under Copas-like selection model.
 *   arXiv:2507.13615 (2025). Independent implementation from the printed formulas (1)-(9), (11) and the algorithm of Section 2.5; authors' code not read
 *   (none found). Model: theta*_i = theta + tau u_i + s*_i e_i ; Z_i = g1 + g2/s*_i + d_i, corr(e,d) = rho; study published iff Z_i > 0. s is a standard error.
 *   Profile full log-likelihood (paper, Section 2.2):
 *     l(N,a,g) = log C(N,n) + (N-n) log(1-a) + sum{ log Phi(v_i) - 0.5 log(tau^2+s_i^2) - (th_i-theta)^2/(2(tau^2+s_i^2)) } - sum log*[1 + lam{Phi(g1+g2/s_i) - a}],
 *     v_i = {g1 + g2/s_i + rho s_i (th_i-theta)/(tau^2+s_i^2)} / sqrt{1 - rho^2 s_i^2/(tau^2+s_i^2)}; lam solves the EL score equation; log* is Owen's extension with c_n = n.
 *   As in the paper, (g1,g2) are held at their conditional-likelihood maximum. Here that maximum is found by direct multi-start Nelder-Mead on the conditional
 *   log-likelihood, NOT by the EM algorithm of Ning et al. (2017) that the paper uses; the likelihood is very flat in (g1,g2), so results can differ from the paper's.
 *   N is treated as a real number through lgamma (the paper prints integers). Confidence intervals are profile likelihood-ratio intervals with a chi-square(1) cut-off.
 */
(function (global) {
  'use strict';
  function Phi(x) { // Hart (1968) / West (2005) double-precision normal cdf
    const a = Math.abs(x); let c;
    if (a > 37) c = 0;
    else {
      const e = Math.exp(-a * a / 2);
      if (a < 7.07106781186547) {
        let b = 3.52624965998911e-2 * a + 0.700383064443688; b = b * a + 6.37396220353165; b = b * a + 33.912866078383; b = b * a + 112.079291497871; b = b * a + 221.213596169931; b = b * a + 220.206867912376;
        c = e * b; b = 8.83883476483184e-2 * a + 1.75566716318264; b = b * a + 16.064177579207; b = b * a + 86.7807322029461; b = b * a + 296.564248779674; b = b * a + 637.333633378831; b = b * a + 793.826512519948; b = b * a + 440.413735824752; c = c / b;
      } else { let b = a + 0.65; b = a + 4 / b; b = a + 3 / b; b = a + 2 / b; b = a + 1 / b; c = e / b / 2.506628274631; }
    }
    return x > 0 ? 1 - c : c;
  }
  function logPhi(x) { if (x < -30) return -x * x / 2 - Math.log(-x) - 0.9189385332046727; return Math.log(Math.max(Phi(x), 1e-300)); }
  function lgamma(x) { // Lanczos g=7
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; let s = c[0]; const t = x + 7.5; for (let i = 1; i < 9; i++) s += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(s);
  }
  function zq(p) { let lo = -10, hi = 10; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (Phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }

  // Nelder-Mead minimiser with box constraints by clamping.
  function nelderMead(f, x0, lo, hi, opt) {
    opt = opt || {}; const d = x0.length, maxit = opt.maxit || 600, tol = opt.tol || 1e-10, step = opt.step || 0.3;
    const clamp = (x) => x.map((v, i) => Math.min(hi[i], Math.max(lo[i], v)));
    let P = [clamp(x0)];
    for (let i = 0; i < d; i++) { const x = P[0].slice(); x[i] += (x[i] + step > hi[i]) ? -step : step; P.push(clamp(x)); }
    let F = P.map(f);
    for (let it = 0; it < maxit; it++) {
      const idx = F.map((v, i) => i).sort((a, b) => F[a] - F[b]); P = idx.map((i) => P[i]); F = idx.map((i) => F[i]);
      if (Math.abs(F[d] - F[0]) < tol && it > 20) break;
      const cen = new Array(d).fill(0); for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) cen[j] += P[i][j] / d;
      const mk = (t) => clamp(cen.map((c, j) => c + t * (P[d][j] - c)));
      const xr = mk(-1), fr = f(xr);
      if (fr < F[0]) { const xe = mk(-2), fe = f(xe); if (fe < fr) { P[d] = xe; F[d] = fe; } else { P[d] = xr; F[d] = fr; } }
      else if (fr < F[d - 1]) { P[d] = xr; F[d] = fr; }
      else {
        const xc = fr < F[d] ? mk(-0.5) : mk(0.5), fc = f(xc);
        if (fc < Math.min(fr, F[d])) { P[d] = xc; F[d] = fc; }
        else for (let i = 1; i <= d; i++) { P[i] = clamp(P[i].map((v, j) => P[0][j] + 0.5 * (v - P[0][j]))); F[i] = f(P[i]); }
      }
    }
    let b = 0; for (let i = 1; i <= d; i++) if (F[i] < F[b]) b = i;
    return { x: P[b], f: F[b] };
  }
  function goldenMax(f, a, b, it) { const g = 0.6180339887498949; let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d); for (let i = 0; i < (it || 50); i++) { if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } } const x = (a + b) / 2; return { x, f: f(x) }; }

  const RHOMAX = 1 - 1e-6, TAUMAX = 5, THMAX = 30;

  function prep(studies) {
    if (!Array.isArray(studies) || studies.length < 5) throw new RangeError('elCopas: need at least 5 studies');
    const th = [], s = [];
    for (const r of studies) { if (!Number.isFinite(r.theta) || !(r.s > 0) || !Number.isFinite(r.s)) throw new RangeError('elCopas: each study needs finite theta and s > 0 (s is a standard error)'); th.push(r.theta); s.push(r.s); }
    return { th, s, n: th.length };
  }
  // conditional log-likelihood; par = [g1,g2,rho,tau,theta]
  function condLL(D, p) {
    let ll = 0;
    for (let i = 0; i < D.n; i++) {
      const v2 = p[3] * p[3] + D.s[i] * D.s[i], den = Math.sqrt(Math.max(1e-12, 1 - p[2] * p[2] * D.s[i] * D.s[i] / v2));
      const vi = (p[0] + p[1] / D.s[i] + p[2] * D.s[i] * (D.th[i] - p[4]) / v2) / den;
      ll += logPhi(vi) - 0.5 * Math.log(v2) - (D.th[i] - p[4]) ** 2 / (2 * v2) - logPhi(p[0] + p[1] / D.s[i]);
    }
    return ll;
  }
  function condFit(D, o) {
    const lo = [-4, -4, -RHOMAX, 0, -THMAX], hi = [4, 8, RHOMAX, TAUMAX, THMAX];
    const mean = D.th.reduce((a, b) => a + b, 0) / D.n; let best = null;
    const starts = [];
    for (const g1 of [-1, -0.3, 0.5]) for (const g2 of [0.2, 0.8, 1.5]) for (const r of [-0.6, 0.0, 0.6]) starts.push([g1, g2, r, 0.3, mean]);
    for (const x0 of starts) {
      let r = nelderMead((p) => -condLL(D, p), x0, lo, hi, { maxit: 500 });
      r = nelderMead((p) => -condLL(D, p), r.x, lo, hi, { maxit: 500, step: 0.05 });
      if (!best || r.f < best.f) best = r;
    }
    const p = best.x; let N = 0; for (let i = 0; i < D.n; i++) N += 1 / Phi(p[0] + p[1] / D.s[i]);
    return { par: p, ll: -best.f, N };
  }
  // EL profile term: returns -max_lam sum log*(1+lam a_i)  (paper h3 minimised over lam); a_i = Phi_i - alpha
  function elTerm(a, cn) {
    const n = a.length; let amax = 0; for (const v of a) amax = Math.max(amax, Math.abs(v));
    const lstar = (z) => z > 1 / cn ? Math.log(z) : -Math.log(cn) - 1.5 + 2 * z * cn - 0.5 * z * z * cn * cn;
    const dl = (z) => z > 1 / cn ? 1 / z : 2 * cn - z * cn * cn;
    const score = (l) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * dl(1 + l * a[i]); return t; };
    let lo = -1 / amax * 2, hi = 1 / amax * 2, k = 0; while (score(lo) < 0 && k++ < 60) lo *= 2; k = 0; while (score(hi) > 0 && k++ < 60) hi *= 2;
    for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (score(m) > 0) lo = m; else hi = m; }
    const lam = (lo + hi) / 2; let s = 0; for (let i = 0; i < n; i++) s += lstar(1 + lam * a[i]);
    return -s;
  }
  function h1(N, n, alpha) { return lgamma(N + 1) - lgamma(n + 1) - lgamma(N - n + 1) + (N - n) * Math.log(1 - alpha); }
  function h2(D, p) {
    let s = 0;
    for (let i = 0; i < D.n; i++) {
      const v2 = p[3] * p[3] + D.s[i] * D.s[i], den = Math.sqrt(Math.max(1e-12, 1 - p[2] * p[2] * D.s[i] * D.s[i] / v2));
      const vi = (p[0] + p[1] / D.s[i] + p[2] * D.s[i] * (D.th[i] - p[4]) / v2) / den;
      s += logPhi(vi) - 0.5 * Math.log(v2) - (D.th[i] - p[4]) ** 2 / (2 * v2);
    }
    return s;
  }
  function fullLL(D, N, alpha, p) { const a = D.s.map((si) => Phi(p[0] + p[1] / si) - alpha); return h1(N, D.n, alpha) + h2(D, p) + elTerm(a, D.n); }
  function bestN(n, alpha) { const r = goldenMax((N) => h1(N, n, alpha), n, Math.max(n + 5, 4 * n / alpha), 80); return r.x; }

  // maximise the full log-likelihood with gamma12 fixed. fix: {theta, tau, rho, N} optional fixed values.
  function fullMax(D, g12, start, fix) {
    fix = fix || {};
    const Phis = D.s.map((si) => Phi(g12[0] + g12[1] / si)), amin = Math.min(...Phis), amax = Math.max(...Phis);
    const names = ['rho', 'tau', 'theta'], lo = { rho: -RHOMAX, tau: 0, theta: -THMAX }, hi = { rho: RHOMAX, tau: TAUMAX, theta: THMAX };
    const free = names.filter((k) => fix[k] === undefined);
    const build = (x) => { const v = { rho: fix.rho, tau: fix.tau, theta: fix.theta }; free.forEach((k, i) => { v[k] = x[i]; }); return [g12[0], g12[1], v.rho, v.tau, v.theta]; };
    let warm = free.map((k) => start[k]);
    const inner = (alpha) => {
      const Nf = fix.N;
      const h1v = Nf !== undefined ? h1(Nf, D.n, alpha) : null;
      const obj = (x) => { const p = build(x); const a = Phis.map((q) => q - alpha); const hv = h1v !== null ? h1v : h1(bestN(D.n, alpha), D.n, alpha); return -(hv + h2(D, p) + elTerm(a, D.n)); };
      if (!free.length) return { x: [], f: obj([]) };
      const L = free.map((k) => lo[k]), H = free.map((k) => hi[k]);
      let r = nelderMead(obj, warm, L, H, { maxit: 400, step: 0.2 });
      r = nelderMead(obj, r.x, L, H, { maxit: 400, step: 0.03 });
      return r;
    };
    const eps = 1e-4 * (amax - amin), aLo = amin + eps, aHi = amax - eps;
    const grid = []; for (let i = 0; i <= 12; i++) grid.push(aLo + (aHi - aLo) * i / 12);
    const gv = grid.map((a) => -inner(a).f); let bi = 0; gv.forEach((v, i) => { if (v > gv[bi]) bi = i; });
    const g = goldenMax((a) => -inner(a).f, grid[Math.max(0, bi - 1)], grid[Math.min(12, bi + 1)], 40);
    const r = inner(g.x); const p = build(r.x);
    const N = fix.N !== undefined ? fix.N : bestN(D.n, g.x);
    return { ll: -r.f, alpha: g.x, N, rho: p[2], tau: p[3], theta: p[4], par: p };
  }

  function elCopas(studies, opts) {
    const o = Object.assign({ level: 0.95, ci: true, gamma12: null }, opts || {});
    if (!(o.level > 0 && o.level < 1)) throw new RangeError('elCopas: level must be between 0 and 1, such as 0.95');
    const D = prep(studies), cut = zq(1 - (1 - o.level) / 2) ** 2;
    let cl = condFit(D), g12 = [cl.par[0], cl.par[1]];
    if (o.gamma12) { // user-supplied (g1,g2): sensitivity analysis; conditional fit is then the conditional maximum over (rho,tau,theta) at these values
      if (!Array.isArray(o.gamma12) || o.gamma12.length !== 2 || !o.gamma12.every(Number.isFinite)) throw new RangeError('elCopas: gamma12 must be [g1, g2]');
      g12 = o.gamma12.slice(); const lo = [-RHOMAX, 0, -THMAX], hi = [RHOMAX, TAUMAX, THMAX]; let b = null;
      for (const r0 of [-0.6, 0, 0.6]) { const f = (x) => -condLL(D, [g12[0], g12[1], x[0], x[1], x[2]]); let r = nelderMead(f, [r0, 0.3, cl.par[4]], lo, hi, { maxit: 500 }); r = nelderMead(f, r.x, lo, hi, { maxit: 500, step: 0.05 }); if (!b || r.f < b.f) b = r; }
      let N = 0; for (let i = 0; i < D.n; i++) N += 1 / Phi(g12[0] + g12[1] / D.s[i]);
      cl = { par: [g12[0], g12[1], b.x[0], b.x[1], b.x[2]], ll: -b.f, N };
    }
    const fl = fullMax(D, g12, { rho: cl.par[2], tau: cl.par[3], theta: cl.par[4] });
    const out = {
      n: D.n, gamma12: g12,
      conditional: { theta: cl.par[4], tau: cl.par[3], rho: cl.par[2], N: cl.N, logLik: cl.ll },
      full: { theta: fl.theta, tau: fl.tau, rho: fl.rho, alpha: fl.alpha, N: fl.N, logLik: fl.ll },
      note: 'gamma12 is held at the conditional-likelihood maximum (as in the paper); that maximum is found by direct multi-start search, not the paper EM algorithm. N is real-valued.'
    };
    if (o.ci) {
      const start = { rho: fl.rho, tau: fl.tau, theta: fl.theta };
      const prof = { theta: (v) => fullMax(D, g12, start, { theta: v }).ll, tau: (v) => fullMax(D, g12, start, { tau: v }).ll, rho: (v) => fullMax(D, g12, start, { rho: v }).ll, N: (v) => fullMax(D, g12, start, { N: v }).ll };
      const bounds = { theta: [-THMAX, THMAX], tau: [0, TAUMAX], rho: [-RHOMAX, RHOMAX], N: [D.n, 40 * D.n] };
      const est = { theta: fl.theta, tau: fl.tau, rho: fl.rho, N: fl.N }, ci = {};
      for (const k of ['theta', 'tau', 'rho', 'N']) {
        const f = (v) => 2 * (fl.ll - prof[k](v)) - cut; // >0 outside
        const side = (dir) => {
          const b = bounds[k][dir > 0 ? 1 : 0]; let step = k === 'N' ? 2 : 0.1, x0 = est[k], x1 = x0;
          for (let i = 0; i < 40; i++) { x1 = x0 + dir * step; if ((dir > 0 && x1 >= b) || (dir < 0 && x1 <= b)) { x1 = b; if (f(x1) <= 0) return b; break; } if (f(x1) > 0) break; x0 = x1; step *= 1.6; }
          let a = x0, c = x1; for (let i = 0; i < 22; i++) { const m = (a + c) / 2; if (f(m) > 0) c = m; else a = m; } return (a + c) / 2;
        };
        ci[k] = [side(-1), side(1)];
      }
      out.ci = ci; out.level = o.level;
    }
    return out;
  }
  const api = { elCopas, fullLogLik: (studies, N, alpha, par) => fullLL(prep(studies), N, alpha, par), condLogLik: (studies, par) => condLL(prep(studies), par), Phi, lgamma, elTerm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmElCopas = api;
})(typeof window !== 'undefined' ? window : globalThis);
