/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: mvmeta 1.0.3 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* multivariate-ma/estimators.js — alternative between-study covariance estimators (ML, method of moments,
 * variance components), study-specific estimates (BLUPs), random-effect deviations and residuals for the
 * bivariate intercept-only model of shared/multivariate-ma.js. Pure: no DOM, no state.
 *
 * compute(rows, fit, levelPct)
 *   rows: [{ y:[y1,y2], v:[v1,v2], cov }] (the rows the page fit used); fit: AlmMultivariate.fit() result (REML);
 *   levelPct: confidence / prediction level in percent, 0 < level < 100.
 * Definitions follow the R packages (intercept-only, every study reports both outcomes):
 *   REML   the page's existing fit (unchanged)
 *   ML     mvmeta(method="ml"): maximises -1/2 sum[log|S_i+G| + r_i'(S_i+G)^-1 r_i] - k log(2 pi), mu = GLS(G),
 *          over positive-semidefinite G (Cholesky parameters; several starts, Nelder-Mead, Newton polish and
 *          the boundary candidates G = 0, one variance 0, rank one, compared on the same objective)
 *   MM     mvmeta.mm (multivariate DerSimonian-Laird, Jackson, White & Riley 2010), transcribed; negative
 *          eigenvalues of G floored at sqrt(.Machine$double.eps) as mvmeta's set.negeigen
 *   VC     mvmeta.vc with vc.adj = TRUE, reltol = sqrt(eps), maxiter = 100, transcribed; as in mvmeta the
 *          means and their vcov come from the GLS of the last iteration (the G before the final update)
 *   BLUP   point value as mvmeta::blup: mu + A_i r_i, A_i = G(S_i+G)^-1. Its error variance is that of the linear
 *          predictor of mu + u_i: (I - A_i) vcov(mu) (I - A_i)' + G - A_i G (univariate: lambda v + (1 - lambda)^2
 *          Var(mu-hat), as metafor::blup). PI = BLUP +- z SE. mvmeta::blup and mixmeta::blup use
 *          vcov(mu) + G - A_i G, which leaves out the shrinkage of the pooled mean's error and is too wide in most cases, too narrow in some
 *          (mixmeta 1.2.2 fault register, row 5); the page does not follow them here.
 *   deviation  A_i r_i (as mixmeta::blup(type="residual")), error variance G - A_i G + A_i vcov(mu) A_i'
 *          (metafor::ranef on rma.mv). mixmeta's SE, from G - A_i G alone, omits the pooled mean's error.
 *   residuals (REML) metafor residuals.rma / rstandard.rma.mv: raw y - mu, Pearson e/sqrt(diag(S_i+G)),
 *          standardized e/sqrt(diag(S_i+G-C)), cluster X2_i = e_i'(S_i+G-C)^-1 e_i, C = vcov(mu)
 */
(function (global) {
  "use strict";
  var EPS = 2.220446049250313e-16, SQEPS = Math.sqrt(EPS);
  function req(name, path) {
    if (global[name]) return global[name];
    if (typeof require === "function") return require(path);
    throw new Error(name + " is not loaded");
  }
  // ---- 2x2 helpers ----
  // Scale-safe 2x2 determinant and inverse: work on M / s, s = max |m_ij|, so neither overflows nor underflows.
  function scl(M) { return Math.max(Math.abs(M[0][0]), Math.abs(M[0][1]), Math.abs(M[1][0]), Math.abs(M[1][1])); }
  function inv2(M) {
    var s = scl(M); if (!(s > 0 && Number.isFinite(s))) return null;
    var a = M[0][0] / s, b = M[0][1] / s, c = M[1][0] / s, e = M[1][1] / s, d = a * e - b * c;
    if (!(Number.isFinite(d) && d !== 0)) return null;
    return [[e / d / s, -b / d / s], [-c / d / s, a / d / s]];
  }
  function logdet2(M) { var s = scl(M), d = (M[0][0] / s) * (M[1][1] / s) - (M[0][1] / s) * (M[1][0] / s); return 2 * Math.log(s) + Math.log(d); }
  function mul(A, B) { return [[A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]], [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]]]; }
  function add(A, B) { return [[A[0][0] + B[0][0], A[0][1] + B[0][1]], [A[1][0] + B[1][0], A[1][1] + B[1][1]]]; }
  function sub(A, B) { return [[A[0][0] - B[0][0], A[0][1] - B[0][1]], [A[1][0] - B[1][0], A[1][1] - B[1][1]]]; }
  function scal(A, s) { return [[A[0][0] * s, A[0][1] * s], [A[1][0] * s, A[1][1] * s]]; }
  function mv(A, x) { return [A[0][0] * x[0] + A[0][1] * x[1], A[1][0] * x[0] + A[1][1] * x[1]]; }
  function S_(r) { return [[r.v[0], r.cov], [r.cov, r.v[1]]]; }
  var I2 = [[1, 0], [0, 1]], Z2 = [[0, 0], [0, 0]];
  function isPD(M) { var s = scl(M); return M[0][0] > 0 && s > 0 && Number.isFinite(s) && (M[0][0] / s) * (M[1][1] / s) - (M[0][1] / s) * (M[1][0] / s) > 0; }

  // GLS of the two means given G. Returns null when some S_i + G is not positive definite.
  function gls(rows, G) {
    var sumW = [[0, 0], [0, 0]], sumWy = [0, 0], Ws = [], ld = 0;
    for (var i = 0; i < rows.length; i++) {
      var V = add(S_(rows[i]), G); if (!isPD(V)) return null;
      var W = inv2(V); if (!W) return null;
      Ws.push(W); ld += logdet2(V);
      var wy = mv(W, rows[i].y); sumWy[0] += wy[0]; sumWy[1] += wy[1]; sumW = add(sumW, W);
    }
    var C = inv2(sumW); if (!C) return null;
    return { mu: mv(C, sumWy), C: C, Ws: Ws, logdet: ld };
  }
  // ---- ML ----
  function mlObj(rows, G) {
    var g = gls(rows, G); if (!g) return Infinity;
    var q = 0;
    for (var i = 0; i < rows.length; i++) { var r = [rows[i].y[0] - g.mu[0], rows[i].y[1] - g.mu[1]], u = mv(g.Ws[i], r); q += r[0] * u[0] + r[1] * u[1]; }
    return 0.5 * (g.logdet + q);
  }
  function mlGradG(rows, G) { // d obj / d (G11, G12, G22), G12 as one parameter
    var g = gls(rows, G); if (!g) return null;
    var f11 = 0, f12 = 0, f22 = 0;
    for (var i = 0; i < rows.length; i++) {
      var W = g.Ws[i], r = [rows[i].y[0] - g.mu[0], rows[i].y[1] - g.mu[1]], u = mv(W, r);
      f11 += 0.5 * (W[0][0] - u[0] * u[0]); f22 += 0.5 * (W[1][1] - u[1] * u[1]); f12 += W[0][1] - u[0] * u[1];
    }
    return [f11, f12, f22];
  }
  function fromX(x) { var a = x[0], b = x[1], c = x[2]; return [[a * a, a * b], [a * b, b * b + c * c]]; }
  function gradX(rows, x) {
    var f = mlGradG(rows, fromX(x)); if (!f) return null;
    return [2 * x[0] * f[0] + x[1] * f[1], x[0] * f[1] + 2 * x[1] * f[2], 2 * x[2] * f[2]];
  }
  function nelderMead(f, x0, step, maxit) {
    var n = x0.length, S = [x0.slice()], F, it, j;
    for (j = 0; j < n; j++) { var p = x0.slice(); p[j] += step[j]; S.push(p); }
    F = S.map(f);
    for (it = 0; it < maxit; it++) {
      var idx = F.map(function (v, q) { return q; }).sort(function (a, b) { return F[a] - F[b]; });
      S = idx.map(function (q) { return S[q]; }); F = idx.map(function (q) { return F[q]; });
      if (Math.abs(F[n] - F[0]) <= 1e-15 * Math.max(1, Math.abs(F[0]))) break;
      var c = new Array(n).fill(0); for (var s = 0; s < n; s++) for (j = 0; j < n; j++) c[j] += S[s][j] / n;
      var xr = c.map(function (v, q) { return 2 * v - S[n][q]; }), fr = f(xr);
      if (fr < F[0]) { var xe = c.map(function (v, q) { return v + 2 * (xr[q] - v); }), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
      else { var xc = c.map(function (v, q) { return v + 0.5 * (S[n][q] - v); }), fc = f(xc);
        if (fc < F[n]) { S[n] = xc; F[n] = fc; }
        else for (s = 1; s <= n; s++) { S[s] = S[s].map(function (v, q) { return S[0][q] + 0.5 * (v - S[0][q]); }); F[s] = f(S[s]); } }
    }
    var b = 0; for (j = 1; j <= n; j++) if (F[j] < F[b]) b = j;
    return { x: S[b], f: F[b] };
  }
  function solveN(A, b) { // Gaussian elimination with partial pivoting; null if (near) singular
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); }), i, j, c, mx = 0;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) mx = Math.max(mx, Math.abs(A[i][j]));
    if (!(mx > 0) || !Number.isFinite(mx)) return null;
    for (c = 0; c < n; c++) {
      var p = c; for (i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
      if (Math.abs(M[p][c]) <= 1e-13 * mx) return null;
      var t = M[c]; M[c] = M[p]; M[p] = t;
      for (i = c + 1; i < n; i++) { var f = M[i][c] / M[c][c]; for (j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
    }
    var x = new Array(n).fill(0);
    for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }
  // Newton polish on the free coordinates (mask) of the Cholesky vector, Hessian by central differences of
  // the analytic gradient, Levenberg damping when it is not positive definite; a step is accepted only if the
  // objective does not rise and the gradient shrinks.
  function polish(rows, x, mask, scale) {
    var f = function (z) { return mlObj(rows, fromX(z)); };
    var g = function (z) { var q = gradX(rows, z); return q ? mask.map(function (j) { return q[j]; }) : null; };
    var put = function (z, d, r) { var y = z.slice(); mask.forEach(function (j, q) { y[j] -= r * d[q]; }); return y; };
    for (var it = 0; it < 100; it++) {
      var g0 = g(x); if (!g0) break; var gmax = Math.max.apply(null, g0.map(Math.abs)); if (gmax < 1e-14) break;
      var H = mask.map(function (j) {
        var h = 1e-6 * Math.max(scale, Math.abs(x[j])), xp = x.slice(), xm = x.slice(); xp[j] += h; xm[j] -= h;
        var gp = g(xp), gm = g(xm); return gp && gm ? gp.map(function (v, q) { return (v - gm[q]) / (2 * h); }) : null;
      });
      if (H.some(function (r) { return !r; })) break;
      H = H.map(function (r, a) { return r.map(function (v, b) { return 0.5 * (v + H[b][a]); }); });
      var tr = H.reduce(function (s, r, a) { return s + Math.abs(r[a]); }, 0) / mask.length || 1, lam = 0, acc = false;
      for (var tries = 0; tries < 12 && !acc; tries++) {
        var Hd = H.map(function (r, a) { return r.map(function (v, b) { return a === b ? v + lam : v; }); }), st = solveN(Hd, g0);
        var f0 = f(x);
        if (st) for (var e = 0; e <= 30; e++) {
          var xn = put(x, st, Math.pow(2, -e)), fn = f(xn), gn = g(xn);
          if (Number.isFinite(fn) && fn <= f0 + 1e-15 * Math.max(1, Math.abs(f0)) && gn && Math.max.apply(null, gn.map(Math.abs)) < gmax) { x = xn; acc = true; break; }
        }
        lam = lam === 0 ? 1e-10 * tr : lam * 100;
      }
      if (!acc) break;
    }
    return { x: x, f: mlObj(rows, fromX(x)) };
  }
  function fitML(rows, startGs) {
    var k = rows.length, scale = 0;
    rows.forEach(function (r) { scale += (r.v[0] + r.v[1]) / (2 * k); }); scale = Math.sqrt(scale);
    var obj = function (x) { return mlObj(rows, fromX(x)); };
    var cands = [];
    var chol = function (G) {
      var a = Math.sqrt(Math.max(G[0][0], 1e-8 * scale * scale)), b = G[0][1] / a, c2 = G[1][1] - b * b;
      return [a, b, Math.sqrt(Math.max(c2, 1e-8 * scale * scale))];
    };
    startGs.forEach(function (G) {
      var x0 = chol(G), step = x0.map(function (v) { return Math.max(0.05 * Math.abs(v), 0.05 * scale); });
      var nm = nelderMead(obj, x0, step, 2000); cands.push(polish(rows, nm.x, [0, 1, 2], scale));
    });
    cands.sort(function (u, w) { return u.f - w.f; });
    var best = cands[0], dim = 3;
    // boundary candidates: one variance zero (1 parameter), rank one (2 parameters), G = 0
    var bnd = [{ mask: [1], x: [0, Math.sqrt(Math.max(best.x[1] * best.x[1] + best.x[2] * best.x[2], scale * scale * 1e-4)), 0], dim: 1 },
               { mask: [0], x: [Math.max(Math.abs(best.x[0]), scale * 1e-2), 0, 0], dim: 1 },
               { mask: [0, 1], x: [Math.max(Math.abs(best.x[0]), scale * 1e-2), best.x[1], 0], dim: 2 }];
    bnd.forEach(function (bc) {
      var sub = function (z) { var x = [0, 0, 0]; bc.mask.forEach(function (j, q) { x[j] = z[q]; }); return obj(x); };
      var z0 = bc.mask.map(function (j) { return bc.x[j]; }), nm = nelderMead(sub, z0, z0.map(function (v) { return Math.max(0.05 * Math.abs(v), 0.05 * scale); }), 2000);
      var x = [0, 0, 0]; bc.mask.forEach(function (j, q) { x[j] = nm.x[q]; });
      var p = polish(rows, x, bc.mask, scale);
      if (p.f <= best.f + 1e-13 * Math.max(1, Math.abs(best.f)) && (p.f < best.f || bc.dim < dim)) { best = p; dim = bc.dim; }
    });
    // G = 0 is taken when the ML covariance score there, sum(W_i - W_i r_i r_i' W_i) at the common-effect means,
    // is positive semidefinite (no ascent direction into PSD G) and the objective is not worse (1e-12 relative),
    // or when it is simply no worse than the best candidate (1e-13 relative).
    var f0 = obj([0, 0, 0]), g0 = gls(rows, Z2), sc = [[0, 0], [0, 0]];
    if (g0) rows.forEach(function (r, i) { var W = g0.Ws[i], u = mv(W, [r.y[0] - g0.mu[0], r.y[1] - g0.mu[1]]); sc = add(sc, sub(W, [[u[0] * u[0], u[0] * u[1]], [u[1] * u[0], u[1] * u[1]]])); });
    var scorePSD = g0 && sc[0][0] >= 0 && sc[1][1] >= 0 && sc[0][0] * sc[1][1] - sc[0][1] * sc[1][0] >= 0;
    if (f0 <= best.f + 1e-13 * Math.max(1, Math.abs(best.f)) || (scorePSD && f0 <= best.f + 1e-12 * Math.max(1, Math.abs(best.f)))) { best = { x: [0, 0, 0], f: f0 }; dim = 0; }
    if (!Number.isFinite(best.f)) return null;
    var G = fromX(best.x), gd = mlGradG(rows, G);
    return { G: G, logLik: -best.f - k * Math.log(2 * Math.PI), boundary: ["zero", "one variance zero", "rank one", "interior"][dim], gradG: gd };
  }
  // ---- symmetric 2x2 eigen floor (mvmeta set.negeigen) ----
  function eigFloor(P) {
    var a = P[0][0], b = P[0][1], d = P[1][1], m = 0.5 * (a + d), h = Math.hypot(0.5 * (a - d), b);
    var l1 = m + h, l2 = m - h;
    if (l1 > 0) l2 = (a / l1) * d - (b / l1) * b; // l1 * l2 = det: avoids cancellation in m - h when |l1| >> |l2|
    var neg = (l1 < 0 ? 1 : 0) + (l2 < 0 ? 1 : 0), floored = (l1 < SQEPS ? 1 : 0) + (l2 < SQEPS ? 1 : 0);
    if (!floored) return { P: P, neg: neg, floored: 0 };
    var v1;
    if (b !== 0) { v1 = [l1 - d, b]; } else v1 = a >= d ? [1, 0] : [0, 1];
    var n = Math.hypot(v1[0], v1[1]); v1 = [v1[0] / n, v1[1] / n]; var v2 = [-v1[1], v1[0]];
    var e1 = Math.max(l1, SQEPS), e2 = Math.max(l2, SQEPS);
    return { P: [[e1 * v1[0] * v1[0] + e2 * v2[0] * v2[0], e1 * v1[0] * v1[1] + e2 * v2[0] * v2[1]], [e1 * v1[1] * v1[0] + e2 * v2[1] * v2[0], e1 * v1[1] * v1[1] + e2 * v2[1] * v2[1]]], neg: neg, floored: floored };
  }
  // ---- MM (mvmeta.mm transcribed for X_i = I_2) ----
  function fitMM(rows) {
    var k = rows.length, g = gls(rows, Z2); if (!g) return null;
    var C = g.C, Q = [[0, 0], [0, 0]], btrB = [[0, 0], [0, 0]], T = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], i, j, p, q, r, s;
    var WC = g.Ws.map(function (W) { return mul(W, C); });
    for (i = 0; i < k; i++) {
      var e = [rows[i].y[0] - g.mu[0], rows[i].y[1] - g.mu[1]], we = mv(g.Ws[i], e);
      Q = add(Q, [[we[0] * e[0], we[0] * e[1]], [we[1] * e[0], we[1] * e[1]]]);
      btrB = add(btrB, sub(I2, WC[i]));
    }
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) {
      var B = i === j ? sub(I2, WC[i]) : scal(WC[i], -1), A = mul(B, g.Ws[j]);
      for (p = 0; p < 2; p++) for (q = 0; q < 2; q++) for (r = 0; r < 2; r++) for (s = 0; s < 2; s++) T[2 * q + s][2 * p + r] += B[p][q] * A[r][s];
    }
    var rhs = sub(Q, btrB), x = solveN(T, [rhs[0][0], rhs[1][0], rhs[0][1], rhs[1][1]]);
    if (!x) return { status: "refused", reason: "Method-of-moments linear system is singular." };
    var P1 = [[x[0], x[2]], [x[1], x[3]]], P = [[P1[0][0], 0.5 * (P1[0][1] + P1[1][0])], [0.5 * (P1[0][1] + P1[1][0]), P1[1][1]]];
    var fl = eigFloor(P), gf = gls(rows, fl.P); if (!gf) return { status: "refused", reason: "Method-of-moments fit is not finite." };
    return { status: "ok", G: fl.P, mu: gf.mu, C: gf.C, negeigen: fl.neg, floored: fl.floored };
  }
  // ---- VC (mvmeta.vc transcribed, vc.adj = TRUE) ----
  function invSqrt2(A) { // A^(-1/2) for a 2x2 matrix with real positive eigenvalues (I - C W_i)
    var t = A[0][0] + A[1][1], d = A[0][0] * A[1][1] - A[0][1] * A[1][0], disc = Math.max(0, 0.25 * t * t - d), h = Math.sqrt(disc);
    var l1 = 0.5 * t + h, l2 = 0.5 * t - h;
    if (!(l1 > 0 && l2 > 0)) return null;
    var f = function (l) { return 1 / Math.sqrt(l); };
    if (l1 - l2 > 1e-7 * l1) return add(scal(sub(A, scal(I2, l2)), f(l1) / (l1 - l2)), scal(sub(A, scal(I2, l1)), f(l2) / (l2 - l1)));
    var m = 0.5 * t; return add(scal(I2, f(m)), scal(sub(A, scal(I2, m)), -0.5 * Math.pow(m, -1.5)));
  }
  function fitVC(rows) {
    var k = rows.length, Psi = Z2, niter = 0, conv = false, g = null, neg = 0, floored = 0, reltol = SQEPS, sumS = [[0, 0], [0, 0]];
    rows.forEach(function (r) { sumS = add(sumS, S_(r)); });
    while (!conv && niter < 100) {
      var old = Psi; g = gls(rows, Psi); if (!g) return { status: "refused", reason: "Variance-components iteration is not finite." };
      var M = [[0, 0], [0, 0]];
      for (var i = 0; i < k; i++) {
        var e = [rows[i].y[0] - g.mu[0], rows[i].y[1] - g.mu[1]], R = invSqrt2(sub(I2, mul(g.C, g.Ws[i])));
        if (!R) return { status: "refused", reason: "Variance-components residual adjustment is not defined." };
        var a = mv(R, e); M = add(M, [[a[0] * a[0], a[0] * a[1]], [a[1] * a[0], a[1] * a[1]]]);
      }
      var P = sub(scal(M, 1 / k), scal(sumS, 1 / k)); P = [[P[0][0], P[0][1]], [P[0][1], P[1][1]]];
      var fl = eigFloor(P); Psi = fl.P; neg = fl.neg; floored = fl.floored; niter++;
      conv = [0, 1].every(function (x) { return [0, 1].every(function (y) { return Math.abs(Psi[x][y] - old[x][y]) < reltol * Math.abs(Psi[x][y] + reltol); }); });
    }
    return { status: "ok", G: Psi, mu: g.mu, C: g.C, negeigen: neg, floored: floored, niter: niter, converged: conv };
  }
  // ---- per-estimator summaries ----
  function block(rows, G, mu, C, zc, mvE) {
    var se = [Math.sqrt(C[0][0]), Math.sqrt(C[1][1])], t = [mvE.zTest(mu[0], se[0]), mvE.zTest(mu[1], se[1])];
    var blup = [], ranef = [], bad = false;
    rows.forEach(function (r) {
      var W = inv2(add(S_(r), G)); if (!W) { bad = true; return; }
      var e = [r.y[0] - mu[0], r.y[1] - mu[1]], GW = mul(G, W), dv = mv(GW, e);
      // Error variances of the linear predictors (not mvmeta's vcov(mu) + G - A G, which is too wide in most cases and too narrow in some):
      //   BLUP of mu + u_i:  (I - A) C (I - A)' + G - A G        deviation u_i:  G - A G + A C A'      (A = G W)
      var D = sub(G, mul(GW, G)), IA = sub(I2, GW), tp = function (M) { return [[M[0][0], M[1][0]], [M[0][1], M[1][1]]]; };
      var V = add(mul(mul(IA, C), tp(IA)), D), U = add(D, mul(mul(GW, C), tp(GW)));
      var bs = [Math.sqrt(Math.max(0, V[0][0])), Math.sqrt(Math.max(0, V[1][1]))], b = [mu[0] + dv[0], mu[1] + dv[1]];
      // seR: what mvmeta::blup / mixmeta::blup print as the SE (vcov(mu) + G - A G). Not used for any interval; the page
      // only uses it to tell the reader how the R packages' SEs compare with those shown for these data.
      var VR = add(C, D), seR = [Math.sqrt(Math.max(0, VR[0][0])), Math.sqrt(Math.max(0, VR[1][1]))];
      blup.push({ blup: b, se: bs, seR: seR, cov: 0.5 * (V[0][1] + V[1][0]), lo: [b[0] - zc * bs[0], b[1] - zc * bs[1]], hi: [b[0] + zc * bs[0], b[1] + zc * bs[1]] });
      ranef.push({ dev: dv, se: [Math.sqrt(Math.max(0, U[0][0])), Math.sqrt(Math.max(0, U[1][1]))] });
    });
    if (bad) return { status: "refused", reason: "A study's total covariance S_i + G is not invertible." };
    var rho = G[0][0] > 0 && G[1][1] > 0 ? Math.max(-1, Math.min(1, G[0][1] / (Math.sqrt(G[0][0]) * Math.sqrt(G[1][1])))) : null; // split roots: G11*G22 over/underflows at extreme scales
    return { status: "ok", G: [G[0].slice(), G[1].slice()], rho: rho, mu: mu.slice(), se: se, cov: C[0][1], vcov: [C[0].slice(), C[1].slice()],
      z: t.map(function (x) { return x.status === "ok" ? x.z : null; }), p: t.map(function (x) { return x.status === "ok" ? x.p : null; }),
      lo: [mu[0] - zc * se[0], mu[1] - zc * se[1]], hi: [mu[0] + zc * se[0], mu[1] + zc * se[1]], blup: blup, ranef: ranef };
  }
  function residuals(rows, G, mu, C) {
    // metafor zeroes |e| < 100*eps in absolute terms, which wipes out every residual of data on a tiny scale; the cut-off
    // here is relative to the outcome's marginal SD, so residuals do not depend on the units of the outcomes.
    var out = { raw: [], pearson: [], std: [], stdSE: [], X2: [] };
    rows.forEach(function (r) {
      var M = add(S_(r), G), Ve = sub(M, C), e = [r.y[0] - mu[0], r.y[1] - mu[1]].map(function (x, j) { return Math.abs(x) < 100 * EPS * Math.sqrt(M[j][j]) ? 0 : x; });
      var se = [Math.sqrt(Ve[0][0]), Math.sqrt(Ve[1][1])], Vi = inv2(Ve);
      out.raw.push(e); out.pearson.push([e[0] / Math.sqrt(M[0][0]), e[1] / Math.sqrt(M[1][1])]);
      out.stdSE.push(se); out.std.push([e[0] / se[0], e[1] / se[1]]);
      out.X2.push(Vi && isPD(Ve) ? e[0] * (Vi[0][0] * e[0] + Vi[0][1] * e[1]) + e[1] * (Vi[1][0] * e[0] + Vi[1][1] * e[1]) : null);
    });
    return out;
  }
  var LEVEL_MIN = 1, LEVEL_MAX = 99.9;
  // The fit's GLS means and their covariance, re-derived from rows at the fit's G, must reproduce the fit
  // (same rule as inference.js: a stale fit paired with other rows is refused).
  function sameStudies(rows, fit) {
    var g = gls(rows, fit.G); if (!g) return false;
    for (var a = 0; a < 2; a++) {
      var sa = Math.sqrt(Math.abs(fit.muVcov[a][a]));
      if (!(Math.abs(g.mu[a] - fit.mu[a]) <= 1e-8 * Math.max(Math.abs(fit.mu[a]), sa))) return false;
      // split roots: the product of two variances near 1e-160 underflows to a zero tolerance
      for (var b = 0; b < 2; b++) if (!(Math.abs(g.C[a][b] - fit.muVcov[a][b]) <= 1e-8 * Math.sqrt(Math.abs(fit.muVcov[a][a])) * Math.sqrt(Math.abs(fit.muVcov[b][b])))) return false;
    }
    return true;
  }
  // Unit standardisation of the ML fit (as the engine's REML fit): outside the engine's band ML runs on rows divided
  // by exact powers of two c_j and is carried back exactly (G_ab*c_a*c_b, logLik - k*sum log c_j). Its simplex and
  // Newton tolerances are absolute, so otherwise G moved by 1.7e-6 relative at variances near 1e300. Inside the band
  // (every R parity fixture) c is null and nothing changes. MM and VC are deliberately NOT rescaled: they keep
  // mvmeta's absolute eigenvalue floor sqrt(eps), as R does (tests/estimators.cjs P1-1).
  function unitScale(mvE, rows) { return mvE._unitScale ? mvE._unitScale(rows.map(function (r) { return { S: S_(r) }; }), 2) : null; }
  function scaleRows(rows, c) { return rows.map(function (r) { return { y: [r.y[0] / c[0], r.y[1] / c[1]], v: [r.v[0] / c[0] / c[0], r.v[1] / c[1] / c[1]], cov: r.cov / c[0] / c[1] }; }); }
  function scaleG(G, c, up) { return G.map(function (row, a) { return row.map(function (v, b) { return up ? v * c[a] * c[b] : v / c[a] / c[b]; }); }); }
  var _mlCache = { key: null, value: null };
  function compute(rows, fit, levelPct) {
    var mvE = req("AlmMultivariate", "../shared/multivariate-ma.js"), st = req("AlmStats", "../shared/stats-qt.js");
    var L = typeof levelPct === "string" && levelPct.trim() !== "" ? Number(levelPct) : levelPct;
    if (typeof L !== "number" || !Number.isFinite(L) || !(L >= LEVEL_MIN && L <= LEVEL_MAX)) return { status: "refused", reason: "Confidence level must be a number from " + LEVEL_MIN + " to " + LEVEL_MAX + " (percent)." };
    if (!Array.isArray(rows) || rows.length < 2 || !fit || !fit.mu || !fit.muVcov || !fit.G || rows.length !== fit.k) return { status: "refused", reason: "At least two complete studies and a fitted model are required." };
    for (var i = 0; i < rows.length; i++) if (!rows[i] || !rows[i].y || !rows[i].v || !isPD(S_(rows[i]))) return { status: "refused", reason: "Within-study covariance must be positive definite." };
    if (!sameStudies(rows, fit)) return { status: "refused", reason: "These rows are not the studies this fit used (re-run the fit)." };
    var k = rows.length, zc = st.qnorm(1 - (1 - L / 100) / 2), out = { status: "ok", level: L, k: k, estimators: {} };
    out.estimators.REML = block(rows, fit.G, fit.mu, fit.muVcov, zc, mvE);
    out.estimators.REML.logLik = fit.logLik;
    // ML (cached on the rows: it does not depend on the level)
    var key = JSON.stringify(rows.map(function (r) { return [r.y, r.v, r.cov]; })), ml;
    var c = unitScale(mvE, rows), rz = c ? scaleRows(rows, c) : rows;
    if (_mlCache.key === key) ml = _mlCache.value;
    else {
      var D0 = [0, 1].map(function (j) { var m = 0, vbar = 0; rz.forEach(function (r) { m += r.y[j] / k; vbar += r.v[j] / k; }); var s = 0; rz.forEach(function (r) { s += (r.y[j] - m) * (r.y[j] - m) / (k - 1); }); return Math.max(s - vbar, 0.01 * vbar); });
      var starts = [[[D0[0], 0], [0, D0[1]]], [[0.1 * D0[0], 0], [0, 0.1 * D0[1]]], [[10 * D0[0], 0], [0, 10 * D0[1]]],
        [[D0[0], 0.9 * Math.sqrt(D0[0] * D0[1])], [0.9 * Math.sqrt(D0[0] * D0[1]), D0[1]]], [[D0[0], -0.9 * Math.sqrt(D0[0] * D0[1])], [-0.9 * Math.sqrt(D0[0] * D0[1]), D0[1]]], c ? scaleG(fit.G, c, false) : fit.G];
      ml = fitML(rz, starts);
      if (ml && c) ml = { G: scaleG(ml.G, c, true), logLik: ml.logLik - k * (Math.log(c[0]) + Math.log(c[1])), boundary: ml.boundary,
        gradG: ml.gradG ? [ml.gradG[0] / c[0] / c[0], ml.gradG[1] / c[0] / c[1], ml.gradG[2] / c[1] / c[1]] : ml.gradG, unitScale: c.slice() };
      _mlCache = { key: key, value: ml };
    }
    var gm = ml ? gls(rows, ml.G) : null;
    if (ml && gm) { out.estimators.ML = block(rows, ml.G, gm.mu, gm.C, zc, mvE); out.estimators.ML.logLik = ml.logLik; out.estimators.ML.boundary = ml.boundary; }
    else out.estimators.ML = { status: "refused", reason: "ML fit did not produce finite results." };
    var mm = fitMM(rows);
    if (mm && mm.status === "ok") { out.estimators.MM = block(rows, mm.G, mm.mu, mm.C, zc, mvE); out.estimators.MM.negeigen = mm.negeigen; out.estimators.MM.floored = mm.floored; }
    else out.estimators.MM = mm || { status: "refused", reason: "Method-of-moments fit is not finite." };
    var vc = fitVC(rows);
    if (vc.status === "ok") { out.estimators.VC = block(rows, vc.G, vc.mu, vc.C, zc, mvE); out.estimators.VC.negeigen = vc.negeigen; out.estimators.VC.floored = vc.floored; out.estimators.VC.niter = vc.niter; out.estimators.VC.converged = vc.converged; }
    else out.estimators.VC = vc;
    // g_floor_active: mvmeta's absolute floor set at least one eigenvalue of this G (numbers unchanged; flag only).
    ["MM", "VC"].forEach(function (m) { if (out.estimators[m].status === "ok") out.estimators[m].g_floor_active = out.estimators[m].floored > 0; });
    out.g_floor_active = !!(out.estimators.MM.g_floor_active || out.estimators.VC.g_floor_active);
    out.resid = residuals(rows, fit.G, fit.mu, fit.muVcov);
    if (c) out.unitScale = c.slice();
    return out;
  }

  // The visible note when mvmeta's floor is active for a shown MM or VC fit ("" when it is not). The floor is kept as
  // mvmeta applies it (tests/estimators.cjs P1-1); this only says that it decided G.
  var FLOOR_NAMES = { MM: "method of moments (MM)", VC: "variance components (VC)" };
  function floorNote(result) {
    var on = !result || !result.estimators ? [] : ["MM", "VC"].filter(function (m) { var e = result.estimators[m]; return e && e.status === "ok" && e.g_floor_active === true; });
    if (!on.length) return "";
    return "Note: the between-study covariance G of the " + on.map(function (m) { return FLOOR_NAMES[m]; }).join(" and the ") + " fit" + (on.length > 1 ? "s" : "") +
      " was floored at sqrt(machine epsilon) (about 1.49e-8), as mvmeta does (eigenvalues raised to the floor: " + on.map(function (m) { return m + " " + result.estimators[m].floored; }).join(", ") + "). This floor is in absolute units of the outcomes, so at very small outcome scales the " + on.join(" and ") +
      " between-study covariance (and every number that depends on it) is dominated by the floor rather than by the data. Rescale the outcomes (for example to larger units) or use REML or ML, which are not floored.";
  }

  // R script reproducing every number of the panel (data literal; mvmeta, mixmeta, metafor). The REML and ML
  // between-study covariances are the page's estimates written as full-precision literals, so every REML/ML number
  // is computed at exactly the page's optimum (re-fits are kept only as commented cross-checks). MM and VC are
  // non-likelihood, deterministic algorithms and are re-run by mvmeta itself.
  function rScript(rows, level, result) {
    if (!result || !result.estimators || !result.estimators.REML || !result.estimators.REML.G) throw new Error("rScript needs the panel result (its G estimates).");
    function num(x) { return String(Number(x)); }
    function col(f) { return "c(" + rows.map(f).join(", ") + ")"; }
    function lit(name, G) { return name + " <- matrix(c(" + [G[0][0], G[1][0], G[0][1], G[1][1]].map(num).join(", ") + "), 2, 2)"; }
    var ml = result.estimators.ML && result.estimators.ML.status === "ok" ? result.estimators.ML.G : null;
    return [
      "# multivariate-ma: estimators (REML, ML, MM, VC), BLUPs, random-effect deviations and residuals",
      "# R >= 4.6 with mvmeta, mixmeta, metafor. Level " + num(level) + "%.",
      "# g_floor_active: " + (result.g_floor_active ? "TRUE" : "FALSE") + "  (TRUE when mvmeta's sqrt(.Machine$double.eps) eigenvalue floor raised an eigenvalue of the MM or VC between-study covariance)",
      result.g_floor_active ? "# " + floorNote(result) : null,
      "library(mvmeta); library(mixmeta); library(metafor)",
      "y1 <- " + col(function (r) { return num(r.y[0]); }), "v1 <- " + col(function (r) { return num(r.v[0]); }),
      "y2 <- " + col(function (r) { return num(r.y[1]); }), "v2 <- " + col(function (r) { return num(r.v[1]); }),
      "cv <- " + col(function (r) { return num(r.cov); }),
      "k <- length(y1); level <- " + num(level),
      "Y <- cbind(o1 = y1, o2 = y2); Svech <- cbind(v1, cv, v2)",
      "S <- lapply(seq_len(k), function(i) matrix(c(v1[i], cv[i], cv[i], v2[i]), 2))",
      "# Between-study covariances: the page's REML and ML estimates, full precision (column-major).",
      lit("G_REML", result.estimators.REML.G),
      ml ? lit("G_ML", ml) : "G_ML <- NULL  # the page refused the ML fit",
      "# Cross-check (optional): re-fit in R. At a covariance boundary the optimiser can stop slightly elsewhere.",
      "# print(mvmeta(Y ~ 1, S = S, method = \"reml\")$Psi - G_REML); print(mvmeta(Y ~ 1, S = S, method = \"ml\")$Psi - G_ML)",
      "# An mvmeta object at a given G: GLS means at S + G; blup() reads only Psi, coefficients and vcov from it.",
      "at_G <- function(G) {",
      "  fg <- mvmeta(Y ~ 1, S = lapply(S, function(s) s + G), method = \"fixed\")",
      "  o <- mvmeta(Y ~ 1, S = S, method = \"mm\"); o$Psi <- G; o$coefficients[] <- as.numeric(coef(fg)); o$vcov[] <- unname(vcov(fg))",
      "  list(means = fg, obj = o)",
      "}",
      "mlLogLik <- function(G) { mu <- as.numeric(coef(at_G(G)$means))",
      "  sum(sapply(seq_len(k), function(i) { V <- S[[i]] + G; r <- Y[i, ] - mu; -0.5 * (as.numeric(determinant(V, logarithm = TRUE)$modulus) + drop(crossprod(r, solve(V, r)))) - log(2 * pi) })) }",
      "fits <- list(REML = at_G(G_REML), ML = if (!is.null(G_ML)) at_G(G_ML),",
      "             MM = list(obj = mvmeta(Y ~ 1, S = S, method = \"mm\")), VC = list(obj = mvmeta(Y ~ 1, S = S, method = \"vc\")))",
      result.unitScale ? "# NOTE: at this data scale the page fitted ML with outcome j divided by c_j = " + result.unitScale.map(num).join(", ") +
        " (exact powers of two) and carried G back;\n# MM and VC are run as mvmeta runs them (absolute eigenvalue floor sqrt(.Machine$double.eps))." : null,
      "for (m in names(fits)) {",
      "  f <- fits[[m]]; if (is.null(f)) next; o <- f$obj; cat(\"\\n====\", m, \"\\n\"); print(o$Psi)",
      "  print(summary(if (is.null(f$means)) o else f$means, ci.level = level / 100)$coefficients)",
      "  if (m == \"ML\") print(c(ML.logLik = mlLogLik(G_ML)))",
      "  if (m %in% c(\"MM\", \"VC\")) print(c(negeigen = o$negeigen)); if (m == \"VC\") print(c(niter = o$niter, converged = o$converged))",
      "  print(mvmeta::blup(o))  # BLUP point values. The SEs of mvmeta::blup / mixmeta::blup are NOT the page's: they use",
      "  # vcov(mu) + G - A G, which omits the shrinkage of the pooled mean's error (too wide in most cases, too narrow in some). The page's SEs are the",
      "  # error variances of the linear predictors, by direct algebra (A = G (S_i + G)^-1, C = vcov of the pooled means):",
      "  G <- o$Psi; C <- unname(vcov(o)); mu <- as.numeric(coef(o)); zc <- qnorm(1 - (1 - level / 100) / 2)",
      "  print(t(sapply(seq_len(k), function(i) { A <- G %*% solve(S[[i]] + G); b <- mu + drop(A %*% (Y[i, ] - mu))",
      "    Vb <- (diag(2) - A) %*% C %*% t(diag(2) - A) + G - A %*% G   # BLUP of mu + u_i",
      "    Vd <- A %*% C %*% t(A) + G - A %*% G                          # deviation u_i",
      "    c(blup = b, se = sqrt(diag(Vb)), pi.lb = b - zc * sqrt(diag(Vb)), pi.ub = b + zc * sqrt(diag(Vb)), cov = Vb[1, 2],",
      "      dev = b - mu, dev.se = sqrt(diag(Vd))) })))",
      "}",
      "rho <- if (all(diag(G_REML) > 0)) max(-1, min(1, G_REML[1, 2] / (sqrt(G_REML[1, 1]) * sqrt(G_REML[2, 2])))) else 0",
      "long <- data.frame(study = rep(seq_len(k), each = 2), outcome = factor(rep(c(\"o1\", \"o2\"), k)), yi = as.vector(t(Y)))",
      "r1 <- rma.mv(yi, bldiag(S), mods = ~ outcome - 1, random = ~ outcome | study, struct = \"UN\", data = long, tau2 = diag(G_REML), rho = rho)",
      "print(cbind(raw = residuals(r1, type = \"response\"), pearson = residuals(r1, type = \"pearson\")))",
      "print(rstandard(r1)); print(rstandard(r1, cluster = study)$cluster)  # standardized residuals, per-study X2",
      "print(ranef(r1)[[1]])  # cross-check: REML deviations and their SEs from metafor",
      ""
    ].filter(function (line) { return line !== null; }).join("\n");
  }

  // The "Note" cell of the estimator table. R's summary.mvmeta prints "Truncated estimate - N negative eigenvalues set
  // to 0", counting only negative eigenvalues and naming 0, whereas mvmeta raises every eigenvalue below sqrt(eps)
  // (negative or small positive) to sqrt(eps). This note states that count and the negative count, and for VC the
  // iterations and convergence, which R's summary does not print.
  function fmt4(x) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(4) : "\u2014"; }
  function describe(m, e) {
    if (m === "REML") return e.logLik != null ? "logLik " + fmt4(e.logLik) : "";
    if (m === "ML") return "logLik " + fmt4(e.logLik);
    var s = "eigenvalues raised to sqrt(eps): " + e.floored + " (negative: " + e.negeigen + ")";
    if (m === "VC") s += "; iterations " + e.niter + (e.converged ? ", converged" : ", NOT converged (maximum 100 reached); as in mvmeta and mixmeta, the mean and its SE belong to the previous iteration, not to the covariance shown");
    return s;
  }

  var api = { compute: compute, rScript: rScript, describe: describe, floorNote: floorNote, _eigFloor: eigFloor, _fitML: fitML, _fitMM: fitMM, _fitVC: fitVC, _mlObj: mlObj };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMvEstimators = api;
})(typeof window !== "undefined" ? window : globalThis);
