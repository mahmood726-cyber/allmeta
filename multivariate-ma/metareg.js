/* multivariate-ma/metareg.js — bivariate random-effects meta-regression with study-level moderators
 * (mvmeta / mixmeta formula interface: mvmeta(cbind(y1, y2) ~ x1 + x2, S, method = "reml" | "ml" | "fixed")).
 * Pure: no DOM, no state. Used by metareg-ui.js; nothing else on the page depends on it.
 *
 * fit(data, opts)
 *   data: { y: [[y1, y2], ...] (k rows), S: [[var1, cov12, var2], ...] or [[[v1, c], [c, v2]], ...],
 *           X: [[x1, x2, ...], ...] (k rows of moderators, no intercept column), names: ["x1", ...] }
 *   opts: { method: "REML" (default) | "ML" | "FIXED", level: 95 }
 * Model (mvmeta): y_i ~ N(X_i beta, S_i + Psi), X_i = I_2 (x) [1, x_i'], Psi unstructured 2 x 2.
 *   beta is ordered as mvmeta's coef(): outcome 1 (intercept, moderators...), then outcome 2.
 *   Psi is profiled over its Cholesky factor (as mvmeta) by Nelder-Mead from many starts (method of moments, both
 *   rho = +/-1 faces, zero-variance corners, ...), each polished by Newton steps on central-difference derivatives
 *   until the gradient vanishes; the highest likelihood is kept and beta and vcov are the GLS at that optimum. A
 *   warning is given when distinct starts converge to distinct optima (log-likelihoods more than 1e-6 apart).
 *   logLik   mvmeta's scale: ML  -1/2 [n log 2pi + sum log|Sigma_i| + RSS];
 *            REML -1/2 [(n - p) log 2pi + sum log|Sigma_i| + RSS + log|sum X_i' Sigma_i^-1 X_i|]
 *            logLikMixmeta adds 1/2 log|sum X_i' X_i| to the REML value (mixmeta / metafor scale).
 *   AIC, BIC mvmeta: df = p + 3 (p for "fixed"); BIC uses log(n - p) for REML and log(n) otherwise.
 *   Q        qtest.mvmeta: residual Q at the multivariate fixed-effect fit with the same moderators, df = n - p;
 *            per outcome sum (y_ij - fitted_ij)^2 / S_i,jj, df = k - q. I^2 = max(0, (Q - df) / Q) (summary.mvmeta).
 *   Wald     moderators = 0 jointly over both outcomes (df 2(q - 1)) and per outcome (df q - 1), chi-square.
 * Refuses (status "refused") when a fit is not identifiable: too few observations for the coefficients and
 * covariance parameters, collinear or constant moderators, non-finite input or a within-study covariance that is not
 * positive definite. Warns when Psi is on the boundary (singular) or the optimiser did not reach a zero gradient.
 */
(function (g) {
  "use strict";
  var LOG2PI = Math.log(2 * Math.PI);

  // ---------- small dense linear algebra ----------
  function zeros(r, c) { var M = []; for (var i = 0; i < r; i++) M.push(new Array(c).fill(0)); return M; }
  function chol(A) { // lower-triangular L with A = L L'; null if not positive definite
    var n = A.length, L = zeros(n, n);
    for (var i = 0; i < n; i++) for (var j = 0; j <= i; j++) {
      var s = A[i][j]; for (var t = 0; t < j; t++) s -= L[i][t] * L[j][t];
      if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return L;
  }
  function cholInv(L) { // inverse of L L'
    var n = L.length, Li = zeros(n, n), i, j, t;
    for (i = 0; i < n; i++) { Li[i][i] = 1 / L[i][i]; for (j = 0; j < i; j++) { var s = 0; for (t = j; t < i; t++) s -= L[i][t] * Li[t][j]; Li[i][j] = s / L[i][i]; } }
    var R = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) { var u = 0; for (t = i; t < n; t++) u += Li[t][i] * Li[t][j]; R[i][j] = u; R[j][i] = u; }
    return R;
  }
  function logdetL(L) { var s = 0; for (var i = 0; i < L.length; i++) s += 2 * Math.log(L[i][i]); return s; }
  function inv2(M) { var d = M[0][0] * M[1][1] - M[0][1] * M[1][0]; return [[M[1][1] / d, -M[0][1] / d], [-M[1][0] / d, M[0][0] / d]]; }
  function sub(A, idx) { return idx.map(function (i) { return idx.map(function (j) { return A[i][j]; }); }); }
  function quad(A, v) { var s = 0; for (var i = 0; i < v.length; i++) for (var j = 0; j < v.length; j++) s += v[i] * A[i][j] * v[j]; return s; }

  // ---------- distributions ----------
  function gammaLn(x) {
    var c = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - gammaLn(1 - x);
    x -= 1; var a = 0.99999999999980993, t = x + 7.5;
    for (var i = 0; i < 8; i++) a += c[i] / (x + i + 1);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function gammaQ(a, x) { // regularised upper incomplete gamma
    if (!(x > 0)) return 1;
    var gln = gammaLn(a), i;
    if (x < a + 1) { var ap = a, sum = 1 / a, del = sum; for (i = 0; i < 1000; i++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; } return Math.max(0, 1 - sum * Math.exp(-x + a * Math.log(x) - gln)); }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 1000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-16) break; }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  function pchisqUpper(x, df) { return gammaQ(df / 2, x / 2); }
  function pnormUpper(z) { return z >= 0 ? 0.5 * gammaQ(0.5, z * z / 2) : 1 - 0.5 * gammaQ(0.5, z * z / 2); }
  function qnorm(p) { // Acklam with one Halley refinement
    var a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00],
      b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01],
      c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00],
      d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00], q, r, x;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - 0.02425) { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    var e = (1 - pnormUpper(x)) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    return x - u / (1 + x * u / 2);
  }

  // ---------- model pieces ----------
  // GLS at a given Psi. Returns null when some Sigma_i is not positive definite.
  function gls(st, Psi) {
    var k = st.k, q = st.q, p = 2 * q, A = zeros(p, p), c = new Array(p).fill(0), ldS = 0, Ws = [], i, a, b, j, l;
    for (i = 0; i < k; i++) {
      var Sg = [[st.S[i][0][0] + Psi[0][0], st.S[i][0][1] + Psi[0][1]], [st.S[i][1][0] + Psi[1][0], st.S[i][1][1] + Psi[1][1]]];
      var L = chol(Sg); if (!L) return null;
      ldS += logdetL(L); var W = cholInv(L); Ws.push(W);
      var x = st.x[i], y = st.y[i];
      for (a = 0; a < 2; a++) for (b = 0; b < 2; b++) for (j = 0; j < q; j++) {
        c[a * q + j] += x[j] * W[a][b] * y[b];
        for (l = 0; l < q; l++) A[a * q + j][b * q + l] += x[j] * W[a][b] * x[l];
      }
    }
    var LA = chol(A); if (!LA) return null;
    var V = cholInv(LA), beta = V.map(function (row) { return row.reduce(function (s, v, m) { return s + v * c[m]; }, 0); });
    var rss = 0, fitted = [];
    for (i = 0; i < k; i++) {
      var f = [0, 1].map(function (a2) { var s = 0; for (var j2 = 0; j2 < q; j2++) s += st.x[i][j2] * beta[a2 * q + j2]; return s; });
      fitted.push(f);
      var r = [st.y[i][0] - f[0], st.y[i][1] - f[1]];
      rss += quad(Ws[i], r);
    }
    return { beta: beta, vcov: V, rss: rss, ldSigma: ldS, ldA: logdetL(LA), fitted: fitted };
  }
  function loglik(st, gr, method) {
    var n = st.n, p = 2 * st.q;
    if (method === "REML") return -0.5 * ((n - p) * LOG2PI + gr.ldSigma + gr.rss + gr.ldA);
    return -0.5 * (n * LOG2PI + gr.ldSigma + gr.rss);
  }
  function psiOf(t) { // Cholesky parameters (l11, l21, l22) -> Psi = L L'
    return [[t[0] * t[0], t[0] * t[1]], [t[0] * t[1], t[1] * t[1] + t[2] * t[2]]];
  }
  function negll(st, method) {
    return function (t) { var gr = gls(st, psiOf(t)); return gr ? -loglik(st, gr, method) : Infinity; };
  }
  function nelderMead(f, x0, step, maxit, tol) {
    var n = x0.length, S = [x0.slice()], F, i, j;
    for (i = 0; i < n; i++) { var v = x0.slice(); v[i] += step[i]; S.push(v); }
    F = S.map(f);
    for (var it = 0; it < maxit; it++) {
      var ord = F.map(function (_, m) { return m; }).sort(function (a, b) { return F[a] - F[b]; });
      S = ord.map(function (m) { return S[m]; }); F = ord.map(function (m) { return F[m]; });
      if (Math.abs(F[n] - F[0]) <= tol * (Math.abs(F[0]) + tol)) break;
      var cen = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) cen[j] += S[i][j] / n;
      var xr = cen.map(function (c0, m) { return 2 * c0 - S[n][m]; }), fr = f(xr);
      if (fr < F[0]) { var xe = cen.map(function (c0, m) { return 3 * c0 - 2 * S[n][m]; }), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
      else {
        var xc = cen.map(function (c0, m) { return 0.5 * (c0 + S[n][m]); }), fc = f(xc);
        if (fc < F[n]) { S[n] = xc; F[n] = fc; }
        else for (i = 1; i <= n; i++) { S[i] = S[i].map(function (v2, m) { return 0.5 * (v2 + S[0][m]); }); F[i] = f(S[i]); }
      }
    }
    var best = 0; for (i = 1; i <= n; i++) if (F[i] < F[best]) best = i;
    return { x: S[best], f: F[best] };
  }
  // Newton on central-difference gradient / Hessian, with step halving; stops when the gradient vanishes.
  function newton(f, x, scale) {
    var n = x.length, fx = f(x), grad, H, converged = false, it;
    function derivs(z) {
      var h = z.map(function (v) { return 1e-4 * Math.max(Math.abs(v), scale); }), gv = [], Hm = zeros(n, n), f0 = f(z), i, j;
      for (i = 0; i < n; i++) {
        var zp = z.slice(), zm = z.slice(); zp[i] += h[i]; zm[i] -= h[i];
        var fp = f(zp), fm = f(zm); gv.push((fp - fm) / (2 * h[i])); Hm[i][i] = (fp - 2 * f0 + fm) / (h[i] * h[i]);
      }
      for (i = 0; i < n; i++) for (j = 0; j < i; j++) {
        var a = z.slice(), b = z.slice(), c = z.slice(), d = z.slice();
        a[i] += h[i]; a[j] += h[j]; b[i] += h[i]; b[j] -= h[j]; c[i] -= h[i]; c[j] += h[j]; d[i] -= h[i]; d[j] -= h[j];
        Hm[i][j] = Hm[j][i] = (f(a) - f(b) - f(c) + f(d)) / (4 * h[i] * h[j]);
      }
      return { g: gv, H: Hm };
    }
    for (it = 0; it < 100; it++) {
      var dv = derivs(x); grad = dv.g; H = dv.H;
      var gnorm = Math.sqrt(grad.reduce(function (s, v) { return s + v * v; }, 0));
      if (gnorm < 1e-7) { converged = true; break; }
      var L = chol(H), dir;
      if (L) { var Hi = cholInv(L); dir = Hi.map(function (row) { return -row.reduce(function (s, v, m) { return s + v * grad[m]; }, 0); }); }
      else dir = grad.map(function (v) { return -v * scale * scale; });
      var tstep = 1, moved = false;
      for (var h2 = 0; h2 < 40; h2++) {
        var xn = x.map(function (v, m) { return v + tstep * dir[m]; }), fn = f(xn);
        if (fn <= fx) { moved = fn < fx || tstep === 1; x = xn; fx = fn; break; }
        tstep /= 2;
      }
      if (!moved) { converged = gnorm < 1e-5; break; }
    }
    return { x: x, f: fx, converged: converged, grad: grad };
  }

  // Method-of-moments start: Psi = sum_i (r_i r_i' - S_i) / (k - q) from the fixed-effect residuals, projected onto
  // the positive semi-definite matrices; returned as Cholesky parameters (l11, l21, l22). null if not finite.
  function momStart(st, fe, k, q) {
    var P = [[0, 0], [0, 0]], i, a, b;
    for (i = 0; i < k; i++) {
      var r = [st.y[i][0] - fe.fitted[i][0], st.y[i][1] - fe.fitted[i][1]];
      for (a = 0; a < 2; a++) for (b = 0; b < 2; b++) P[a][b] += (r[a] * r[b] - st.S[i][a][b]) / Math.max(1, k - q);
    }
    var tr = P[0][0] + P[1][1], det = P[0][0] * P[1][1] - P[0][1] * P[0][1], disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    var l1 = tr / 2 + disc, l2 = tr / 2 - disc;
    var v1 = P[0][1] !== 0 ? [l1 - P[1][1], P[0][1]] : (P[0][0] >= P[1][1] ? [1, 0] : [0, 1]), nv = Math.hypot(v1[0], v1[1]);
    v1 = [v1[0] / nv, v1[1] / nv];
    var v2 = [-v1[1], v1[0]], e1 = Math.max(l1, 0), e2 = Math.max(l2, 0);
    var Q = [[e1 * v1[0] * v1[0] + e2 * v2[0] * v2[0], e1 * v1[0] * v1[1] + e2 * v2[0] * v2[1]], [0, e1 * v1[1] * v1[1] + e2 * v2[1] * v2[1]]];
    if (![Q[0][0], Q[0][1], Q[1][1]].every(Number.isFinite)) return null;
    var l11 = Math.sqrt(Q[0][0]), l21 = l11 > 0 ? Q[0][1] / l11 : 0, l22 = Math.sqrt(Math.max(Q[1][1] - l21 * l21, 0));
    return [l11, l21, l22];
  }

  function standardize(data) {
    if (!data || !Array.isArray(data.y) || !Array.isArray(data.S) || !Array.isArray(data.X)) return "Data must give y, S and X.";
    var k = data.y.length;
    if (data.S.length !== k || data.X.length !== k) return "y, S and X must have one row per study.";
    var q1 = k ? data.X[0].length : 0, st = { k: k, q: q1 + 1, n: 2 * k, y: [], S: [], x: [] };
    for (var i = 0; i < k; i++) {
      var y = data.y[i], S = data.S[i], x = data.X[i];
      if (!Array.isArray(y) || y.length !== 2 || !y.every(Number.isFinite)) return "Study " + (i + 1) + ": both outcomes must be finite numbers.";
      var M = Array.isArray(S[0]) ? S : [[S[0], S[1]], [S[1], S[2]]];
      if (![M[0][0], M[0][1], M[1][0], M[1][1]].every(Number.isFinite)) return "Study " + (i + 1) + ": within-study covariance must be finite.";
      if (!chol(M)) return "Study " + (i + 1) + ": within-study covariance matrix is not positive definite.";
      if (!Array.isArray(x) || x.length !== q1 || !x.every(Number.isFinite)) return "Study " + (i + 1) + ": every moderator must be a finite number.";
      st.y.push(y.slice()); st.S.push(M); st.x.push([1].concat(x));
    }
    return st;
  }

  function fit(data, opts) {
    opts = opts || {};
    var method = String(opts.method || "REML").toUpperCase(), level = opts.level == null ? 95 : Number(opts.level);
    if (["REML", "ML", "FIXED"].indexOf(method) < 0) return { status: "refused", reason: "Unknown method " + method + "." };
    // The level is a percentage. The field declares 1 to 99.9, as the two sibling panels (inference.js, estimators.js)
    // enforce; here 0.95, a proportion typed into the per cent field, was accepted and gave a 0.95% interval.
    if (!(level >= 1 && level <= 99.9)) return { status: "refused", reason: "Confidence level must be a number from 1 to 99.9 (percent)." };
    var st = standardize(data);
    if (typeof st === "string") return { status: "refused", reason: st };
    var k = st.k, q = st.q, p = 2 * q, n = st.n, npsi = method === "FIXED" ? 0 : 3;
    if (q < 2) return { status: "refused", reason: "Give at least one moderator (the intercept-only model is the page's main fit)." };
    // Identifiability: the coefficients must be estimable and the residual degrees of freedom must cover Psi.
    var XtX = zeros(q, q); st.x.forEach(function (x) { for (var a = 0; a < q; a++) for (var b = 0; b < q; b++) XtX[a][b] += x[a] * x[b]; });
    var cs = XtX.map(function (row, a) { return Math.sqrt(row[a]); }), XtXs = XtX.map(function (row, a) { return row.map(function (v, b) { return v / (cs[a] * cs[b]); }); });
    var LX = chol(XtXs), minPiv = LX ? Math.min.apply(null, LX.map(function (row, a) { return row[a]; })) : 0;
    if (!LX || minPiv < 1e-7) return { status: "refused", reason: "The moderators are collinear (or a moderator is constant), so the coefficients are not identifiable." };
    if (n - p < 1 + (method === "FIXED" ? 0 : 0)) return { status: "refused", reason: "Too few studies: " + n + " observations for " + p + " coefficients." };
    if (method !== "FIXED" && n - p < npsi) return { status: "refused", reason: "Too few studies for a random-effects meta-regression: " + n + " observations, " + p + " coefficients and 3 between-study covariance parameters. Use fewer moderators or the fixed-effect fit." };
    var warnings = [], Psi = [[0, 0], [0, 0]], opt = null;
    var fe = gls(st, Psi);
    if (!fe) return { status: "refused", reason: "The fixed-effect fit failed (singular weights)." };
    if (method !== "FIXED") {
      var mS = [0, 1].map(function (j) { return st.S.reduce(function (s, M) { return s + M[j][j]; }, 0) / k; });
      var rv = [0, 1].map(function (j) { var s = 0; for (var i = 0; i < k; i++) { var r = st.y[i][j] - fe.fitted[i][j]; s += r * r; } return s / Math.max(1, k - q); });
      // Each outcome is divided by its own size, so a log OR beside mmHg is optimised as well as two like outcomes;
      // Psi is scaled back at the end (the likelihood differs only by a constant).
      var sc = [0, 1].map(function (j) { return Math.sqrt(Math.max(mS[j], rv[j])); }), scale = 1;
      mS = mS.map(function (v, j) { return v / (sc[j] * sc[j]); }); rv = rv.map(function (v, j) { return v / (sc[j] * sc[j]); });
      // Optimise on centred and scaled moderators: the same column space, so the same Psi maximises the likelihood
      // (the REML term log|sum X'WX| only shifts by a constant), but far better conditioned (e.g. calendar years).
      var mu = [], sdv = [];
      for (var cj = 1; cj < q; cj++) { var col = st.x.map(function (x) { return x[cj]; }), mn = col.reduce(function (s, v) { return s + v; }, 0) / k; mu[cj] = mn; sdv[cj] = Math.sqrt(col.reduce(function (s, v) { return s + (v - mn) * (v - mn); }, 0) / k); }
      var stOpt = { k: k, q: q, n: n, y: st.y.map(function (y) { return [y[0] / sc[0], y[1] / sc[1]]; }), S: st.S.map(function (M) { return M.map(function (row, a) { return row.map(function (v, b) { return v / sc[a] / sc[b]; }); }); }), x: st.x.map(function (x) { return x.map(function (v, cj) { return cj === 0 ? 1 : (v - mu[cj]) / sdv[cj]; }); }) };
      var f = negll(stOpt, method);
      // Multistart: the (restricted) likelihood of Psi can have more than one local optimum, typically one on each
      // correlation face rho = +1 and rho = -1, so a single start (or starts in one region) can stop at the lower one.
      // Starts: the original five, a method-of-moments Psi (as mvmeta's non-iterative start), both rho = +/-1 faces at
      // three sizes, near-boundary interior correlations, and the corners where one or both variances are zero. Each
      // start is run by Nelder-Mead and polished by Newton; the highest log-likelihood is kept.
      var t0 = [0, 1].map(function (j) { return Math.sqrt(Math.max(rv[j] - mS[j], 0.05 * mS[j], 1e-12)); });
      var starts = [[t0[0], 0, t0[1]], [t0[0], 0.5 * t0[1], 0.8 * t0[1]], [t0[0], -0.5 * t0[1], 0.8 * t0[1]], [0.3 * t0[0], 0, 0.3 * t0[1]], [3 * t0[0], 0, 3 * t0[1]]];
      var mm = momStart(st, fe, k, q);
      if (mm) mm = [mm[0] / sc[0], mm[1] / sc[1], mm[2] / sc[1]];
      if (mm) starts.push(mm, [mm[0], mm[1], Math.max(mm[2], 0.3 * t0[1])]);
      [1, -1].forEach(function (sg) {
        [0.3, 1, 3].forEach(function (m) { starts.push([m * t0[0], sg * m * t0[1], 0]); });
        starts.push([t0[0], sg * 0.9 * t0[1], Math.sqrt(1 - 0.81) * t0[1]]);
        if (mm) starts.push([Math.max(mm[0], 1e-3 * t0[0]), sg * Math.sqrt(mm[1] * mm[1] + mm[2] * mm[2]), 0]);
      });
      starts.push([0, 0, t0[1]], [t0[0], 0, 0], [0, 0, 0]);
      var cands = [];
      // Two first steps per start: one in each outcome's own size, one in the larger outcome's size.
      var wide = [0, 1].map(function (j) { return Math.max(sc[0], sc[1]) / sc[j]; });
      [[1, 1, 1], [wide[0], wide[1], wide[1]]].forEach(function (w) {
        starts.forEach(function (s0) {
          var r = nelderMead(f, s0, s0.map(function (v, m) { return 0.3 * Math.max(Math.abs(v), 0.1 * w[m]); }), 4000, 1e-14);
          if (!isFinite(r.f)) return;
          // Newton in units of the point reached (per outcome), so its steps and gradient test suit a small Psi too.
          var u1 = Math.max(Math.abs(r.x[0]), 1e-3), u2 = Math.max(Math.hypot(r.x[1], r.x[2]), 1e-3), u = [u1, u2, u2];
          var o = newton(function (z) { return f(z.map(function (v, m) { return v * u[m]; })); }, r.x.map(function (v, m) { return v / u[m]; }), 1);
          o.x = o.x.map(function (v, m) { return v * u[m]; });
          cands.push(o);
        });
      });
      if (!cands.length) return { status: "refused", reason: "The likelihood could not be evaluated for any starting value." };
      cands.sort(function (a, b) { return a.f - b.f; });
      opt = cands[0];
      var others = cands.filter(function (o) {
        if (!(o.converged && o.f - opt.f > 1e-6)) return false;
        var P = psiOf(o.x), B = psiOf(opt.x), d = 0, sz = 0;
        for (var a = 0; a < 2; a++) for (var b2 = 0; b2 < 2; b2++) { d = Math.max(d, Math.abs(P[a][b2] - B[a][b2])); sz = Math.max(sz, Math.abs(B[a][b2])); }
        return d > 1e-4 * Math.max(sz, 1e-8 * scale * scale);
      });
      if (others.length) {
        var lo = others[others.length - 1], Pl = psiOf(lo.x), rl = Pl[0][0] > 0 && Pl[1][1] > 0 ? Pl[0][1] / Math.sqrt(Pl[0][0] * Pl[1][1]) : null;
        warnings.push("The " + (method === "REML" ? "restricted " : "") + "likelihood has more than one local optimum: different starting values converged to different between-study covariances (log-likelihood differences up to " + (lo.f - opt.f).toPrecision(3) + (rl == null ? "" : ", e.g. a correlation of " + rl.toFixed(3)) + "). The page reports the highest; software run from a single start (mvmeta, mixmeta defaults) may report a lower optimum.");
      }
      Psi = psiOf(opt.x);
      var ev = (function (M) { var tr = M[0][0] + M[1][1], det = M[0][0] * M[1][1] - M[0][1] * M[0][1], disc = Math.sqrt(Math.max(0, tr * tr / 4 - det)); return [tr / 2 - disc, tr / 2 + disc]; })(Psi);
      var boundary = ev[0] <= 1e-6 * Math.max(ev[1], 1e-12 * scale * scale) || Psi[0][0] <= 1e-10 * scale * scale || Psi[1][1] <= 1e-10 * scale * scale;
      if (boundary) warnings.push("The between-study covariance is estimated on the boundary (singular): a between-study variance is near zero or the correlation is near +/-1. The coefficients are still the GLS at this estimate, but the correlation is not well identified and other software may stop at a different boundary point.");
      Psi = Psi.map(function (row, a) { return row.map(function (v, b) { return v * sc[a] * sc[b]; }); });
      if (!opt.converged) warnings.push("The optimiser did not reach a vanishing gradient (largest gradient component " + Math.max.apply(null, opt.grad.map(Math.abs)).toExponential(2) + "); treat the estimates with caution.");
    }
    var gr = gls(st, Psi);
    if (!gr) return { status: "refused", reason: "The final GLS fit failed." };
    var ll = method === "FIXED" ? loglik(st, gr, "ML") : loglik(st, gr, method);
    var LXtX = chol(XtX), ldXtX = 2 * logdetL(LXtX); // log|sum X_i'X_i| = 2 log|X'X| for X_i = I_2 (x) x_i'
    var llMix = method === "REML" ? ll + 0.5 * ldXtX : ll;
    var df = p + npsi, nobs = method === "REML" ? n - p : n;
    var zc = qnorm(1 - (1 - level / 100) / 2);
    var names = ["(Intercept)"].concat(data.names && data.names.length === q - 1 ? data.names.map(String) : st.x[0].slice(1).map(function (_, j) { return "x" + (j + 1); }));
    var coef = gr.beta.map(function (b, m) {
      var se = Math.sqrt(gr.vcov[m][m]), z = b / se;
      return { outcome: m < q ? 0 : 1, term: names[m % q], est: b, se: se, z: z, p: 2 * pnormUpper(Math.abs(z)), lo: b - zc * se, hi: b + zc * se };
    });
    // qtest.mvmeta at the fixed-effect fit with the same moderators
    var Q = fe.rss, Qdf = n - p, Qj = [0, 0];
    for (var i = 0; i < k; i++) for (var j = 0; j < 2; j++) { var r = st.y[i][j] - fe.fitted[i][j]; Qj[j] += r * r / st.S[i][j][j]; }
    var het = {
      Q: Q, df: Qdf, p: pchisqUpper(Q, Qdf), I2: Q > 0 ? Math.max(0, (Q - Qdf) / Q) * 100 : 0,
      perOutcome: Qj.map(function (v) { return { Q: v, df: k - q, p: pchisqUpper(v, k - q) }; })
    };
    function wald(idx) { var b = idx.map(function (m) { return gr.beta[m]; }), W = quad(cholInv(chol(sub(gr.vcov, idx))), b); return { chi2: W, df: idx.length, p: pchisqUpper(W, idx.length) }; }
    var s1 = [], s2 = []; for (var m = 1; m < q; m++) { s1.push(m); s2.push(q + m); }
    var sd = [Math.sqrt(Psi[0][0]), Math.sqrt(Psi[1][1])];
    return {
      status: "ok", method: method, level: level, k: k, q: q, n: n, p: p, names: names,
      coef: coef, beta: gr.beta, vcov: gr.vcov,
      Psi: Psi, tau: sd, rho: sd[0] > 0 && sd[1] > 0 ? Psi[0][1] / (sd[0] * sd[1]) : null,
      logLik: ll, logLikMixmeta: llMix, AIC: -2 * ll + 2 * df, BIC: -2 * ll + Math.log(nobs) * df, npar: df,
      het: het,
      wald: { all: wald(s1.concat(s2)), outcome1: wald(s1), outcome2: wald(s2) },
      fitted: gr.fitted, converged: opt ? opt.converged : true, warnings: warnings
    };
  }

  // A positive definite starting value next to a fitted Psi (2 x 2): variances floored at 1e-6 of the larger of the
  // largest variance in Psi and the mean within-study variance, correlation pulled inside +/-(1 - 1e-6). An interior
  // Psi is returned unchanged (moved = false).
  function pdStart(P, S) {
    var sc = 0, n = 0;
    (S || []).forEach(function (r) { [r[0], r[2]].forEach(function (v) { if (isFinite(v) && v > 0) { sc += v; n++; } }); });
    var lo = 1e-6 * Math.max(P[0][0], P[1][1], n ? sc / n : 0, 1e-300);
    var a = Math.max(P[0][0], lo), d = Math.max(P[1][1], lo), lim = (1 - 1e-6) * Math.sqrt(a * d);
    var c0 = (P[0][1] + P[1][0]) / 2, c = Math.max(-lim, Math.min(lim, c0));
    var moved = a !== P[0][0] || d !== P[1][1] || c !== c0;
    return { Psi: moved ? [[a, c], [c, d]] : P, moved: moved };
  }

  // R script reproducing the fit with mvmeta (labels are not interpolated; studies are numbered).
  function rScript(data, opts, outcomes) {
    var method = String((opts && opts.method) || "REML").toLowerCase(), names = data.names.map(function (s, j) { return "x" + (j + 1); });
    var col = function (a) { return "c(" + a.map(function (v) { return String(v); }).join(", ") + ")"; };
    var S = data.S.map(function (M) { return Array.isArray(M[0]) ? [M[0][0], M[0][1], M[1][1]] : M; });
    var lines = [
      "# Bivariate meta-regression from the Ahmadmeta multivariate-ma page, reproduced with mvmeta.",
      "# Outcomes: 1 = " + JSON.stringify(String((outcomes || [])[0] || "outcome 1")).replace(/[^\x20-\x7e]/g, "?") + ", 2 = " + JSON.stringify(String((outcomes || [])[1] || "outcome 2")).replace(/[^\x20-\x7e]/g, "?") + "; moderators x1.. are in the page's order: " + data.names.map(function (s) { return JSON.stringify(String(s)).replace(/[^\x20-\x7e]/g, "?"); }).join(", "),
      "library(mvmeta)",
      "dat <- data.frame(y1 = " + col(data.y.map(function (r) { return r[0]; })) + ",",
      "                  y2 = " + col(data.y.map(function (r) { return r[1]; })) + "," ];
    names.forEach(function (nm, j) { lines.push("                  " + nm + " = " + col(data.X.map(function (r) { return r[j]; })) + ","); });
    lines.push("                  v1 = " + col(S.map(function (r) { return r[0]; })) + ", c12 = " + col(S.map(function (r) { return r[1]; })) + ", v2 = " + col(S.map(function (r) { return r[2]; })) + ")");
    // Start mvmeta at the page's fitted Psi: its default single start can stop at another local optimum. mvmeta needs
    // a positive definite start (checkPD, then chol), and on the boundary the page's Psi is singular or, by rounding,
    // indefinite, so only the starting value is moved just inside (pdStart); the page's own Psi is compared below.
    var P = opts && opts.Psi, start = "", st = null;
    if (method !== "fixed" && P && [P[0][0], P[0][1], P[1][0], P[1][1]].every(isFinite)) {
      st = pdStart(P, S);
      start = ", initPsi = matrix(c(" + [st.Psi[0][0], st.Psi[1][0], st.Psi[0][1], st.Psi[1][1]].map(function (v) { return String(v); }).join(", ") + "), 2)";
      if (st.moved) lines.push("# The page's between-study covariance is on the boundary (singular). mvmeta needs a positive definite starting", "# value, so initPsi below is the page's Psi moved just inside the boundary; it is only where the search starts.");
    }
    lines.push("fit <- mvmeta(cbind(y1, y2) ~ " + names.join(" + ") + ", S = dat[, c(\"v1\", \"c12\", \"v2\")], data = dat, method = \"" + method + "\", control = list(reltol = 1e-14, maxiter = 10000" + start + "))");
    var lv = opts && opts.level != null ? Number(opts.level) : 95;
    lines.push("summary(fit, ci.level = " + String(lv / 100) + ")", "qtest(fit)", "fit$Psi", "logLik(fit)");
    // Comparison with the page. The log-likelihood decides: on the boundary it is flat in Psi, so Psi (and with it the
    // coefficients) can differ where the likelihood does not, and mvmeta's Cholesky search only approaches the boundary.
    var ll = opts && opts.logLik, b = opts && opts.beta;
    if (typeof ll === "number" && isFinite(ll) && Array.isArray(b) && b.length && b.every(function (v) { return typeof v === "number" && isFinite(v); })) {
      var bd = !!(st && st.moved);
      lines.push(
        "",
        "# ---- Check against the page ----",
        "page_logLik <- " + String(ll),
        "page_coef <- " + col(b) + "  # outcome 1 (intercept, x1, ..), then outcome 2",
        "page_boundary <- " + (bd ? "TRUE" : "FALSE") + "  # the page's Psi is singular (variance near 0 or correlation near +/-1)",
        "d_ll <- as.numeric(logLik(fit)) - page_logLik",
        "d_b <- max(abs(as.numeric(coef(fit)) - page_coef) / sqrt(diag(vcov(fit))))",
        "tol_ll <- (if (page_boundary) 1e-5 else 1e-6) * max(1, abs(page_logLik))",
        "tol_b <- if (page_boundary) 1e-2 else 2e-3  # in standard errors",
        "cat(sprintf(\"\\nlogLik: mvmeta %.8f, page %.8f (difference %.2e, tolerance %.0e)\\n\", as.numeric(logLik(fit)), page_logLik, d_ll, tol_ll))",
        "cat(sprintf(\"largest coefficient difference: %.2e standard errors (tolerance %.0e)\\n\", d_b, tol_b))",
        "if (!is.finite(d_ll) || !is.finite(d_b)) {",
        "  cat(\"CHECK: NOT CHECKED - mvmeta did not return a finite log-likelihood or coefficients.\\n\")",
        "} else if (d_ll > tol_ll) {",
        "  cat(\"CHECK: MISMATCH - mvmeta reached a higher log-likelihood than the page, so the page is not at the optimum.\\n\")",
        "} else if (d_ll < -tol_ll) {",
        "  cat(\"CHECK: NOT CHECKED - mvmeta stopped at a lower log-likelihood than the page from this starting value, so this run neither confirms nor contradicts the page.\\n\")",
        "} else if (d_b > tol_b) {",
        "  cat(\"CHECK: NOT CHECKED - the log-likelihoods agree but the coefficients differ: the likelihood is flat between the two estimates\", if (page_boundary) \" (boundary fit)\" else \"\", \", and this run cannot decide between them.\\n\", sep = \"\")",
        "} else {",
        "  cat(\"CHECK: MATCH - mvmeta reproduces the page's log-likelihood and coefficients within tolerance\", if (page_boundary) \" (boundary fit: Psi itself is not compared).\\n\" else \".\\n\", sep = \"\")",
        "}");
    }
    return lines.join("\n") + "\n";
  }

  var api = { fit: fit, rScript: rScript, _internal: { gls: gls, pchisqUpper: pchisqUpper, qnorm: qnorm } };
  g.AlmMvMetareg = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
