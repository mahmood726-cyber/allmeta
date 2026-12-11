/* proportion-ma/glmm-browser.js -- binomial-normal GLMM for single proportions, fitted in the browser (no R).
 *
 * Reproduces meta::metaprop(event, n, method = "GLMM") with meta 8.3 defaults, which calls
 * metafor::rma.glmm(xi, ni, measure = "PLO", method = "ML", nAGQ = 7), i.e. lme4::glmer(
 *   cbind(xi, ni - xi) ~ 1 + (1 | study), family = binomial, nAGQ = 7)
 * (metafor 4.8 / lme4 2.0 conventions; read from their sources, not from documentation):
 *   - Objective: lme4's adaptive Gauss-Hermite deviance (7-point GHrule) or, for nAGQ = 1, the Laplace deviance,
 *     in (theta = tau, beta = mu). Conditional modes by Newton to machine precision. The objective is minimised to
 *     convergence (Newton with Richardson finite differences, from a profile grid over tau); lme4's boundary check
 *     is mirrored (tau within 1e-5 of 0 and no worse at 0 => tau = 0).
 *   - SE of mu: lme4 vcov.merMod: 2 * solve(H)[beta, beta], H = lme4:::deriv12(devfun, c(theta, beta), delta = 1e-4)
 *     (plain central differences); when that is not positive definite, the RX value 1 / sum W / (1 + tau^2 W).
 *   - Wald CI and z test; prediction interval as meta's default method.predict = "V": mu +- t(k-1) sqrt(se^2 + tau^2).
 *   - Common-effect model and heterogeneity tests from glm() exactly as rma.glmm fits them (IRLS replicated
 *     step by step: binomial mustart, epsilon 1e-8, maxit 25): common effect = intercept-only glm;
 *     QE.LRT = -2 (ll.FE - ll.QE), saturated glm; QE.Wld = Wald test of the study dummies of the saturated glm.
 *   - I^2: meta (method.I2 = "Q") uses the Wald Q: H = sqrt(Q / df), I^2 = (H^2 - 1) / H^2, with meta's CIs;
 *     metafor's own I^2 = 100 tau^2 / (vt + tau^2), vt = (k - 1) / tr(P) from escalc(PLO, add = 1/2, to = "only0").
 *   Studies with 0 or n events are kept (as glmer does). Refused: fewer than 2 studies; every study with 0 events
 *   or every study with all events (the MLE of mu is infinite); tau^2 without a finite maximum (diverges).
 * Depends on shared/upper-tail.js (AlmTail) for p-values and the t quantile.
 */
(function (root) {
  'use strict';
  const EPS = 2.220446049250313e-16;
  const Z975 = 1.959963984540054;            // qnorm(0.975)
  // lme4 GHrule(7) for integrals against the standard normal density.
  const GH7_Z = [-3.7504397177257438, -2.3667594107345415, -1.1544053947399679, 0,
    1.1544053947399679, 2.3667594107345415, 3.7504397177257438];
  const GH7_W = [0.00054826885597221756, 0.03075712396758649436, 0.24012317860501272704, 0.45714285714285712858,
    0.24012317860501272704, 0.03075712396758649436, 0.00054826885597221756];
  const GH7_LW = GH7_W.map(Math.log);
  const TAU_MAX = 50;                         // tau beyond this (logit scale) is treated as divergent
  const REASONS = {
    insufficient_studies: 'At least 2 studies are needed for a random-effects GLMM.',
    boundary_unidentifiable: 'Every study has 0 events, or every study has only events: the pooled logit is infinite.',
    unbounded_tau2: 'The likelihood keeps increasing as tau^2 grows: no finite maximum-likelihood tau^2 exists.',
    nonconvergence: 'The optimiser did not reach a stationary point.'
  };

  const log1pexp = (x) => x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x));
  const plogis = (e) => e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e));
  const qlogis = (p) => Math.log(p / (1 - p));
  // Binomial deviance residual for x events of n at linear predictor eta.
  function devRes(x, n, eta) {
    let d = 0;
    if (x > 0) d += x * (Math.log(x / n) + log1pexp(-eta));
    if (n - x > 0) d += (n - x) * (Math.log((n - x) / n) + log1pexp(eta));
    return 2 * d;
  }
  function logSumExp(a) {
    let m = -Infinity, s = 0;
    for (const v of a) if (v > m) m = v;
    if (!Number.isFinite(m)) return m;
    for (const v of a) s += Math.exp(v - m);
    return m + Math.log(s);
  }
  const tail = () => root.AlmTail || (typeof require === 'function' ? require('../shared/upper-tail.js') : null);
  function qt975(df) {                        // qt(0.975, df) by bisection + Newton-free refinement on ptUpper
    if (!(df > 0)) return NaN;
    const T = tail();
    let lo = 0, hi = 2;
    while (T.ptUpper(hi, df) > 0.025) hi *= 2;
    for (let i = 0; i < 200 && hi - lo > 1e-15 * hi; i++) { const m = (lo + hi) / 2; if (T.ptUpper(m, df) > 0.025) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // lme4 deviance contribution of one study at (tau, mu): devc(u) = devRes(x, n, mu + tau u) + u^2.
  function devc(s, mu, tau, u) { return devRes(s.x, s.n, mu + tau * u) + u * u; }
  // Conditional mode u of devc: the root of g(u) = u - tau (x - n p(u)), which is increasing, inside the bracket
  // [tau (x - n), tau x]; safeguarded Newton (bisection whenever a Newton step leaves the bracket).
  function mode(s, mu, tau) {
    let lo = Math.min(tau * (s.x - s.n), tau * s.x), hi = Math.max(tau * (s.x - s.n), tau * s.x), u = Math.min(hi, Math.max(lo, 0));
    for (let it = 0; it < 300; it++) {
      const p = plogis(mu + tau * u), g = u - tau * (s.x - s.n * p), h = 1 + tau * tau * s.n * p * (1 - p);
      if (g === 0) return u;
      if (g > 0) hi = u; else lo = u;
      let un = u - g / h;
      if (!(un > lo && un < hi)) un = (lo + hi) / 2;
      if (Math.abs(un - u) <= 1e-15 * (1 + Math.abs(u)) || hi - lo <= 1e-15 * (1 + Math.abs(u))) return un;
      u = un;
    }
    return u;
  }
  function studyDev(s, mu, tau, nAGQ) {
    if (tau === 0) return devRes(s.x, s.n, mu);
    const u = mode(s, mu, tau), p = plogis(mu + tau * u), L2 = 1 + tau * tau * s.n * p * (1 - p), d0 = devc(s, mu, tau, u);
    if (nAGQ === 1) return d0 + Math.log(L2);
    const sd = 1 / Math.sqrt(L2), terms = GH7_Z.map((z, k) => GH7_LW[k] + (z === 0 ? 0 : -(devc(s, mu, tau, u + z * sd) - d0) / 2 + z * z / 2));
    return d0 + Math.log(L2) - 2 * logSumExp(terms);
  }
  // lme4's objective at theta = tau, beta = mu (deviance-residual form, as lme4 prints for nAGQ > 1).
  function deviance(studies, tau, mu, nAGQ) { let d = 0; for (const s of studies) d += studyDev(s, mu, tau, nAGQ); return d; }

  // ---------------------------------------------------------------------------------------------------------------
  // Minimisation over (tau, mu). D is even in tau, so tau is unconstrained and |tau| reported.
  function grad2(f, p, h) {                   // central differences (step h[0] in tau, h[1] in mu): value, gradient, Hessian
    const [a, b] = h;
    const f0 = f(p[0], p[1]), fp0 = f(p[0] + a, p[1]), fm0 = f(p[0] - a, p[1]), fp1 = f(p[0], p[1] + b), fm1 = f(p[0], p[1] - b);
    const fpp = f(p[0] + a, p[1] + b), fpm = f(p[0] + a, p[1] - b), fmp = f(p[0] - a, p[1] + b), fmm = f(p[0] - a, p[1] - b);
    return { f: f0, g: [(fp0 - fm0) / (2 * a), (fp1 - fm1) / (2 * b)],
      H: [[(fp0 - 2 * f0 + fm0) / (a * a), (fpp - fpm - fmp + fmm) / (4 * a * b)], [0, (fp1 - 2 * f0 + fm1) / (b * b)]] };
  }
  // Richardson-extrapolated (steps h and h / 2). h = 1e-3 in each coordinate, shrunk for large studies to a tenth of
  // the natural scale of the deviance (mu: 1 / sqrt(sum W); tau: (sum W^2)^(-1/4), W = n p (1 - p)), so that the
  // quadratic model holds over the stencil when n reaches 1e5-1e7.
  function derivs(f, p, h) {
    h = h || [1e-3, 1e-3];
    const a = grad2(f, p, h), b = grad2(f, p, [h[0] / 2, h[1] / 2]), r = (x, y) => (4 * y - x) / 3;
    const H01 = r(a.H[0][1], b.H[0][1]);
    return { f: a.f, g: [r(a.g[0], b.g[0]), r(a.g[1], b.g[1])], H: [[r(a.H[0][0], b.H[0][0]), H01], [H01, r(a.H[1][1], b.H[1][1])]] };
  }
  function profileMu(D, tau, mu) {            // min over mu at fixed tau (1D Newton, safeguarded)
    let f = D(tau, mu);
    for (let it = 0; it < 100; it++) {
      const h = 1e-4, fp = D(tau, mu + h), fm = D(tau, mu - h), g = (fp - fm) / (2 * h), H = (fp - 2 * f + fm) / (h * h);
      let step = H > 0 ? -g / H : -Math.sign(g);
      if (Math.abs(step) > 5) step = 5 * Math.sign(step);
      let t = 1, mn = mu + step, fn = D(tau, mn);
      while (!(fn <= f) && t > 1e-10) { t /= 2; mn = mu + t * step; fn = D(tau, mn); }
      if (!(fn <= f)) break;
      const done = Math.abs(mn - mu) < 1e-10;
      mu = mn; f = fn;
      if (done) break;
    }
    return { mu, f };
  }
  function minimise(D, tau0, mu0, hs) {
    let p = [tau0, mu0], f = D(tau0, mu0), lam = 0, conv = false, it;
    for (it = 0; it < 200; it++) {
      const r = derivs(D, p, hs);
      let accepted = false;
      for (let tries = 0; tries < 60 && !accepted; tries++) {
        const A = [[r.H[0][0] + lam, r.H[0][1]], [r.H[1][0], r.H[1][1] + lam]], det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
        if (!(A[0][0] > 0 && det > 0)) { lam = lam ? lam * 10 : 1e-3 * (Math.abs(r.H[0][0]) + Math.abs(r.H[1][1]) + 1e-8); continue; }
        let d = [-(A[1][1] * r.g[0] - A[0][1] * r.g[1]) / det, -(A[0][0] * r.g[1] - A[1][0] * r.g[0]) / det];
        const mx = Math.max(Math.abs(d[0]), Math.abs(d[1]));
        if (mx > 2) d = d.map((v) => v * 2 / mx);
        const pn = [p[0] + d[0], p[1] + d[1]], fn = D(pn[0], pn[1]);
        if (Number.isFinite(fn) && fn <= f + 1e-13 * Math.max(1, Math.abs(f))) {
          const step = Math.max(Math.abs(d[0]), Math.abs(d[1]));
          p = pn; f = fn; accepted = true; lam = lam / 10 < 1e-14 ? 0 : lam / 10;
          if (step < 1e-11 * Math.max(1, Math.abs(p[0]), Math.abs(p[1]))) conv = true;
        } else lam = lam ? lam * 10 : 1e-3 * (Math.abs(r.H[0][0]) + Math.abs(r.H[1][1]) + 1e-8);
      }
      if (!accepted) { conv = Math.max(Math.abs(r.g[0]), Math.abs(r.g[1])) < 1e-6; break; }
      if (conv || Math.abs(p[0]) > TAU_MAX) break;
    }
    return { tau: Math.abs(p[0]), mu: p[1], f, conv, iterations: it + 1 };
  }

  // Scale-aware stationarity test at the optimiser's end point (see fit()). floor: the rounding level of the deviance,
  // whose per-study terms are of size n (64 eps sum n): a predicted gain below it cannot be resolved.
  function stationary(D, m, fin, floor) {
    const g = fin.g, H = fin.H;
    let d, dec;
    if (m.tau === 0) {
      if (!(H[1][1] > 0)) return false;
      d = [0, -g[1] / H[1][1]]; dec = g[1] * g[1] / H[1][1];
    } else {
      const det = H[0][0] * H[1][1] - H[0][1] * H[1][0];
      if (!(H[0][0] > 0 && det > 0)) return false;
      d = [-(H[1][1] * g[0] - H[0][1] * g[1]) / det, -(H[0][0] * g[1] - H[1][0] * g[0]) / det];
      dec = -(g[0] * d[0] + g[1] * d[1]);
    }
    if (!(dec >= 0)) return false;
    if (dec < 1e-12) return true;
    if (!(dec < 1e-6)) return false;
    if (dec / 2 <= floor) return true;
    const fn = D(m.tau + d[0], m.mu + d[1]);
    return !(fn < m.f - 1e-12 * Math.max(1, Math.abs(m.f)));
  }

  // lme4:::deriv12(devfun, c(theta, beta), delta = 1e-4) with no bounds: plain central differences.
  function deriv12(D, x, delta) {
    const fx = D(x[0], x[1]), F = (a, b) => D(a, b), H = [[0, 0], [0, 0]];
    const add = x.map((v) => v + delta), sub = x.map((v) => v - delta);
    const at = (i, vi, j, vj) => { const y = x.slice(); y[i] = vi; if (j !== undefined) y[j] = vj; return y; };
    for (let j = 0; j < 2; j++) {
      const fa = F(...at(j, add[j])), fs = F(...at(j, sub[j]));
      H[j][j] = fa / delta ** 2 - 2 * fx / (delta * delta) + fs / delta ** 2;
      for (let i = 0; i < j; i++) {
        H[i][j] = H[j][i] = F(...at(i, add[i], j, add[j])) / (2 * delta) ** 2 - F(...at(i, add[i], j, sub[j])) / (2 * delta) ** 2
          - F(...at(i, sub[i], j, add[j])) / (2 * delta) ** 2 + F(...at(i, sub[i], j, sub[j])) / (2 * delta) ** 2;
      }
    }
    return H;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // stats::glm.fit for cbind(x, n - x) with binomial(logit), as rma.glmm calls it (glm.control() defaults).
  const linkinv = (eta) => { const t = eta < -30 ? EPS : eta > 30 ? 1 / EPS : Math.exp(eta); return t / (1 + t); };
  const muEta = (eta) => { if (eta > 30 || eta < -30) return EPS; const o = 1 + Math.exp(eta); return Math.exp(eta) / (o * o); };
  const ylogy = (y, mu) => y !== 0 ? y * Math.log(y / mu) : 0;
  const binDev = (y, mu, wt) => 2 * wt * (ylogy(y, mu) + ylogy(1 - y, 1 - mu));
  function glmFit(studies, saturated) {
    const k = studies.length, y = studies.map((s) => s.x / s.n), wt = studies.map((s) => s.n);
    let eta = studies.map((s, i) => qlogis((wt[i] * y[i] + 0.5) / (wt[i] + 1)));
    let mu = eta.map(linkinv);
    const devOf = (m) => m.reduce((a, mi, i) => a + binDev(y[i], mi, wt[i]), 0);
    let devold = devOf(mu), W = new Array(k), conv = false, iter;
    for (iter = 1; iter <= 25; iter++) {
      const me = eta.map(muEta), z = eta.map((e, i) => e + (y[i] - mu[i]) / me[i]);
      W = me.map((m, i) => wt[i] * m * m / (mu[i] * (1 - mu[i])));
      if (saturated) eta = z.slice();
      else { let sw = 0, swz = 0; for (let i = 0; i < k; i++) { sw += W[i]; swz += W[i] * z[i]; } eta = new Array(k).fill(swz / sw); }
      mu = eta.map(linkinv);
      const dev = devOf(mu);
      if (Math.abs(dev - devold) / (Math.abs(dev) + 0.1) < 1e-8) { conv = true; devold = dev; break; }
      devold = dev;
    }
    if (!saturated) {
      // The intercept-only MLE is closed form: logit(sum x / sum n). glm's IRLS can diverge from its per-study start
      // when studies sit at 0 and n events (Codex #872: 0/100, 100/100, 1/100 gave -1.47e15 in R and here); then, or
      // whenever the closed form fits better, report the exact MLE instead of the diverged iterate.
      let X = 0, N = 0; for (let i = 0; i < k; i++) { X += studies[i].x; N += studies[i].n; }
      const p = X / N, e0 = qlogis(p), m0 = new Array(k).fill(p), d0 = devOf(m0);
      if (p > 0 && p < 1 && (!conv || !Number.isFinite(devold) || d0 < devold - 1e-9 * (Math.abs(devold) + 0.1))) {
        return { eta: new Array(k).fill(e0), mu: m0, W: wt.map((n) => n * p * (1 - p)), dev: d0, conv: true, iter: Math.min(iter, 25), closedForm: true };
      }
    }
    return { eta, mu, W, dev: devold, conv, iter: Math.min(iter, 25) };
  }

  // meta:::calcH / isquared (method.I2 = "Q").
  function hetQ(Q, df) {
    const k = df + 1, H = Math.sqrt(Q / df);
    const se = Q > k ? (k >= 2 ? 0.5 * (Math.log(Q) - Math.log(k - 1)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3)) : NaN)
      : (k > 2 ? Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) ** 2))) : NaN);
    const h = Math.max(H, 1), l = Math.log(h);
    const lo = Number.isFinite(se) ? Math.max(Math.exp(l - Z975 * se), 1) : NaN, hi = Number.isFinite(se) ? Math.max(Math.exp(l + Z975 * se), 1) : NaN;
    const i2 = (x) => (x * x - 1) / (x * x);
    return { H: h, H_lo: lo, H_hi: hi, I2: i2(h), I2_lo: i2(lo), I2_hi: i2(hi) };
  }

  function validate(rows) {
    if (!Array.isArray(rows) || rows.some((r) => !r || !Number.isSafeInteger(r.x) || !Number.isSafeInteger(r.n) || r.n <= 0 || r.x < 0 || r.x > r.n))
      throw new Error('Invalid binomial counts');
    return rows.map((r) => ({ x: r.x, n: r.n }));
  }

  // The page's own reading of the input (index.html parseTable): blank lines are skipped, each other line is
  // "events, total[, label]" with whole-token integer counts, 0 <= events <= total, total > 0; rows are numbered by
  // their line. The panel fits exactly the studies of the main table.
  function parse(text) {
    return String(text).split(/\n/).map((l, i) => {
      if (!l.trim()) return null;
      const parts = l.split(/,/).map((s) => s.trim()), x = Number(parts[0]), n = Number(parts[1]);
      if (!/^[+-]?\d+$/.test(parts[0]) || !/^[+-]?\d+$/.test(parts[1]) || !Number.isSafeInteger(x) || !Number.isSafeInteger(n) || n <= 0 || x < 0 || x > n)
        throw new Error('Row ' + (i + 1) + ': counts must be safe integers with 0 <= events <= total and total > 0.');
      return { x: x + 0, n, label: parts[2] || ('Study ' + (i + 1)) };
    }).filter(Boolean);
  }

  function fit(rows, opts) {
    const nAGQ = (opts && opts.nAGQ) === 1 ? 1 : 7;
    const studies = validate(rows), k = studies.length;
    const base = { method: 'GLMM', nAGQ, k, events: studies.reduce((a, s) => a + s.x, 0), total: studies.reduce((a, s) => a + s.n, 0) };
    const refuse = (reason) => ({ status: 'refused', reason, message: REASONS[reason], ...base });
    if (k < 2) return refuse('insufficient_studies');
    if (studies.every((s) => s.x === 0) || studies.every((s) => s.x === s.n)) return refuse('boundary_unidentifiable');
    const T = tail();

    // Common effect (rma.glmm method = "FE": intercept-only glm) and heterogeneity tests (saturated glm).
    const fe = glmFit(studies, false), qe = glmFit(studies, true);
    const muC = fe.eta[0], seC = Math.sqrt(1 / fe.W.reduce((a, b) => a + b, 0));
    const QE_LRT = Math.max(0, fe.dev - qe.dev);
    let sw = 0, swe = 0; for (let i = 0; i < k; i++) { sw += qe.W[i]; swe += qe.W[i] * qe.eta[i]; }
    const ebar = swe / sw; let QE_Wld = 0; for (let i = 0; i < k; i++) QE_Wld += qe.W[i] * (qe.eta[i] - ebar) ** 2;
    QE_Wld = Math.max(0, QE_Wld);
    const df = k - 1;

    // Random-intercept ML fit.
    const D = (tau, mu) => deviance(studies, tau, mu, nAGQ);
    const muStart = qlogis(studies.reduce((a, s) => a + s.x, 0) / studies.reduce((a, s) => a + s.n, 0));
    let sW = 0, sW2 = 0;
    { const pc = plogis(muStart); for (const st of studies) { const w = st.n * pc * (1 - pc); sW += w; sW2 += w * w; } }
    const hs = [Math.min(1e-3, 0.1 * Math.pow(sW2, -0.25)), Math.min(1e-3, 0.1 / Math.sqrt(sW))];
    const grid = [0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8, 13, 20, 35, TAU_MAX];
    let best = null, mu = muStart;
    for (const t of grid) { const pr = profileMu(D, t, mu); mu = pr.mu; if (!best || pr.f < best.f) best = { tau: t, mu: pr.mu, f: pr.f }; }
    if (best.tau === TAU_MAX) return refuse('unbounded_tau2');
    let m = minimise(D, best.tau === 0 ? 0.01 : best.tau, best.mu, hs);
    if (!(m.f <= best.f)) m = { ...m, tau: best.tau, mu: best.mu, f: best.f };
    if (m.tau > TAU_MAX) return refuse('unbounded_tau2');
    // lme4 check.boundary (boundary.tol 1e-5): take tau = 0 when it is that close and no worse there. "No worse" up to
    // rounding (1e-10 relative): at tau ~ 1e-13 the quadrature path and the tau = 0 path differ by ~1e-11 of rounding.
    if (m.tau < 1e-5) { const p0 = profileMu(D, 0, m.mu); if (p0.f <= m.f + 1e-10 * Math.max(1, Math.abs(m.f))) m = { ...m, tau: 0, mu: p0.mu, f: p0.f }; }
    const fin = derivs(D, [m.tau, m.mu], hs);
    const gmax = m.tau === 0 ? Math.abs(fin.g[1]) : Math.max(Math.abs(fin.g[0]), Math.abs(fin.g[1]));
    // Stationarity, scale-aware. An absolute gradient bound alone cannot be met with large studies (n ~ 1e4-1e5):
    // the curvature in mu is ~ 2 sum n p (1 - p), so a mu within rounding of the optimum already gives |g| > 1e-6,
    // and the finite-difference gradient carries rounding of the order of eps * deviance terms / h. So also accept a
    // point where, at a positive-definite Hessian, the Newton decrement g' H^-1 g (twice the predicted deviance
    // gain; the squared distance to the optimum in standard-error units) is below 1e-12, or below 1e-6 when the
    // full Newton step does not lower the deviance (the predicted gain is rounding, not a direction of descent).
    if (!(gmax < 1e-6) && !stationary(D, m, fin, 64 * EPS * base.total)) return refuse('nonconvergence');

    // SE as lme4::vcov.merMod. lme4:::optwrap computes the finite-difference Hessian only when the fit is not
    // singular (theta >= getSingTol() = 1e-4); otherwise, or when the beta block of solve(H) is not positive,
    // vcov uses the RX approximation 1 / sum W_i / (1 + tau^2 W_i), W_i = n_i p_i (1 - p_i) at the conditional modes.
    let vb = NaN, seMethod = 'hessian';
    if (m.tau >= 1e-4) { const H = deriv12(D, [m.tau, m.mu], 1e-4); vb = 2 * H[0][0] / (H[0][0] * H[1][1] - H[0][1] * H[1][0]); }
    if (!(Number.isFinite(vb) && vb > 0)) {
      let s = 0;
      for (const st of studies) {
        const u = m.tau ? mode(st, m.mu, m.tau) : 0, p = plogis(m.mu + m.tau * u), w = st.n * p * (1 - p);
        s += w / (1 + m.tau * m.tau * w);
      }
      vb = 1 / s; seMethod = 'RX';
    }
    const tau2 = m.tau * m.tau, se = Math.sqrt(vb), z = m.mu / se;

    // metafor's I^2 and H^2: escalc(measure = "PLO", add = 1/2, to = "only0"); vt = (k - 1) / tr(P).
    const wi = studies.map((s) => { const a = s.x === 0 || s.x === s.n ? 0.5 : 0; return 1 / (1 / (s.x + a) + 1 / (s.n - s.x + a)); });
    const W1 = wi.reduce((a, b) => a + b, 0), W2 = wi.reduce((a, b) => a + b * b, 0), vt = (k - 1) / (W1 - W2 / W1);

    const tq = qt975(df), sePred = Math.sqrt(se * se + tau2), het = hetQ(QE_Wld, df);
    return {
      status: 'ok', ...base,
      mu: m.mu, se, z, p: T.p2norm(z), ciLo: m.mu - Z975 * se, ciHi: m.mu + Z975 * se,
      estimate: plogis(m.mu), estimateLo: plogis(m.mu - Z975 * se), estimateHi: plogis(m.mu + Z975 * se),
      tau2, tau: m.tau,
      piLo: m.mu - tq * sePred, piHi: m.mu + tq * sePred, piDf: df,
      predictLo: plogis(m.mu - tq * sePred), predictHi: plogis(m.mu + tq * sePred),
      I2: het.I2, I2Lo: het.I2_lo, I2Hi: het.I2_hi, H: het.H, HLo: het.H_lo, HHi: het.H_hi,
      I2metafor: 100 * tau2 / (vt + tau2), H2metafor: tau2 / vt + 1, vt,
      QE_Wld, QE_LRT, QE_df: df, QEp_Wld: T.pchisqUpper(QE_Wld, df), QEp_LRT: T.pchisqUpper(QE_LRT, df),
      common: { mu: muC, se: seC, ciLo: muC - Z975 * seC, ciHi: muC + Z975 * seC,
        estimate: plogis(muC), estimateLo: plogis(muC - Z975 * seC), estimateHi: plogis(muC + Z975 * seC) },
      deviance: m.f, gradient: gmax, iterations: m.iterations, seMethod, boundary: m.tau === 0
    };
  }

  // The R call this fit reproduces (meta defaults), and metafor's tight-control equivalent.
  function rCode(rows, opts) {
    const s = validate(rows), nAGQ = (opts && opts.nAGQ) === 1 ? 1 : 7;
    const v = (k) => 'c(' + s.map((r) => r[k]).join(', ') + ')';
    const tight = `metafor::rma.glmm(measure = "PLO", xi = event, ni = n, nAGQ = ${nAGQ},
  control = list(glmerCtrl = list(optimizer = "bobyqa", tolPwrss = 1e-12, optCtrl = list(maxfun = 1e5, rhoend = 1e-10))))`;
    // metaprop(nAGQ = 1) does not pass nAGQ on to rma.glmm and silently returns the nAGQ = 7 fit: use rma.glmm itself.
    if (nAGQ === 1) return `event <- ${v('x')}
n <- ${v('n')}
m <- ${tight}
m; c(lower.predict = m$beta[1] - qt(0.975, m$k - 1) * sqrt(m$se^2 + m$tau2), upper.predict = m$beta[1] + qt(0.975, m$k - 1) * sqrt(m$se^2 + m$tau2))`;
    return `library(meta)
event <- ${v('x')}
n <- ${v('n')}
m <- metaprop(event, n, method = "GLMM")   # rma.glmm(measure = "PLO", method = "ML", nAGQ = 7)
summary(m); c(lower.predict = m$lower.predict, upper.predict = m$upper.predict)   # method.predict = "V": t(k - 1)
# same model, optimiser run to tight convergence:
${tight}`;
  }

  const FIELDS = ['k', 'events', 'total', 'mu', 'se', 'z', 'p', 'ciLo', 'ciHi', 'estimate', 'estimateLo', 'estimateHi', 'tau2', 'tau',
    'piLo', 'piHi', 'predictLo', 'predictHi', 'I2', 'I2Lo', 'I2Hi', 'H', 'HLo', 'HHi', 'I2metafor', 'H2metafor',
    'QE_Wld', 'QE_LRT', 'QE_df', 'QEp_Wld', 'QEp_LRT', 'deviance'];
  function csv(r) {
    const lines = ['quantity,value'];
    lines.push('status,' + r.status, 'nAGQ,' + r.nAGQ);
    if (r.status !== 'ok') { lines.push('reason,' + r.reason); return lines.join('\n') + '\n'; }
    for (const f of FIELDS) lines.push(f + ',' + (typeof r[f] === 'number' ? r[f].toPrecision(17) : r[f]));
    for (const f of ['mu', 'se', 'ciLo', 'ciHi', 'estimate', 'estimateLo', 'estimateHi']) lines.push('common.' + f + ',' + r.common[f].toPrecision(17));
    return lines.join('\n') + '\n';
  }

  const api = { fit, parse, rCode, csv, deviance: (rows, tau, mu, nAGQ) => deviance(validate(rows), tau, mu, nAGQ === 1 ? 1 : 7),
    glmFit: (rows, saturated) => glmFit(validate(rows), saturated), hetQ, FIELDS, REASONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmPropGlmmBrowser = api;
})(typeof window !== 'undefined' ? window : globalThis);
