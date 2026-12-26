/* rare-events-glmm/copas-heckman.js — Copas-Heckman-type sensitivity analysis for publication bias in rare-event GLMMs.
 *
 * Zhou Y, Hu T, Sakamoto Y, Huang A, Zhou XH, Hattori S. Stat Med 2026;45(10-12), doi 10.1002/sim.70595 (arXiv 2405.03603).
 * Equation numbers are those of the published paper.
 *
 * Study i has log odds ratio theta_i ~ N(theta, tau^2) and is published when Z_i = alpha0 + alpha1 sqrt(n_i) + delta_i > 0 (13),
 * delta_i ~ N(0, 1), corr(theta_i, delta_i) = rho (14). Then P(published | n_i) = Phi(alpha0 + alpha1 sqrt(n_i)) (15) and the
 * likelihood given publication is (16)-(17)
 *   prod_i  int  L_i(x) Phi{ (a_i + rho (x - theta) / tau) / sqrt(1 - rho^2) } N(x; theta, tau^2) dx / Phi(a_i),
 * a_i = alpha0 + alpha1 sqrt(n_i). L_i is the exact conditional (noncentral hypergeometric) likelihood, "HN" (7)-(8) = metafor
 * CM.EL, or its binomial approximation, "CBN" (9)-(10) = CM.AL. No continuity correction is used anywhere.
 * (alpha0, alpha1) are not estimated: they follow from the chosen publication probabilities of the smallest and the largest
 * study (18). (theta, tau, rho) are then estimated by maximum likelihood.
 *
 * What is ours, not the paper's: several starting values (the likelihood can have more than one maximum); the
 * profile-likelihood interval; the bisection for the point where the conclusion changes.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const G = node ? require('../shared/rare-events-glmm.js') : root.AlmRareEventsGLMM;
  const T0 = node ? require('./profile-bartlett.js') : root.AlmRareProfileBartlett;   // exact 2x2 table likelihood, row parser
  if (node && !globalThis.AlmStats) require('../shared/stats-qt.js');
  const S = root.AlmStats || globalThis.AlmStats;
  const C = {}, Z975 = 1.959963984540054, CRIT = Z975 * Z975, LN_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
  C.RHO_MAX = { HN: 0.999, CBN: 0.99 };       // bounds of rho in the authors' code
  C.MIN_K = 4;                                // three parameters are estimated
  const FAR = 15;                             // |log OR| beyond this is reported as no finite limit

  // log Phi: exact values on a grid of 1/32, quintic Hermite between (value, slope lam, curvature -lam (x + lam)).
  function logPhiExact(x) {
    if (x > 2) return Math.log1p(-Math.exp(logPhiExact(-x)));
    if (x >= -2) { let t = x, s = x; for (let i = 3; Math.abs(t) > 1e-18; i += 2) { t *= x * x / i; s += t; } return Math.log(0.5 + s * Math.exp(-x * x / 2 - LN_SQRT_2PI)); }
    let c = 0; const u = -x; for (let i = 300; i > 0; i--) c = i / (u + c);        // Mills ratio, continued fraction
    return -x * x / 2 - LN_SQRT_2PI - Math.log(u + c);
  }
  const PH = 1 / 32, PLO = -40, PN = 49 * 32 + 1, pv = new Float64Array(PN), p1 = new Float64Array(PN), p2 = new Float64Array(PN);
  for (let i = 0; i < PN; i++) {
    const x = PLO + i * PH, l = logPhiExact(x), lam = Math.exp(-x * x / 2 - LN_SQRT_2PI - l);
    pv[i] = l; p1[i] = lam; p2[i] = -lam * (x + lam);
  }
  function quintic(t, h, a, a1, a2, b, b1, b2) {
    const s = 1 - t, t3 = t * t * t, s3 = s * s * s;
    return s3 * ((1 + 3 * t + 6 * t * t) * a + t * (1 + 3 * t) * h * a1 + 0.5 * t * t * h * h * a2) +
           t3 * ((1 + 3 * s + 6 * s * s) * b - s * (1 + 3 * s) * h * b1 + 0.5 * s * s * h * h * b2);
  }
  C.logPhi = function (x) {
    if (x >= 8.9) return -Math.exp(-x * x / 2 - LN_SQRT_2PI) / x;
    if (x < PLO) { const w = 1 / (x * x); return -x * x / 2 - LN_SQRT_2PI - Math.log(-x) + Math.log1p(-w + 3 * w * w); }
    const u = (x - PLO) / PH, i = Math.floor(u), t = u - i;
    return quintic(t, PH, pv[i], p1[i], p2[i], pv[i + 1], p1[i + 1], p2[i + 1]);
  };

  // One study: log-likelihood ell(x) of the treatment count given the margins, x = log odds ratio.
  C.study = function (s, model) {
    if (model === 'CBN') {
      const y = s.a + s.c, off = Math.log(s.n1 / s.n2), pos = s.a;               // (9): Bin(y, plogis(log(n1 / n0) + x))
      return { informative: y > 0, v: y / 4, ell: x => { const e = x + off; return pos * e - y * (e > 0 ? e + Math.log1p(Math.exp(-e)) : Math.log1p(Math.exp(e))); } };
    }
    // exact values at the nodes i * h (computed when first needed, kept in arrays), quintic Hermite between nodes
    const T = T0.table(s), h = T.h, off = Math.ceil(40 / h), L = new Float64Array(2 * off + 2).fill(NaN), D1 = L.slice(), V = L.slice();
    const need = i => { const q = T0.exact(T, i * h); L[i + off] = q.l; D1[i + off] = q.d; V[i + off] = q.v; return q.l; };
    const at = i => { if (i < -off || i > off) return T0.exact(T, i * h).l; const l = L[i + off]; return l === l ? l : need(i); };
    return { informative: T.informative, v: T.v, h, node: at, ell: x => {
      const u = x / h, i = Math.floor(u), j = i + off;
      if (i < -off || i >= off) return T0.exact(T, x).l;
      const p = at(i), q = at(i + 1);
      return quintic(u - i, h, p, D1[j], -V[j], q, D1[j + 1], -V[j + 1]);
    } };
  };
  // -log of one study's term of (16)-(17). The log integrand is concave (three concave terms), so it is summed outwards from
  // its mode with the trapezoid rule until terms are below e^-34 of the largest. The step follows the largest possible
  // curvature: v (counts), 1/tau^2 (normal), rho^2 / (tau^2 (1 - rho^2)) (selection).
  C.studyNll = function (T, a, theta, tau, rho) {
    if (!T.informative) return 0;                  // L_i is constant, the integral is Phi(a_i): no contribution, whatever a_i is
    if (tau < 0) { tau = -tau; rho = -rho; }       // the model is unchanged when tau and rho both change sign
    if (tau < 1e-9) return -T.ell(theta);
    const q = 1 / (tau * tau), r1 = 1 - rho * rho, sl = rho / (tau * Math.sqrt(r1)), a0 = a / Math.sqrt(r1);
    const want = Math.min(0.75, 0.8 / Math.sqrt(T.v + q + sl * sl)), m = T.node ? Math.floor(want / T.h) : 0, h = m ? m * T.h : want;
    const val = i => { const d = i * h - theta; return (m ? T.node(i * m) : T.ell(i * h)) - 0.5 * q * d * d + (rho ? C.logPhi(a0 + sl * d) : 0); };
    let lo = Math.round(theta / h), hi = lo, st = 1;
    const up = i => val(i + 1) > val(i);
    if (up(lo)) { hi = lo + 1; while (up(hi)) { lo = hi; hi += st; st *= 2; } } else { lo = hi - 1; while (!up(lo)) { hi = lo; lo -= st; st *= 2; } }
    while (hi - lo > 1) { const c = Math.floor((lo + hi) / 2);      // not >> 1: with tau near 0 the indices pass 2^31
      if (up(c)) lo = c; else hi = c; }
    const top = val(hi); let s = 1;
    for (let i = hi + 1; ; i++) { const t = val(i) - top; if (t < -34) break; s += Math.exp(t); }
    for (let i = hi - 1; ; i--) { const t = val(i) - top; if (t < -34) break; s += Math.exp(t); }
    return -(top + Math.log(s * h / tau) - LN_SQRT_2PI) + (rho ? C.logPhi(a) : 0);
  };
  C.nll = function (D, a, theta, tau, rho) { let s = 0; for (let i = 0; i < D.Ts.length; i++) s += C.studyNll(D.Ts[i], a[i], theta, tau, rho); return s; };

  // (18): alpha from the publication probabilities at the smallest and the largest study size.
  C.alphas = function (n, pmin, pmax) {
    let lo = Infinity, hi = -Infinity; n.forEach(v => { lo = Math.min(lo, v); hi = Math.max(hi, v); });
    const a1 = (S.qnorm(pmax) - S.qnorm(pmin)) / (Math.sqrt(hi) - Math.sqrt(lo)), a0 = S.qnorm(pmax) - a1 * Math.sqrt(hi);
    const a = n.map(v => a0 + a1 * Math.sqrt(v));
    let M = 0; a.forEach(v => { const p = Math.exp(C.logPhi(v)); M += (1 - p) / p; });     // number of unpublished studies, section 4
    return { a, a0, a1, M, share: n.length / (n.length + M) };
  };

  // Data. Every study in the box was published, so all of them set n_min, n_max and M; a study with no events (or only
  // events) in both arms adds a constant to the likelihood.
  C.setup = function (rows, model) {
    if (model !== 'HN' && model !== 'CBN') throw Error('Unknown model');
    const page = model === 'HN' ? G.fitCMEL(rows) : G.fitCMAL(rows);
    if (!page.ok) throw Error(String(page.error).replace(/\.+$/, ''));
    if (page.k < C.MIN_K) throw Error('Need at least ' + C.MIN_K + ' studies with events: three parameters (log odds ratio, tau, rho) are estimated from them; found ' + page.k);
    const n = rows.map(r => r.n_T + r.n_C);
    if (Math.min(...n) === Math.max(...n)) throw Error('Every study has the same size (' + n[0] + '), and this method models publication by study size, so it cannot be used');
    const Ts = rows.map(r => C.study({ a: r.events_T, b: r.n_T - r.events_T, c: r.events_C, d: r.n_C - r.events_C, n1: r.n_T, n2: r.n_C }, model));
    return { model, page, n, Ts, k: page.k, N: n.length, rmax: Math.atanh(C.RHO_MAX[model]) };
  };

  // ---- maximum likelihood over (theta, tau, r = atanh rho), |r| <= rmax; tau may cross 0 (sign flip above) ----
  const STEP = 1e-3;
  function derivs(f, x, idx) {
    const n = idx.length, f0 = f(x), g = [], H = idx.map(() => new Array(n)), y = x.slice(), e = (i, s, j, t) => {
      y[idx[i]] = x[idx[i]] + s * STEP; if (j !== undefined) y[idx[j]] = x[idx[j]] + t * STEP;
      const v = f(y); y[idx[i]] = x[idx[i]]; if (j !== undefined) y[idx[j]] = x[idx[j]]; return v; };
    for (let i = 0; i < n; i++) { const p = e(i, 1), m = e(i, -1); g[i] = (p - m) / (2 * STEP); H[i][i] = (p - 2 * f0 + m) / (STEP * STEP); }
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) H[i][j] = H[j][i] = (e(i, 1, j, 1) - e(i, 1, j, -1) - e(i, -1, j, 1) + e(i, -1, j, -1)) / (4 * STEP * STEP);
    return { f: f0, g, H };
  }
  function chol(A) {
    const n = A.length, L = A.map(() => new Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) { if (!(s > 1e-12)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; }
    return b => { const y = [], x = new Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
      for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x; };
  }
  // Damped Newton; r is frozen while it sits on its bound and the slope points outwards.
  function newton(f, x0, free, rmax) {
    let x = x0.slice(), fx = f(x), lam = 1e-3, ok = false, d, idx;
    for (let it = 0; it < 80; it++) {
      const atB = free.includes(2) && Math.abs(x[2]) >= rmax - 1e-9;
      idx = free;
      if (atB) { const s = Math.sign(x[2]), y = x.slice(); y[2] = s * (rmax - STEP); if (f(y) >= fx) idx = free.filter(i => i !== 2); }
      d = derivs(f, x, idx);
      let moved = false, size = 0;
      for (let tr = 0; tr < 30; tr++) {
        const sv = chol(d.H.map((r, i) => r.map((v, j) => i === j ? v + lam * Math.max(1, Math.abs(v)) : v)));
        if (!sv) { lam = Math.max(lam * 10, 1e-3); continue; }
        const st = sv(d.g), y = x.slice(), mx = Math.max(...st.map(Math.abs)), sc = mx > 1 ? 1 / mx : 1;
        idx.forEach((v, i) => { y[v] -= sc * st[i]; }); y[2] = Math.max(-rmax, Math.min(rmax, y[2]));
        const fy = f(y);
        if (fy <= fx + 1e-12) { size = Math.max(...y.map((v, i) => Math.abs(v - x[i]))); const gain = fx - fy; x = y; fx = fy; lam = Math.max(lam / 10, 1e-12); moved = true; if (gain < 1e-11 && size < 1e-5) ok = true; break; }
        lam = Math.max(lam * 10, 1e-6);
      }
      if (!moved) { ok = Math.max(...d.g.map(Math.abs)) < 1e-4; break; }
      if (ok) break;
    }
    return { x, f: fx, ok, bound: free.includes(2) && Math.abs(x[2]) >= rmax - 1e-9 };
  }
  const bestOf = list => list.reduce((b, c) => !b || (c.ok && !b.ok) || (c.ok === b.ok && c.f < b.f - 1e-9) ? c : b, null);
  C.maximise = (f, starts, rmax, free) => bestOf(starts.map(s => newton(f, s, free || [0, 1, 2], rmax)));
  C.objective = function (D, a) { return x => C.nll(D, a, x[0], x[1], Math.tanh(x[2])); };

  // Fit at one selection setting. warm: earlier solution(s) used as extra starting values.
  C.fit = function (D, pmin, pmax, warm) {
    const al = C.alphas(D.n, pmin, pmax), f = C.objective(D, al.a), t0 = Math.max(Math.sqrt(D.page.tau2), 0.3), th = D.page.theta;
    const starts = [[th, t0, 0.1], [th, t0, 1.2], [th, t0, -1.2], [th + 0.3, t0, -3], [th - 0.3, t0, 3]].concat(warm || []);
    let best = C.maximise(f, starts, D.rmax);
    const out = { pmin, pmax, M: al.M, share: al.share, a0: al.a0, a1: al.a1, nll: best.f, ok: best.ok };
    if (!best.ok) { out.error = 'the maximum was not found'; return out; }
    let ci = null;
    for (let tries = 0; tries < 3; tries++) { ci = C.profile(D, f, best); if (!ci.better) break; best = ci.better; }
    if (ci.better) ci = { lo: NaN, hi: NaN };
    const x = best.x, sg = x[1] < 0 ? -1 : 1;
    Object.assign(out, { nll: best.f, theta: x[0], tau: Math.abs(x[1]), rho: sg * Math.tanh(x[2]), rhoBound: best.bound, x, profile: { lo: ci.lo, hi: ci.hi } });
    out.se = C.waldSe(f, best);
    out.wald = { lo: x[0] - Z975 * out.se, hi: x[0] + Z975 * out.se };
    return out;
  };
  // Standard error of the paper: inverse Hessian of -log L in (theta, tau, rho). With rho on its bound the maximum is not a
  // stationary point; the paper's tables then show the standard error with rho held at the bound (as if rho were known), and
  // so does this. NaN with a singular Hessian (tau = 0).
  C.waldSe = function (f, best) { const idx = best.bound ? [0, 1] : [0, 1, 2], sv = chol(derivs(f, best.x, idx).H); return sv ? Math.sqrt(sv(idx.map(i => i ? 0 : 1))[0]) : NaN; };
  // 95% profile-likelihood limits for theta: 2 [min_{tau, rho} nll(b, .) - min nll] = 3.84.
  // all: also try starts away from the last solution (slower)
  C.constrained = function (f, b, from, best, all, rmax, free) {
    const st = from.concat(all ? [[b, best.x[1], 1.2], [b, best.x[1], -1.2]] : []);
    return bestOf(st.map(s => newton(f, [b, Math.abs(s[1]) < 0.05 ? 0.3 : s[1], s[2]], free || [1, 2], rmax)));
  };
  C.profile = function (D, f, best, free) {
    let better = null;
    const side = dir => {
      let w = [best.x];
      const g = (b, all) => {
        const m = C.constrained(f, b, w, best, all, D.rmax, free);
        w = [m.x]; if (m.f < best.f - 1e-6) better = m;
        return { v: 2 * (m.f - best.f) - CRIT, x: m.x };
      };
      let s = 0.4, b0 = best.x[0], g0 = -CRIT, b1 = b0 + dir * s, g1 = g(b1, true);
      while (g1.v < 0 && !better) { b0 = b1; g0 = g1.v; s *= 1.5; b1 += dir * s; if (Math.abs(b1) > FAR) return dir * Infinity; g1 = g(b1, true); }
      let v1 = g1.v, last = 0, all = false;
      for (let it = 0; it < 40 && Math.abs(b1 - b0) > 1e-5 && !better; it++) {            // Illinois
        const c = b1 - v1 * (b1 - b0) / (v1 - g0); let e = g(c, all).v;
        if (!all && Math.abs(e) < 1e-4) { all = true; e = g(c, true).v; }                 // near the root: check for a lower branch
        if (Math.abs(e) < 1e-6) return c;
        if (e > 0) { b1 = c; v1 = e; if (last === 1) g0 /= 2; last = 1; } else { b0 = c; g0 = e; if (last === -1) v1 /= 2; last = -1; }
      }
      return b1 - v1 * (b1 - b0) / (v1 - g0);
    };
    const lo = side(-1), hi = better ? NaN : side(1);
    if (better) { const m = newton(f, better.x, free ? [0].concat(free) : [0, 1, 2], D.rmax); if (m.f < best.f - 1e-6) return { better: m }; }
    return { lo, hi };
  };

  C.verdict = ci => !(ci.lo <= ci.hi) ? 'none' : ci.lo > 0 ? 'above' : ci.hi < 0 ? 'below' : 'includes';
  C.GRID = [0.99, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];       // section 6 of the paper, with pmax = 0.999
  // Whole analysis as a generator: yields after every fit, so that a page can stay responsive. Returns { base, rows, tips }.
  // tips[kind]: the first selection setting at which that interval no longer gives the no-selection answer (bisection on pmin).
  C.steps = function* (rows, opt) {
    const pmax = opt.pmax, floor = opt.floor;
    if (!(pmax >= 0.5 && pmax < 1)) throw Error('The publication chance of the largest study must be from 0.5 to below 1, e.g. 0.999');
    if (!(floor >= 0.01 && floor < pmax)) throw Error('The lowest publication chance of the smallest study must be at least 0.01 and below that of the largest study');
    const D = C.setup(rows, opt.model), p = D.page, f0 = x => C.nll(D, D.n, x[0], x[1], 0), free = C.maximise(f0, [[p.theta, Math.max(Math.sqrt(p.tau2), 0.3), 0]], D.rmax, [0, 1]);
    const base = { theta: p.theta, tau: Math.sqrt(p.tau2), wald: { lo: p.ci_lb, hi: p.ci_ub }, profile: C.profile(D, f0, free, [1]) };
    const grid = C.GRID.filter(v => v < pmax && v > floor + 1e-9).concat(floor), out = [];
    yield { done: 0, of: grid.length };
    let warm = [];
    for (const v of grid) { const r = C.fit(D, v, pmax, warm); if (r.ok) warm = [r.x]; out.push(r); yield { done: out.length, of: grid.length }; }
    const tips = {};
    for (const kind of ['profile', 'wald']) {
      const v0 = C.verdict(base[kind]); let prev = null, tip = null;
      for (const r of out) {
        if (!r.ok || C.verdict(r[kind]) === 'none') { prev = null; continue; }
        if (C.verdict(r[kind]) === v0) { prev = r; continue; }
        let hi = prev ? prev.pmin : pmax, lo = r.pmin; tip = r;
        while (hi - lo > 0.01) { const m = (hi + lo) / 2, q = C.fit(D, m, pmax, [r.x]); yield { done: out.length, of: grid.length };
          if (q.ok && C.verdict(q[kind]) !== v0 && C.verdict(q[kind]) !== 'none') { lo = m; tip = q; } else hi = m; }
        break;
      }
      tips[kind] = { from: v0, to: tip && C.verdict(tip[kind]), at: tip };
    }
    return { model: opt.model, pmax, floor, base, rows: out, tips, k: D.k, N: D.N, nmin: Math.min(...D.n), nmax: Math.max(...D.n), rhoMax: C.RHO_MAX[opt.model], dropped: p.dropped00_labels.slice() };
  };
  C.analyse = function (rows, opt) { const g = C.steps(rows, Object.assign({ model: 'HN', pmax: 0.999, floor: 0.1 }, opt)); let s; do s = g.next(); while (!s.done); return s.value; };
  if (node) module.exports = C; else root.AlmRareCopasHeckman = C;
})(typeof window !== 'undefined' ? window : globalThis);
