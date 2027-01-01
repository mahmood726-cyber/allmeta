/* rare-events-glmm/umrs.js: metafor's UM.RS model fitted in the browser (optional panel).
 *
 * metafor::rma.glmm(measure = "OR", model = "UM.RS") with its defaults (metafor 4.8-0, R/rma.glmm.r):
 *   two rows per study (treatment: group1 = 1, group = +1/2; control: group1 = 0, group = -1/2), and
 *   FE  glmer(cbind(x, n - x) ~ -1 + group1 + const + (1 | study))                    sigma2 only
 *   ML  glmer(cbind(x, n - x) ~ -1 + group1 + const + (group || study))              sigma2 and tau2, uncorrelated
 *   QE  glmer(cbind(x, n - x) ~ -1 + group1 + const + study:group1 + (1 | study))    saturated (one log OR per study;
 *       the last study's column is aliased and dropped), started at the FE sigma
 *   all with nAGQ = 1: metafor sets nAGQ to 1 for UM.RS (glmer cannot use more quadrature points for two random
 *   effects), so every objective is lme4's Laplace approximation of -2 log-likelihood (binomial constants included).
 * Reported, as metafor: beta (log OR), se, z, p, CI, tau2, sigma2, I2/H2 (typical within-study variance from the
 * escalc log ORs, +1/2 to all cells of a study with a zero cell), QE.Wld and QE.LRT on k - 1 df, logLik, deviance
 * (-2(ll.ML - ll.QE)), AIC, BIC and AICc with 4 parameters and 2k observations.
 *
 * The page minimises each Laplace objective to convergence by Newton's method (finite-difference derivatives per
 * study, one log OR per study eliminated by a Schur complement in QE). Standard errors follow lme4's vcov(): the
 * fixed-effect block of 2 x inverse finite-difference Hessian of the deviance in (sd parameters, fixed effects),
 * when lme4 computes that Hessian (fewer than 20 parameters, an sd parameter not on its zero bound) and it is
 * positive definite; otherwise lme4's RX approximation (fixed effects given the sd parameters, at the conditional
 * modes). In QE, a study with no events or only events in its treatment arm has an infinite log OR: QE.LRT uses
 * the supremum of the saturated likelihood and QE.Wld its limit (that study's term vanishes), which glmer approaches
 * where it stops the diverging coefficient.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const Stats = node ? require('../shared/stats-qt.js') : root.AlmStats;

  // ---------------------------------------------------------------------------------------------
  // Distribution helpers (upper tails computed directly, double precision).
  function log1pexp(x) { return x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)); }
  function plogis(e) { return e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)); }
  const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; let a = LG[0]; const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularised upper incomplete gamma Q(a, x).
  function gammaQ(a, x) {
    if (!(x > 0)) return 1;
    const lf = -x + a * Math.log(x) - lgamma(a);
    if (x < a + 1) {
      let ap = a, sum = 1 / a, del = sum;
      for (let n = 0; n < 10000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
      return 1 - sum * Math.exp(lf);
    }
    let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (let i = 1; i < 10000; i++) {
      const an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(lf) * h;
  }
  function pchisqUpper(x, df) { return x <= 0 ? 1 : gammaQ(df / 2, x / 2); }
  // 2 * pnorm(-|z|) = erfc(|z| / sqrt 2), via the chi-square(1) tail Q(1/2, z^2/2).
  function pnorm2(z) { return gammaQ(0.5, z * z / 2); }

  // ---------------------------------------------------------------------------------------------
  // Data: metafor drop00 (no events, or only events, in both arms) and complete separation.
  function isCount(v) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0; }
  function lchoose(n, y) { const m = Math.min(y, n - y); let s = 0; for (let i = 0; i < m; i++) s += Math.log((n - i) / (i + 1)); return s; }
  function prepare(rows) {
    const used = [], dropped = [];
    (rows || []).forEach((r, i) => {
      if (!r || ![r.events_T, r.n_T, r.events_C, r.n_C].every(isCount) || r.n_T <= 0 || r.n_C <= 0 || r.events_T > r.n_T || r.events_C > r.n_C)
        throw Error('Row ' + (i + 1) + ': counts must be whole numbers, totals above 0, events no more than totals.');
      const a = r.events_T, b = r.n_T - a, c = r.events_C, d = r.n_C - c;
      const label = r.label != null && String(r.label) !== '' ? String(r.label) : 'study ' + (i + 1);
      if ((a === 0 && c === 0) || (b === 0 && d === 0)) { dropped.push(label); return; }
      used.push({ a, b, c, d, n1: a + b, n2: c + d, label, row: i + 1, lcT: lchoose(a + b, a), lcC: lchoose(c + d, c) });
    });
    return { studies: used, dropped };
  }

  // ---------------------------------------------------------------------------------------------
  // lme4 Laplace objective of one study. obs: [{y, n, lc, eta (fixed part), z: [q]}]; lam: [q] (diagonal Lambda).
  // -2 log dbinom(y; n, p) summed + |u|^2 at the conditional mode u, + log det(I + Lambda'Z'WZ Lambda).
  function rowDev(o, eta) {
    let s = o.lc;
    if (o.y > 0) s -= o.y * log1pexp(-eta);
    if (o.n - o.y > 0) s -= (o.n - o.y) * log1pexp(eta);
    return -2 * s;
  }
  function etaAt(o, lam, u) { let e = o.eta; for (let r = 0; r < lam.length; r++) e += o.z[r] * lam[r] * u[r]; return e; }
  function penDev(obs, lam, u) { let s = 0; for (const o of obs) s += rowDev(o, etaAt(o, lam, u)); for (const v of u) s += v * v; return s; }
  function solveSmall(H, g) {
    if (H.length === 1) return [g[0] / H[0][0]];
    const det = H[0][0] * H[1][1] - H[0][1] * H[1][0];
    return [(H[1][1] * g[0] - H[0][1] * g[1]) / det, (H[0][0] * g[1] - H[1][0] * g[0]) / det];
  }
  // Conditional mode by damped Newton (penalised deviance is convex), then the PIRLS matrix at the mode.
  function mode(obs, lam) {
    const q = lam.length;
    let u = new Array(q).fill(0), f = penDev(obs, lam, u);
    const sys = (uu) => {
      const g = uu.map((v) => 2 * v), H = [];
      for (let r = 0; r < q; r++) { H[r] = new Array(q).fill(0); H[r][r] = 2; }
      for (const o of obs) {
        const p = plogis(etaAt(o, lam, uu)), w = o.n * p * (1 - p), res = o.y - o.n * p;
        for (let r = 0; r < q; r++) {
          const zr = o.z[r] * lam[r]; g[r] -= 2 * res * zr;
          for (let s = 0; s < q; s++) H[r][s] += 2 * w * zr * o.z[s] * lam[s];
        }
      }
      return { g, H };
    };
    for (let it = 0; it < 200; it++) {
      const { g, H } = sys(u), step = solveSmall(H, g);
      let smax = 0, umax = 0;
      for (let r = 0; r < q; r++) { smax = Math.max(smax, Math.abs(step[r])); umax = Math.max(umax, Math.abs(u[r])); }
      if (smax < 1e-13 * (1 + umax)) { u = u.map((v, r) => v - step[r]); f = penDev(obs, lam, u); break; }
      let t = 1, done = false;
      for (let ls = 0; ls < 60; ls++) {
        const un = u.map((v, r) => v - t * step[r]), fn = penDev(obs, lam, un);
        if (fn <= f + 1e-14 * Math.max(1, Math.abs(f))) { u = un; f = fn; done = true; break; }
        t /= 2;
      }
      if (!done) break;
    }
    const M = [], W = obs.map((o) => { const p = plogis(etaAt(o, lam, u)); return o.n * p * (1 - p); });
    for (let r = 0; r < q; r++) { M[r] = new Array(q).fill(0); M[r][r] = 1; }
    obs.forEach((o, j) => { for (let r = 0; r < q; r++) for (let s = 0; s < q; s++) M[r][s] += W[j] * o.z[r] * lam[r] * o.z[s] * lam[s]; });
    return { u, f, W, M };
  }
  function laplace(obs, lam) {
    if (lam.every((l) => l === 0)) { let s = 0; for (const o of obs) s += rowDev(o, o.eta); return s; }
    const m = mode(obs, lam), M = m.M;
    return m.f + Math.log(M.length === 1 ? M[0][0] : M[0][0] * M[1][1] - M[0][1] * M[1][0]);
  }

  // ---------------------------------------------------------------------------------------------
  // The three models. gp: global parameters (sd parameters first); sp: a study's own parameter (QE only).
  // QE is parameterised by each study's own log OR (an equivalent reparameterisation of metafor's
  // group1 + study:group1 columns): its optimum and the Wald statistic of "all study log ORs equal" are the same.
  const MODELS = {
    FE: { P: 3, nsd: 1, lam: (gp) => [Math.abs(gp[0])],
      obs: (s, gp) => [{ y: s.a, n: s.n1, lc: s.lcT, eta: gp[2] + gp[1], z: [1] }, { y: s.c, n: s.n2, lc: s.lcC, eta: gp[2], z: [1] }] },
    ML: { P: 4, nsd: 2, lam: (gp) => [Math.abs(gp[0]), Math.abs(gp[1])],
      obs: (s, gp) => [{ y: s.a, n: s.n1, lc: s.lcT, eta: gp[3] + gp[2], z: [1, 0.5] }, { y: s.c, n: s.n2, lc: s.lcC, eta: gp[3], z: [1, -0.5] }] },
    QE: { P: 2, nsd: 1, lam: (gp) => [Math.abs(gp[0])],
      // a treatment arm with no events or only events: its own log OR is -/+ infinity and the row's likelihood is 1
      obs: (s, gp, sp) => (s.sepT ? [] : [{ y: s.a, n: s.n1, lc: s.lcT, eta: gp[1] + sp, z: [1] }])
        .concat([{ y: s.c, n: s.n2, lc: s.lcC, eta: gp[1], z: [1] }]) }
  };
  function studyObj(M, s, gp, sp) { return laplace(M.obs(s, gp, sp), M.lam(gp)); }
  function total(M, sts, gp, sps) { let f = 0; sts.forEach((s, g) => { f += studyObj(M, s, gp, sps ? sps[g] : 0); }); return f; }

  // Per-study central differences in (globals, own); lme4's deriv12 uses the same formulas with delta = 1e-4.
  function studyDerivs(M, s, gp, sp, own, h) {
    const P = M.P, D = P + (own ? 1 : 0), x0 = own ? gp.concat([sp]) : gp.slice();
    const F = (x) => studyObj(M, s, x.slice(0, P), own ? x[P] : sp);
    const f0 = F(x0), g = new Array(D), H = [];
    for (let i = 0; i < D; i++) H[i] = new Array(D).fill(0);
    for (let i = 0; i < D; i++) {
      const xp = x0.slice(), xm = x0.slice(); xp[i] += h; xm[i] -= h;
      const fp = F(xp), fm = F(xm);
      g[i] = (fp - fm) / (2 * h); H[i][i] = (fp - 2 * f0 + fm) / (h * h);
      for (let j = 0; j < i; j++) {
        const a = x0.slice(), b = x0.slice(), c = x0.slice(), d = x0.slice();
        a[i] += h; a[j] += h; b[i] += h; b[j] -= h; c[i] -= h; c[j] += h; d[i] -= h; d[j] -= h;
        H[i][j] = H[j][i] = (F(a) - F(b) - F(c) + F(d)) / (4 * h * h);
      }
    }
    return { f: f0, g, H };
  }
  // Totals: A (P x P), G (P); per study with an own parameter: B (row P), Dd, Gs.
  function derivs(M, sts, gp, sps, h) {
    const P = M.P, A = [], G = new Array(P).fill(0), per = [];
    let f = 0;
    for (let i = 0; i < P; i++) A[i] = new Array(P).fill(0);
    sts.forEach((s, g) => {
      const own = !!sps && !s.sepT, r = studyDerivs(M, s, gp, sps ? sps[g] : 0, own, h);
      f += r.f;
      for (let i = 0; i < P; i++) { G[i] += r.g[i]; for (let j = 0; j < P; j++) A[i][j] += r.H[i][j]; }
      per.push(own ? { B: r.H[P].slice(0, P), D: r.H[P][P], g: r.g[P] } : null);
    });
    return { f, A, G, per };
  }
  function cholesky(A) {
    const n = A.length, L = [];
    for (let i = 0; i < n; i++) {
      L[i] = new Array(n).fill(0);
      for (let j = 0; j <= i; j++) {
        let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
      }
    }
    return L;
  }
  function solveChol(L, b) {
    const n = b.length, y = new Array(n), x = new Array(n);
    for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
    return x;
  }
  function inverse(A) {            // symmetric (not necessarily definite): Gauss-Jordan with partial pivoting
    const n = A.length, M = A.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (!(Math.abs(M[p][c]) > 0) || !isFinite(M[p][c])) return null;
      [M[c], M[p]] = [M[p], M[c]];
      const piv = M[c][c]; for (let j = 0; j < 2 * n; j++) M[c][j] /= piv;
      for (let r = 0; r < n; r++) if (r !== c && M[r][c] !== 0) { const f = M[r][c]; for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; }
    }
    return M.map((r) => r.slice(n));
  }

  // Levenberg-damped Newton on all parameters; own parameters are eliminated by the Schur complement.
  function minimise(M, sts, gp0, sps0) {
    const P = M.P;
    let gp = gp0.slice(), sps = sps0 ? sps0.slice() : null, f = total(M, sts, gp, sps), lam = 0, conv = false, it;
    for (it = 0; it < 500; it++) {
      const r = derivs(M, sts, gp, sps, 1e-4);
      let accepted = false;
      for (let tries = 0; tries < 60 && !accepted; tries++) {
        const A = r.A.map((row, i) => row.map((v, j) => v + (i === j ? lam : 0))), G = r.G.slice();
        r.per.forEach((p) => { if (!p) return; const d = Math.max(p.D, 1e-8) + lam;
          for (let i = 0; i < P; i++) { G[i] -= p.B[i] * p.g / d; for (let j = 0; j < P; j++) A[i][j] -= p.B[i] * p.B[j] / d; } });
        const L = cholesky(A);
        if (!L) { lam = lam ? lam * 10 : 1e-3; continue; }
        const dg = solveChol(L, G.map((v) => -v));
        const ds = r.per.map((p) => { if (!p) return 0; let s = p.g; for (let i = 0; i < P; i++) s += p.B[i] * dg[i]; return -s / (Math.max(p.D, 1e-8) + lam); });
        let mx = 0; dg.concat(ds).forEach((v) => { mx = Math.max(mx, Math.abs(v)); });
        const sc = mx > 3 ? 3 / mx : 1;
        const gpn = gp.map((v, i) => v + sc * dg[i]), spn = sps ? sps.map((v, g) => v + sc * ds[g]) : null;
        const fn = total(M, sts, gpn, spn);
        if (isFinite(fn) && fn <= f + 1e-12 * Math.max(1, Math.abs(f))) {
          const df = f - fn; gp = gpn; sps = spn; f = fn; accepted = true;
          lam = lam / 10; if (lam < 1e-12) lam = 0;
          if (mx * sc < 1e-9 || (df < 1e-14 * Math.max(1, Math.abs(f)) && mx * sc < 1e-6)) conv = true;
        } else lam = lam ? lam * 10 : 1e-3;
      }
      if (!accepted) { let g = 0; r.G.forEach((v) => { g = Math.max(g, Math.abs(v)); }); r.per.forEach((p) => { if (p) g = Math.max(g, Math.abs(p.g)); }); conv = g < 1e-5; break; }
      if (conv) break;
    }
    for (let i = 0; i < M.nsd; i++) gp[i] = Math.abs(gp[i]);
    // lme4 check.boundary: an sd parameter below 1e-5 is set to 0 when that does not raise the deviance.
    for (let i = 0; i < M.nsd; i++) if (gp[i] < 1e-5 && gp[i] !== 0) {
      const g0 = gp.slice(); g0[i] = 0; const f0 = total(M, sts, g0, sps);
      if (f0 <= f) { gp = g0; f = f0; }
    }
    return { gp, sps, f, conv, iterations: it + 1 };
  }
  function best(M, sts, starts, sps, boundary) {
    let out = boundary || null;
    const candidates = boundary ? [boundary] : [];
    for (const s of starts) { const r = minimise(M, sts, s, sps); if (r.conv && isFinite(r.f)) { candidates.push(r); if (!out || r.f < out.f) out = r; } }
    if (out && boundary) {
      out.candidate_deviances = candidates.map(r => r.f);
      out.multiple_maxima = candidates.some(r => {
        if (Math.abs(r.f - out.f) <= 1e-5 || Math.abs(r.gp[2] - out.gp[2]) <= 1e-3) return false;
        // A zero-tau constrained solution is not a full-model maximum if
        // increasing tau decreases the deviance.
        if (r === boundary) return derivs(M, sts, r.gp, null, 1e-4).A[1][1] >= -1e-5;
        return true;
      });
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------
  // vcov of the fixed effects as lme4: Hessian regime or RX regime (see header). Returns the matrix over the
  // fixed effects (globals after the sd parameters, then own parameters for QE) and the regime used.
  function vcovFixed(M, sts, fit, nfixLme4, forceRX) {
    const P = M.P, nsd = M.nsd, gp = fit.gp, sps = fit.sps;
    const ownIdx = []; sts.forEach((s, g) => { if (sps && !s.sepT) ownIdx.push(g); });
    const N = P + ownIdx.length, nfix = N - nsd;
    const onBound = gp.slice(0, nsd).some((v) => v < 1e-4);      // lme4 optwrap: no derivatives for a singular fit
    if (nsd + nfixLme4 < 20 && !onBound && !forceRX) {
      // lme4 differentiates its deviance with deriv12 (delta 1e-4). Here the same second derivatives come from
      // Richardson-extrapolated central differences (delta 4e-3 and 2e-3): truncation error below 1e-9 and far less
      // rounding noise than delta 1e-4 (which moves the SE by up to ~1e-4 relative where the Hessian is ill-conditioned).
      const r1 = derivs(M, sts, gp, sps, 4e-3), r = derivs(M, sts, gp, sps, 2e-3), H = [], ex = (a, b) => (4 * b - a) / 3;
      for (let i = 0; i < P; i++) for (let j = 0; j < P; j++) r.A[i][j] = ex(r1.A[i][j], r.A[i][j]);
      r.per.forEach((p, g) => { if (!p) return; const q = r1.per[g]; p.D = ex(q.D, p.D); p.B = p.B.map((v, i) => ex(q.B[i], v)); });
      for (let i = 0; i < N; i++) H[i] = new Array(N).fill(0);
      for (let i = 0; i < P; i++) for (let j = 0; j < P; j++) H[i][j] = r.A[i][j];
      ownIdx.forEach((g, m) => { const p = r.per[g]; H[P + m][P + m] = p.D; for (let i = 0; i < P; i++) H[i][P + m] = H[P + m][i] = p.B[i]; });
      const Hi = inverse(H);
      if (Hi) {
        const V = []; for (let i = 0; i < nfix; i++) { V[i] = []; for (let j = 0; j < nfix; j++) V[i][j] = Hi[nsd + i][nsd + j] + Hi[nsd + j][nsd + i]; }
        if (V.every((row) => row.every(isFinite)) && cholesky(V)) return { V, method: 'hessian' };
      }
    }
    // RX: X'WX - X'WZ Lambda (Lambda'Z'WZ Lambda + I)^{-1} Lambda'Z'WX at the conditional modes.
    const lam = M.lam(gp), q = lam.length, I = [];
    for (let i = 0; i < nfix; i++) I[i] = new Array(nfix).fill(0);
    sts.forEach((s, g) => {
      const obs = M.obs(s, gp, sps ? sps[g] : 0);
      const W = lam.every((l) => l === 0) ? obs.map((o) => { const p = plogis(o.eta); return o.n * p * (1 - p); }) : mode(obs, lam).W;
      const C = []; for (let r = 0; r < q; r++) { C[r] = new Array(q).fill(0); C[r][r] = 1; }
      obs.forEach((o, j) => { for (let r = 0; r < q; r++) for (let t = 0; t < q; t++) C[r][t] += W[j] * o.z[r] * lam[r] * o.z[t] * lam[t]; });
      const Ci = inverse(C);
      // design rows over the fixed effects; FE/ML: (trt, const); QE: (const, own log OR of this study)
      const m = ownIdx.indexOf(g);
      const X = obs.map((o, j) => { const x = new Array(nfix).fill(0);
        if (M === MODELS.QE) { x[0] = 1; if (o.z.length && j === 0 && !s.sepT && m >= 0) x[1 + m] = 1; }
        else { x[1] = 1; if (j === 0) x[0] = 1; }
        return x; });
      const XWZ = []; for (let i = 0; i < nfix; i++) { XWZ[i] = new Array(q).fill(0); obs.forEach((o, j) => { for (let r = 0; r < q; r++) XWZ[i][r] += W[j] * X[j][i] * o.z[r] * lam[r]; }); }
      for (let i = 0; i < nfix; i++) for (let k = 0; k < nfix; k++) {
        let v = 0; obs.forEach((o, j) => { v += W[j] * X[j][i] * X[j][k]; });
        for (let r = 0; r < q; r++) for (let t = 0; t < q; t++) v -= XWZ[i][r] * Ci[r][t] * XWZ[k][t];
        I[i][k] += v;
      }
    });
    const V = inverse(I);
    return { V, method: 'RX' };
  }

  // ---------------------------------------------------------------------------------------------
  function fit(rows, opts) {
    opts = opts || {};
    const level = opts.level == null ? 95 : Number(opts.level);
    if (!(level > 0 && level < 100)) throw Error('Confidence level must be between 0 and 100.');
    if (level < 1) throw Error('Type the confidence level in per cent, e.g. 95 (metafor would read ' + level + ' as a proportion).');
    const pr = prepare(rows), sts = pr.studies, k = sts.length;
    if (k < 2) throw Error('UM.RS needs at least 2 studies after removing studies with no events, or only events, in both arms (found ' + k + ').');
    // Separation. With fixed study intercepts every study having an odds ratio of 0 (or every one of infinity) would
    // be enough, but UM.RS's intercepts are random: moving them far apart costs the Laplace log-determinant without
    // bound, so the likelihood keeps a finite maximum (metafor fits A 0/20 vs 5/20, B 5/20 vs 20/20: log OR -5.36).
    // It has none only when one fixed-effect direction alone improves every row: the treatment log OR to -/+infinity
    // (no events, or only events, in every treatment arm), or the same with the common intercept (every control arm).
    if (['a', 'b', 'c', 'd'].some((x) => sts.every((s) => s[x] === 0)))
      throw Error('Complete separation: every study used has no events (or only events) in the same arm, so no finite estimate exists.');
    sts.forEach((s) => { s.sepT = s.a === 0 || s.b === 0; });
    const lor = sts.map((s) => Math.log((s.a + 0.5) * (s.d + 0.5) / ((s.b + 0.5) * (s.c + 0.5))));
    const mean = (v) => v.reduce((x, y) => x + y, 0) / v.length;
    const th0 = mean(lor), mu0 = mean(sts.map((s) => Math.log((s.c + 0.5) / (s.d + 0.5))));
    // FE (sigma only), ML (sigma, tau), QE (saturated)
    const fe = best(MODELS.FE, sts, [[1, th0, mu0], [0.3, th0, mu0], [2, th0, mu0]]);
    if (!fe) throw Error('The fixed-effect (sigma only) model did not converge; use R to diagnose this dataset.');
    const boundary = { gp: [fe.gp[0], 0, fe.gp[1], fe.gp[2]], sps: null, f: fe.f, conv: true };
    const ml = best(MODELS.ML, sts, [[fe.gp[0], 0.5, fe.gp[1], fe.gp[2]], [fe.gp[0], 0.1, fe.gp[1], fe.gp[2]], [fe.gp[0] || 1, 1, fe.gp[1], fe.gp[2]], [fe.gp[0] || 1, 2, th0, mu0]], null, boundary);
    if (!ml) throw Error('The ML model did not converge; use R to diagnose this dataset.');
    const sp0 = sts.map((s, g) => (s.sepT ? 0 : lor[g]));
    const qe = best(MODELS.QE, sts, [[fe.gp[0], fe.gp[2]], [fe.gp[0] || 1, mu0]], sp0);

    const V = vcovFixed(MODELS.ML, sts, ml, 2);
    const beta = ml.gp[2], se = Math.sqrt(V.V[0][0]), z = beta / se, crit = -Stats.qnorm((1 - level / 100) / 2);
    const tau2 = ml.gp[1] * ml.gp[1], sigma2 = ml.gp[0] * ml.gp[0];
    // I2 / H2 from escalc(measure = "OR") with add = 1/2, to = "only0": vt = (k - 1) / tr(P)
    const vi = sts.map((s) => { const z0 = s.a === 0 || s.b === 0 || s.c === 0 || s.d === 0 ? 0.5 : 0;
      return 1 / (s.a + z0) + 1 / (s.b + z0) + 1 / (s.c + z0) + 1 / (s.d + z0); });
    const sw = vi.reduce((x, v) => x + 1 / v, 0);
    let prefix = 0, cross = 0;
    for (const v of vi) { const w = 1 / v; cross += w * prefix; prefix += w; }
    const vt = (k - 1) / (2 * (cross / sw));
    const llML = -ml.f / 2, llFE = -fe.f / 2, llQE = qe ? -qe.f / 2 : NaN, parms = 4, n = 2 * k;
    let QEW = null, QEWnote = null;
    const sepLabels = sts.filter((s) => s.sepT).map((s) => s.label);
    if (!qe) QEWnote = 'The saturated model did not converge.';
    else {
      // Wald test that all study log ORs are equal (metafor: the study:group1 contrasts, the last aliased), written in
      // the contrast-free form th' (V^-1 - V^-1 1 1' V^-1 / 1'V^-1 1) th. A study whose treatment arm has no events or
      // only events has an infinite own log OR whose variance grows faster than its square: its term vanishes in the
      // limit, which is what glmer approaches when it stops that coefficient near +/-30. The statistic is then the
      // homogeneity Wald of the remaining studies (still on k - 1 df, as metafor).
      // With a diverging coefficient glmer's finite-difference Hessian has ~0 curvature along it, is not positive
      // definite, and lme4's vcov falls back to RX: so does the page.
      const Vq = vcovFixed(MODELS.QE, sts, qe, k + 1, sepLabels.length > 0).V, fin = [];
      sts.forEach((s, g) => { if (!s.sepT) fin.push(qe.sps[g]); });
      const m = fin.length, VF = Vq ? fin.map((_, i) => fin.map((__, j) => Vq[1 + i][1 + j])) : null, L = VF && cholesky(VF);
      if (m < 2) QEW = 0;
      else if (!L) QEWnote = 'The saturated model\'s Hessian could not be inverted.';
      else {
        const x = solveChol(L, fin), w = solveChol(L, fin.map(() => 1));
        const a = fin.reduce((t, v, i) => t + v * x[i], 0), b = fin.reduce((t, v, i) => t + v * w[i], 0), c = w.reduce((t, v) => t + v, 0);
        QEW = Math.max(0, a - b * b / c);
      }
      if (sepLabels.length && QEW != null) QEWnote = 'Limit as the infinite log OR of ' + sepLabels.join(', ') + ' (no events, or only events, in the treatment arm) diverges; R prints the value where glmer stopped, close to this.';
    }
    const QEL = qe ? Math.max(0, -2 * (llFE - llQE)) : null;
    const cut = (v) => (v == null || !isFinite(v) ? null : v);
    return {
      model: 'UM.RS', k, dropped: pr.dropped, level,
      multiple_maxima: ml.multiple_maxima, candidate_deviances: ml.candidate_deviances,
      beta, se, zval: z, pval: pnorm2(z), ci_lb: beta - crit * se, ci_ub: beta + crit * se,
      OR: Math.exp(beta), OR_lb: Math.exp(beta - crit * se), OR_ub: Math.exp(beta + crit * se),
      tau2, sigma2, I2: 100 * tau2 / (vt + tau2), H2: tau2 / vt + 1,
      QE_df: k - 1, QE_Wld: cut(QEW), QEp_Wld: QEW == null ? null : pchisqUpper(QEW, k - 1), QE_Wld_note: QEWnote,
      QE_LRT: cut(QEL), QEp_LRT: QEL == null ? null : pchisqUpper(QEL, k - 1),
      ll: llML, dev: qe ? -2 * (llML - llQE) : null, AIC: -2 * llML + 2 * parms, BIC: -2 * llML + parms * Math.log(n),
      AICc: -2 * llML + 2 * parms * Math.max(n, parms + 2) / (Math.max(n, parms + 2) - parms - 1),
      ll_FE: llFE, ll_QE: cut(llQE), se_method: V.method,
      singular: ml.gp[0] < 1e-4 || ml.gp[1] < 1e-4,
      params: { sigma: ml.gp[0], tau: ml.gp[1], beta, intercept: ml.gp[3] }
    };
  }

  // metafor call for the same rows (shown with the result, and run by "Check in R").
  function rScript(rows, page) {
    // the confidence level the page used (metafor's level = 95 is the default; it sets ci.lb / ci.ub)
    const lev = page && page.level != null ? Number(page.level) : 95;
    const pr = rows.map((r) => [r.events_T, r.n_T - r.events_T, r.events_C, r.n_C - r.events_C]);
    const col = (j) => 'c(' + pr.map((r) => r[j]).join(', ') + ')';
    const lines = ['library(metafor)   # needs lme4',
      'ai <- ' + col(0), 'bi <- ' + col(1), 'ci <- ' + col(2), 'di <- ' + col(3),
      '# metafor sets nAGQ to 1 (Laplace) for UM.RS and says so in a warning',
      'res <- rma.glmm(measure = "OR", ai = ai, bi = bi, ci = ci, di = di, level = ' + lev + ', model = "UM.RS")',
      'print(res)'];
    if (page) {
      const f = (v) => (v == null || !isFinite(v) ? 'NA' : v.toPrecision(15));
      lines.push('# With lme4\'s default PIRLS tolerance (1e-7) glmer\'s log-likelihood is not the converged Laplace value and its',
        '# finite-difference Hessian (hence the SE) can move by ~1e-2; the comparison uses a tight glmer control.',
        'tight <- NULL',
        'for (tp in c(1e-12, 1e-11, 1e-10)) if (is.null(tight) || is.na(tight$QE.LRT)) {   # until every glmer fit succeeds',
        '  t2 <- tryCatch(rma.glmm(measure = "OR", ai = ai, bi = bi, ci = ci, di = di, level = ' + lev + ', model = "UM.RS",',
        '    control = list(glmerCtrl = list(optimizer = "bobyqa", tolPwrss = tp, optCtrl = list(rhoend = 1e-10, maxfun = 1e5)))), error = function(e) NULL)',
        '  if (!is.null(t2)) tight <- t2',
        '}',
        'ref <- if (is.null(tight)) res else tight',
        'page <- c(beta = ' + f(page.beta) + ', se = ' + f(page.se) + ', tau2 = ' + f(page.tau2) + ', sigma2 = ' + f(page.sigma2) +
        ', ci.lb = ' + f(page.ci_lb) + ', ci.ub = ' + f(page.ci_ub) +
        ', ll = ' + f(page.ll) + ', QE.LRT = ' + f(page.QE_LRT) + ', QE.Wld = ' + f(page.QE_Wld) + ')',
        'r <- c(beta = ref$beta[1], se = ref$se, tau2 = ref$tau2, sigma2 = ref$sigma2, ci.lb = ref$ci.lb, ci.ub = ref$ci.ub, ll = ref$fit.stats["ll", "ML"], QE.LRT = ref$QE.LRT, QE.Wld = ref$QE.Wld)',
        'tol <- c(1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 2e-3)   # QE.Wld: glmer\'s Hessian of the saturated model is noisier',
        'print(cbind(page = page, R = r, rel.diff = (page - r) / pmax(1, abs(r))))',
        'ok <- abs(page - r) <= tol * pmax(1, abs(r)) | (is.na(page) & is.na(r))',
        'cat(if (all(ok, na.rm = TRUE)) "MATCH (|page - R| <= tol * max(1, |R|))" else paste("DIFFERS:", paste(names(r)[!ok], collapse = ", ")), "\\n")',
        'if (r["ll"] < page["ll"] - 1e-6) cat("Note: the page reached a higher log-likelihood than glmer (by", page["ll"] - r["ll"], ").\\n")');
    }
    return lines.join('\n');
  }

  const studiesOf = (rows) => { const p = prepare(rows); p.studies.forEach((s) => { s.sepT = s.a === 0 || s.b === 0; }); return p.studies; };
  // For validation: the Laplace objective (-2 log-likelihood) and lme4's vcov at given parameters (R's order:
  // FE [sigma, trt, const], ML [sigma, tau, trt, const], QE [sigma, const] + one log OR per study).
  const api = { fit, rScript, _prepare: prepare,
    _objective: (model, rows, gp, sps) => total(MODELS[model], studiesOf(rows), gp, sps || null),
    _vcov: (model, rows, gp, sps, nfix) => vcovFixed(MODELS[model], studiesOf(rows), { gp, sps: sps || null }, nfix) };

  // ---------------------------------------------------------------------------------------------
  // Optional panel: copies the Studies box, fits on request, clears when any input changes.
  function parseStudies(text) {
    const rows = [];
    String(text).split(/\r\n|\r|\n/).forEach((line, i) => {
      const t = line.trim(); if (!t || t.startsWith('#')) return;
      const p = t.split(/\s*,\s*/);
      // header row: remembered (rows.header) so the panel can say which line it did not read as a study
      if (!rows.length && !rows.header && p.length === 5 && p.slice(1).every((s) => !/\d/.test(s))) { rows.header = { line: i + 1, text: t }; return; }
      if (p.length !== 5) throw Error('Line ' + (i + 1) + ': expected label, events_T, n_T, events_C, n_C.');
      if (!p.slice(1).every((s) => /^\d+$/.test(s) && Number.isSafeInteger(Number(s)))) throw Error('Line ' + (i + 1) + ': counts must be whole non-negative numbers.');
      const v = p.slice(1).map(Number);
      rows.push({ label: p[0], events_T: v[0], n_T: v[1], events_C: v[2], n_C: v[3] });
    });
    return rows;
  }
  api.parseStudies = parseStudies;
  function mount() {
    const doc = root.document, section = doc.createElement('section');
    section.className = 'panel'; section.id = 'umrs-panel'; section.setAttribute('data-alm-noautosave', ''); section.setAttribute('aria-label', 'UM.RS in-browser fit');
    const details = doc.createElement('details'); section.appendChild(details);
    const el = (tag, text, parent) => { const e = doc.createElement(tag); if (text) e.textContent = text; (parent || details).appendChild(e); return e; };
    el('summary', 'UM.RS: random study effects, fitted in the browser');
    el('p', 'metafor rma.glmm(measure = "OR", model = "UM.RS") with its defaults: random study intercepts (sigma²) and an independent random treatment effect (tau²), Laplace approximation (metafor sets nAGQ = 1 for this model), the same Wald and likelihood-ratio heterogeneity tests. The results above are unchanged. Compared with metafor 4.8-0 / lme4 2.0-1 on the page fixtures and 27 analyses of 17 metadat datasets: within 2.5e-5 (relative) of metafor with a tight glmer control. With metafor\'s defaults glmer stops its inner (PIRLS) iterations early, so its SE can differ by up to about 1e-2; the R check below refits tightly.');
    const lab = el('label', 'Studies (label, events_T, n_T, events_C, n_C)'); const ta = el('textarea', '', lab); ta.rows = 8; ta.id = 'umrs-src';
    ta.setAttribute('aria-label', 'UM.RS study data');
    const copy = el('button', 'Copy current Studies'); copy.type = 'button'; copy.id = 'umrs-copy-src';
    const ll = el('label', 'Confidence level (%) '); const lv = el('input', '', ll); lv.type = 'text'; lv.value = '95'; lv.id = 'umrs-level';
    const run = el('button', 'Fit UM.RS'); run.type = 'button'; run.id = 'umrs-run';
    const out = el('div'); out.id = 'umrs-out'; out.setAttribute('role', 'status');
    let last = null;
    root.__almLastRareUMRS = () => last;
    const clear = (msg) => { last = null; out.replaceChildren(); el('p', msg, out); };
    const seed = () => { const src = doc.getElementById('src'); ta.value = src ? src.value : ''; };
    let seeded = false;
    details.addEventListener('toggle', () => { if (details.open && !seeded) { if (!ta.value) seed(); seeded = true; } });
    copy.addEventListener('click', () => { seed(); clear('Inputs changed: press Fit UM.RS.'); });
    ta.addEventListener('input', () => clear('Inputs changed: press Fit UM.RS.'));
    lv.addEventListener('input', () => clear('Inputs changed: press Fit UM.RS.'));
    run.addEventListener('click', () => {
      out.replaceChildren(); last = null;
      let rows, r;
      try { rows = parseStudies(ta.value); r = fit(rows, { level: lv.value }); } catch (e) { el('p', 'Not fitted: ' + e.message, out); return; }
      const fmt = (v, d) => (v == null || !isFinite(v) ? 'NA' : Math.abs(v) >= 1e-4 || v === 0 ? v.toFixed(d) : v.toExponential(2));
      const fp = (v) => (v == null || !isFinite(v) ? 'NA' : v < 1e-4 ? (v < 1e-16 ? '<1e-16' : v.toExponential(2)) : v.toFixed(4));
      const table = el('table', '', out); el('caption', 'UM.RS (k = ' + r.k + ')', table);
      const body = el('tbody', '', table);
      const add = (k2, v) => { const tr = el('tr', '', body); const th = el('th', k2, tr); th.scope = 'row'; el('td', v, tr); };
      add('log OR (estimate)', fmt(r.beta, 4)); add('SE', fmt(r.se, 4)); add('z', fmt(r.zval, 4)); add('p', fp(r.pval));
      add(r.level + '% CI (log OR)', fmt(r.ci_lb, 4) + ' to ' + fmt(r.ci_ub, 4));
      add('OR (' + r.level + '% CI)', fmt(r.OR, 4) + ' (' + fmt(r.OR_lb, 4) + ' to ' + fmt(r.OR_ub, 4) + ')');
      add('tau² (treatment effect)', fmt(r.tau2, 4)); add('sigma² (study intercepts)', fmt(r.sigma2, 4));
      add('I² (%)', fmt(r.I2, 2)); add('H²', fmt(r.H2, 4));
      add('Wald-type test for heterogeneity', r.QE_Wld == null ? 'NA. ' + (r.QE_Wld_note || '') : 'QE = ' + fmt(r.QE_Wld, 4) + ', df = ' + r.QE_df + ', p = ' + fp(r.QEp_Wld) + (r.QE_Wld_note ? '. ' + r.QE_Wld_note : ''));
      add('Likelihood-ratio test for heterogeneity', r.QE_LRT == null ? 'NA' : 'QE = ' + fmt(r.QE_LRT, 4) + ', df = ' + r.QE_df + ', p = ' + fp(r.QEp_LRT));
      add('logLik / deviance', fmt(r.ll, 4) + ' / ' + fmt(r.dev, 4));
      add('AIC / BIC / AICc', fmt(r.AIC, 4) + ' / ' + fmt(r.BIC, 4) + ' / ' + fmt(r.AICc, 4));
      add('SE method (lme4 vcov)', r.se_method === 'hessian' ? 'finite-difference Hessian' : 'RX approximation (singular fit, or Hessian not positive definite)');
      if (rows.header) el('p', 'Line ' + rows.header.line + ' (“' + rows.header.text + '”) was read as a row of column names and is not a study.', out);
      if (r.dropped.length) el('p', 'Not used (no events, or only events, in both arms; metafor drop00): ' + r.dropped.join(', ') + '.', out);
      if (r.singular) el('p', 'Boundary fit: tau² or sigma² is (near) 0, as lme4 reports "boundary (singular) fit".', out);
      if (r.multiple_maxima) el('p', 'Two or more likelihood maxima were found. The highest likelihood is shown after comparing several starts and the zero-heterogeneity fit. R (rma.glmm or glmer) can stop at the other one and then prints a different result.', out);
      const pre = el('pre', rScript(rows, r), out); pre.id = 'umrs-rcode'; pre.style.whiteSpace = 'pre-wrap';
      const dl = el('button', 'Download results (JSON)', out); dl.type = 'button';
      dl.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = doc.createElement('a');
        a.href = url; a.download = 'rare-events-UM-RS.json'; doc.body.appendChild(a); a.click();
        setTimeout(() => { doc.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
      });
      last = r;
    });
    const src = doc.getElementById('src');
    if (src) src.addEventListener('input', () => { if (last) clear('The Studies box changed: press Copy current Studies, then Fit UM.RS.'); });
    doc.body.appendChild(section);
  }
  if (node) module.exports = api;
  else { root.AlmRareUMRS = api; if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', mount); else mount(); }
})(typeof window !== 'undefined' ? window : globalThis);
