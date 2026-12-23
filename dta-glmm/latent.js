/* Latent class meta-analysis of two diagnostic tests without a gold standard, one random effect
 * (Nikoloulopoulos 2025, Biometrics 81(2):ujaf037; R package CopulaREMADA, imperfectREMADA.norm / .beta).
 *
 *   Study i has counts (y11, y10, y01, y00) of test-1 / test-2 results (+/-) in n_i subjects.
 *   Latent disease status with prevalence pi, test sensitivities Se1 Se2 and specificities Sp1 Sp2:
 *     p11 = pi Se1 Se2 + (1-pi)(1-Sp1)(1-Sp2),  p10 = pi Se1 (1-Se2) + (1-pi)(1-Sp1) Sp2,
 *     p01 = pi (1-Se1) Se2 + (1-pi) Sp1 (1-Sp2),  p00 = 1 - p11 - p10 - p01,
 *   conditional independence of the tests given disease. One of the five parameters (select.random,
 *   1 = pi, 2 = Se1, 3 = Se2, 4 = Sp1, 5 = Sp2) varies between studies, logit-normal or beta; the other
 *   four are common. Marginal likelihood by a Gauss-Legendre rule on the unit interval: 30 points in
 *   as-R mode; all-studies fits double from 200 up to 3200, checking estimates, likelihood and curvature.
 * Dependencies: copula.js (quadrature rule, qbeta, qnorm).
 */
(function (root) {
  'use strict';
  var K = (typeof module !== 'undefined' && module.exports) ? require('./copula.js') : root.DtaCopula;
  var GL30 = K.legendre01(30), RULES = { 30: GL30 }, N_STABLE = 200;
  function rule(n) { return RULES[n] || (RULES[n] = K.legendre01(n)); }
  var expit = function (x) { return 1 / (1 + Math.exp(-x)); }, logit = function (p) { return Math.log(p / (1 - p)); };

  function checkData(d) {
    ['y11', 'y10', 'y01', 'y00'].forEach(function (c) { if (!Array.isArray(d[c])) throw new Error('data.' + c + ' must be an array.'); });
    var n = d.y11.length;
    if (['y10', 'y01', 'y00'].some(function (c) { return d[c].length !== n; })) throw new Error('All count arrays (y11, y10, y01, y00) must have the same length.');
    if (n < 3) throw new Error('At least 3 studies are needed.');
    for (var i = 0; i < n; i++) ['y11', 'y10', 'y01', 'y00'].forEach(function (c) { var v = d[c][i]; if (!(v >= 0) || Math.floor(v) !== v) throw new Error('Study ' + (i + 1) + ': ' + c + ' must be a whole number of 0 or more.'); });
    for (var q = 0; q < n; q++) if (d.y11[q] + d.y10[q] + d.y01[q] + d.y00[q] === 0) throw new Error('Study ' + (q + 1) + ' has no subjects (all four counts are 0).');
    return n;
  }
  // negative log-likelihood (R: imperfect.REMADA.loglik.norm / .beta); param on the R scale:
  // five logits, then log(sigma) (norm) or logit(gamma) (beta)
  function negLogLik(margin, sel, param, d, mode, info, nodes) {      // mode 'r' (default here): as R, studies whose probability underflows to 0 are dropped; 'stable': log-sum-exp, all studies
    var GL = rule(nodes || (mode === 'stable' ? N_STABLE : 30));
    var p = param.slice(0, 5).map(expit), nq = GL.nodes.length, j, i, x = new Array(nq);
    if (margin === 'norm') {
      if (p[2] + p[4] - 1 < 0) return 1e10;
      var si = Math.exp(param[5]), mu = logit(p[sel - 1]);
      for (j = 0; j < nq; j++) x[j] = expit(mu + si * K.qnorm(GL.nodes[j]));
    } else {
      var g = expit(param[5]), a = p[sel - 1] / g - p[sel - 1], b = (1 - p[sel - 1]) * (1 - g) / g;
      for (j = 0; j < nq; j++) x[j] = K.qbeta(GL.nodes[j], a, b);
    }
    var N = d.y11.length, total = 0, lst = [0, 0, 0, 0, 0], stable = mode === 'stable', lw = GL.w.map(Math.log), dropped = [];
    var lg = function (y, p) { return y ? (p > 0 ? y * Math.log(p) : -Infinity) : 0; };
    for (i = 0; i < N; i++) {
      var s = 0, terms = stable ? new Array(nq) : null, mx = -Infinity;
      for (j = 0; j < nq; j++) {
        for (var k = 0; k < 5; k++) lst[k] = k === sel - 1 ? x[j] : p[k];
        var p11 = lst[0] * lst[1] * lst[2] + (1 - lst[0]) * (1 - lst[3]) * (1 - lst[4]);
        var p10 = lst[0] * lst[1] * (1 - lst[2]) + (1 - lst[0]) * (1 - lst[3]) * lst[4];
        var p01 = lst[0] * (1 - lst[1]) * lst[2] + (1 - lst[0]) * lst[3] * (1 - lst[4]);
        var p00 = stable ? lst[0] * (1 - lst[1]) * (1 - lst[2]) + (1 - lst[0]) * lst[3] * lst[4] : 1 - p11 - p10 - p01;
        var f = (d.y11[i] ? d.y11[i] * Math.log(p11) : 0) + (d.y10[i] ? d.y10[i] * Math.log(p10) : 0) + (d.y01[i] ? d.y01[i] * Math.log(p01) : 0) + (d.y00[i] ? d.y00[i] * Math.log(p00) : 0);
        if (stable) { f = lg(d.y11[i], p11) + lg(d.y10[i], p10) + lg(d.y01[i], p01) + lg(d.y00[i], p00); terms[j] = lw[j] + f; if (terms[j] > mx) mx = terms[j]; }
        else s += GL.w[j] * Math.exp(f);
      }
      if (stable) {
        if (mx === -Infinity) { total += -1e300; continue; }
        var ss = 0; for (j = 0; j < nq; j++) ss += Math.exp(terms[j] - mx);
        total += mx + Math.log(ss);
        if (info && !(Math.exp(mx) * ss > 0)) dropped.push(i);               // R would see 0 here
      } else if (s !== 0) total += Math.log(s);
      else if (info) dropped.push(i);
    }
    if (info) info.dropped = dropped;
    return -total;
  }

  function nelderMead(f, x0, step, tol, maxit) {
    var n = x0.length, S = [x0.slice()], i, j;
    for (i = 0; i < n; i++) { var x = x0.slice(); x[i] += step[i]; S.push(x); }
    var F = S.map(f);
    for (var it = 0; it < maxit; it++) {
      var ord = S.map(function (s, k) { return k; }).sort(function (a, b) { return F[a] - F[b]; });
      S = ord.map(function (k) { return S[k]; }); F = ord.map(function (k) { return F[k]; });
      if (Math.abs(F[n] - F[0]) < tol && it > 20) break;
      var c = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += S[i][j] / n;
      var xr = c.map(function (v, j) { return v + (v - S[n][j]); }), fr = f(xr);
      if (fr < F[0]) { var xe = c.map(function (v, j) { return v + 2 * (v - S[n][j]); }), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
      else {
        var xc = fr < F[n] ? c.map(function (v, j) { return v + 0.5 * (xr[j] - v); }) : c.map(function (v, j) { return v + 0.5 * (S[n][j] - v); }), fc = f(xc);
        if (fc < Math.min(fr, F[n])) { S[n] = xc; F[n] = fc; } else for (i = 1; i <= n; i++) { S[i] = S[i].map(function (v, j) { return S[0][j] + 0.5 * (v - S[0][j]); }); F[i] = f(S[i]); }
      }
    }
    var b = 0; for (i = 1; i <= n; i++) if (F[i] < F[b]) b = i;
    return { x: S[b], f: F[b] };
  }
  function hessian(f, x) {
    var n = x.length, H = [], h = x.map(function (v) { return 1e-4 * Math.max(Math.abs(v), 1); }), f0 = f(x), i, j;
    for (i = 0; i < n; i++) H.push(new Array(n).fill(0));
    for (i = 0; i < n; i++) for (j = i; j < n; j++) {
      var v;
      if (i === j) { var a = x.slice(), b = x.slice(); a[i] += h[i]; b[i] -= h[i]; v = (f(a) - 2 * f0 + f(b)) / (h[i] * h[i]); }
      else { var pp = x.slice(), pm = x.slice(), mp = x.slice(), mm = x.slice(); pp[i] += h[i]; pp[j] += h[j]; pm[i] += h[i]; pm[j] -= h[j]; mp[i] -= h[i]; mp[j] += h[j]; mm[i] -= h[i]; mm[j] -= h[j]; v = (f(pp) - f(pm) - f(mp) + f(mm)) / (4 * h[i] * h[j]); }
      H[i][j] = H[j][i] = v;
    }
    return H;
  }
  function invDiag(M) {
    var n = M.length, A = M.map(function (r, i) { return r.concat(Array.from({ length: n }, function (_, j) { return i === j ? 1 : 0; })); }), i, j, k;
    // Positive inverse diagonals do not establish a valid covariance. Require the
    // entire Hessian to be positive definite above a relative numerical floor.
    // Cholesky of H - floor * I rejects negative and near-zero curvature directions.
    var scale = Math.max.apply(null, M.map(function (r, i) { return r[i]; }));
    if (!(scale > 0) || !M.every(function (r) { return r.every(Number.isFinite); })) return null;
    var C = M.map(function () { return new Array(n).fill(0); });
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      var s = M[i][j] - (i === j ? 1e-6 * scale : 0);
      for (k = 0; k < j; k++) s -= C[i][k] * C[j][k];
      if (!Number.isFinite(s) || (i === j && s <= 0)) return null;
      C[i][j] = i === j ? Math.sqrt(s) : s / C[j][j];
    }
    for (i = 0; i < n; i++) {
      var piv = i; for (k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[piv][i])) piv = k;
      if (Math.abs(A[piv][i]) < 1e-14) return null;
      var t = A[i]; A[i] = A[piv]; A[piv] = t; var dd = A[i][i]; for (j = 0; j < 2 * n; j++) A[i][j] /= dd;
      for (k = 0; k < n; k++) if (k !== i) { var m = A[k][i]; for (j = 0; j < 2 * n; j++) A[k][j] -= m * A[i][j]; }
    }
    var diag = A.map(function (r, i) { return r[n + i]; });
    return diag.every(function (z) { return Number.isFinite(z) && z > 0; }) ? diag : null;
  }

  function fit(data, margin, sel, o) {
    o = o || {};
    if (margin !== 'beta' && margin !== 'norm') throw new Error('margin must be "beta" or "norm".');
    if (!(sel >= 1 && sel <= 5) || Math.floor(sel) !== sel) throw new Error('select.random must be 1 (prevalence), 2 (sensitivity 1), 3 (sensitivity 2), 4 (specificity 1) or 5 (specificity 2).');
    var n = checkData(data);
    var mode = o.mode === 'r' ? 'r' : 'stable';
    var nodes = mode === 'r' ? 30 : N_STABLE, maxNodes = o.maxQuadratureNodes == null ? 3200 : o.maxQuadratureNodes;
    if (!Number.isInteger(maxNodes) || maxNodes < N_STABLE || maxNodes > 3200) throw new Error('maxQuadratureNodes must be an integer from 200 to 3200.');
    var f = function (x) { return negLogLik(margin, sel, x, data, mode, null, nodes); };
    var last = margin === 'norm' ? Math.log(0.5) : logit(0.1);
    var starts = [[0.6, 0.6, 0.6, 0.6, 0.6].map(logit).concat([last]),            // the package's example start
                  [0.3, 0.8, 0.8, 0.85, 0.85].map(logit).concat([margin === 'norm' ? Math.log(0.7) : logit(0.2)]),
                  [0.5, 0.9, 0.7, 0.7, 0.9].map(logit).concat([margin === 'norm' ? Math.log(0.3) : logit(0.05)])], best = null;
    function optimise(seeds) {
      best = null;
      seeds.forEach(function (st) { var b = nelderMead(f, st, st.map(function () { return 0.4; }), 1e-9, 1200); if (!best || b.f < best.f) best = b; });
      for (var r = 0, prev = Infinity; r < 10 && prev - best.f > 1e-10; r++) {
        prev = best.f; var nb = nelderMead(f, best.x, best.x.map(function () { return 0.1 / (1 + r); }), 1e-12, 1500); if (nb.f < best.f) best = nb;
      }
    }
    optimise(starts);
    var previous = null, quadrature = { nodes: nodes, converged: false };
    while (true) {
      var x = best.x, H = hessian(f, x), v = invDiag(H), rInfo = {};
      negLogLik(margin, sel, x, data, 'r', rInfo);          // which studies R's likelihood would drop at this optimum
      var est = x.slice(0, 5).map(expit).concat([margin === 'norm' ? Math.exp(x[5]) : expit(x[5])]);
      var se = v ? x.map(function (xi, i) { var s = Math.sqrt(v[i]); return i < 5 ? s * expit(xi) * (1 - expit(xi)) : (margin === 'norm' ? s * Math.exp(xi) : s * expit(xi) * (1 - expit(xi))); }) : null;
      var covarianceValid = se !== null && se.every(Number.isFinite);
      if (!covarianceValid) se = null;
      var boundary = est.slice(0, 5).some(function (p) { return p < 1e-3 || p > 1 - 1e-3; }) ||
        (margin === 'norm' ? est[5] < 1e-3 || est[2] + est[4] - 1 < 1e-5 : est[5] < 1e-6 || est[5] > 1 - 1e-6) ||
        (se || []).some(function (z) { return z < 1e-6; });   // Hessian SEs are meaningless on the boundary
      if (boundary) se = null;
      // Absolute likelihood tolerance prevents large cohorts from relaxing the convergence gate.
      // Compare curvature as well as SEs: inverse-Hessian diagonals alone can hide unstable directions.
      if (previous) {
        quadrature.converged = Math.abs(best.f - previous.f) < 1e-5 &&
          est.every(function (z, i) { return Math.abs(z - previous.est[i]) < 1e-4 * Math.max(1, Math.abs(z)); }) &&
          H.every(function (row, i) { return row.every(function (z, j) { return Number.isFinite(z) && Math.abs(z - previous.H[i][j]) < 1e-3 * Math.max(1, Math.sqrt(Math.abs(H[i][i] * H[j][j]))); }); }) &&
          (se === null ? previous.se === null : previous.se !== null && se.every(function (z, i) { return z === null ? previous.se[i] === null : previous.se[i] !== null && Math.abs(z - previous.se[i]) < 1e-6 + 0.005 * Math.abs(z); }));
      }
      quadrature.nodes = nodes;
      if (mode === 'r' || quadrature.converged) return { margin: margin, select: sel, k: n, logLik: -best.f, estimates: est, se: se, covarianceValid: covarianceValid, boundary: boundary, mode: mode, quadrature: quadrature, rDropped: rInfo.dropped, par: x, names: ['prevalence', 'sensitivity of test 1', 'sensitivity of test 2', 'specificity of test 1', 'specificity of test 2', margin === 'norm' ? 'SD of logit (random parameter)' : 'gamma (beta variance factor)'] };
      if (nodes >= maxNodes) throw new Error('Quadrature did not converge by ' + nodes + ' nodes; no estimates or standard errors are reported.');
      previous = { f: best.f, est: est, se: se, H: H };
      nodes = Math.min(2 * nodes, maxNodes);
      optimise([x]);
    }
  }
  var api = { fit: fit, negLogLik: negLogLik };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DtaLatent = api;
})(typeof window !== 'undefined' ? window : globalThis);
