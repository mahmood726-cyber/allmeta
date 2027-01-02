/* SPDX-License-Identifier: GPL-2.0-only
 * Ported in part or in full from: dosresmeta 2.2.0 (GPL-2 only); mvmeta 1.0.3 (GPL (>= 2)); R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* shared/dose-response.js — dose-response meta-analysis (dosresmeta-equivalent).
 *
 * Greenland & Longnecker (1992) / Orsini et al. (2006, 2012): pool dose-response curves across
 * studies that each report a log-RR (or log-OR) at several dose levels versus a reference level.
 * The non-reference log-RRs within a study share the reference group and are correlated; the GL
 * method reconstructs that covariance from the cell counts (Hamling et al. 2008 is the
 * alternative; "independent" ignores it).
 *
 * fitDR(studies, opts) ports the algorithms of the R packages dosresmeta 2.2.0 and mvmeta 1.0.3, and
 * reproduces dosresmeta on all 16 multi-study binary datasets it ships, across linear,
 * quadratic and restricted-cubic-spline models; GL/Hamling/independent covariance; two-stage
 * (REML/ML/MM/fixed, optional meta-regression) and one-stage (REML/ML/fixed) approaches; Q, Wald
 * and goodness-of-fit tests and predictions (hub/shared/tests/dose-response-dosresmeta-parity).
 * Doses enter relative to each study's reference dose, as in dosresmeta (center = TRUE).
 *
 * fit() (linear trend, per-study GLS slope pooled by shared/ma-core.js, so PM/DL are also
 * available) and fitSpline() (wrapper over fitDR) are kept for existing callers.
 *
 * History: up to Ahmadmeta 511aa72 the linear trend used raw rather than reference-relative doses
 * (wrong whenever a study's reference dose was not 0) and the spline pool used a Nelder–Mead
 * search that stopped far from the REML optimum for 4 knots; both are fixed here.
 *
 * References: Greenland S, Longnecker MP (1992) Am J Epidemiol 135:1301; Orsini N, Bellocco R,
 * Greenland S (2006) Stata J 6:40; Hamling J et al. (2008) Stat Med 27:954; Gasparrini A et al.
 * (2012) Stat Med 31:3821; Crippa A, Orsini N (2016) J Stat Softw 72(c01).
 */
(function (global) {
  "use strict";

  function _solve(S, b) {
    var n = b.length, M = S.map(function (r, i) { return r.slice().concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      var tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      var d = M[c][c]; if (Math.abs(d) < 1e-300) return null;
      for (var j = c; j <= n; j++) M[c][j] /= d;
      for (var r2 = 0; r2 < n; r2++) { if (r2 === c) continue; var f = M[r2][c]; for (var j2 = c; j2 <= n; j2++) M[r2][j2] -= f * M[c][j2]; }
    }
    return M.map(function (r) { return r[n]; });
  }

  // GL Newton reconstruction of adjusted case counts. levels: {dose, cases, n, y, v, ref}.
  // exact (opts.exactCovariance): cumulative-incidence data solve the risk-ratio equation, which has the
  // same form as the rate-ratio one, instead of the odds-ratio equation dosresmeta 2.2.0 uses for them.
  function _grl(levels, type, exact) {
    var ir = (type === "ir") || (!!exact && type === "ci");
    var totCases = levels.reduce(function (a, l) { return a + l.cases; }, 0);
    var nonref = [], refL = null;
    levels.forEach(function (l) { if (l.ref) refL = l; else nonref.push(l); });
    var Ax = nonref.map(function (l) { return l.cases; });
    for (var iter = 0; iter < 100; iter++) {
      var A0 = totCases - Ax.reduce(function (a, b) { return a + b; }, 0);
      var cx0 = ir ? 1 / A0 : 1 / A0 + 1 / (refL.n - A0);
      var e = nonref.map(function (l, j) {
        return ir
          ? l.y + Math.log(A0) + Math.log(l.n) - Math.log(Ax[j]) - Math.log(refL.n)
          : l.y + Math.log(A0) + Math.log(l.n - Ax[j]) - Math.log(Ax[j]) - Math.log(refL.n - A0);
      });
      var m = nonref.length, H = [];
      for (var i = 0; i < m; i++) H.push(new Array(m).fill(cx0));
      for (var i2 = 0; i2 < m; i2++) { var cxj = ir ? 1 / Ax[i2] : 1 / Ax[i2] + 1 / (nonref[i2].n - Ax[i2]); H[i2][i2] = cxj + cx0; }
      var dA = _solve(H, e); if (!dA) break;
      var maxd = 0; for (var k = 0; k < m; k++) { Ax[k] += dA[k]; maxd += dA[k] * dA[k]; }
      if (maxd < 1e-10) break;
    }
    var A0f = totCases - Ax.reduce(function (a, b) { return a + b; }, 0);
    return { Ax: Ax, A0: A0f, nonref: nonref, ref: refL };
  }

  function _studySlope(levels, type, exact) {
    var g = _grl(levels, type, exact), nonref = g.nonref, A0 = g.A0, N0 = g.ref.n, ir = (type === "ir"), ci = (type === "ci");
    // reference contribution s0 per design type
    var s0 = ir ? 1 / A0 : (ci ? 1 / A0 - 1 / N0 : 1 / A0 + 1 / (N0 - A0));
    var m = nonref.length;
    var si = nonref.map(function (l, j) {
      return s0 + (ir ? 1 / g.Ax[j] : (ci ? 1 / g.Ax[j] - 1 / l.n : 1 / g.Ax[j] + 1 / (l.n - g.Ax[j])));
    });
    var S = [];
    for (var a = 0; a < m; a++) {
      S.push(new Array(m));
      for (var b = 0; b < m; b++) S[a][b] = (a === b) ? nonref[a].v
        : Math.sqrt(nonref[a].v * nonref[b].v) * (s0 / Math.sqrt(si[a] * si[b]));
    }
    var refDose = g.ref.dose, d = nonref.map(function (l) { return l.dose - refDose; }), y = nonref.map(function (l) { return l.y; }); // dose relative to the study's reference (dosresmeta center = TRUE)
    var Sinv_d = _solve(S, d), Sinv_y = _solve(S, y);
    if (!Sinv_d || !Sinv_y) return null;
    var dSd = 0, dSy = 0;
    for (var i = 0; i < m; i++) { dSd += d[i] * Sinv_d[i]; dSy += d[i] * Sinv_y[i]; }
    if (!(dSd > 0)) return null;
    return { beta: dSy / dSd, varBeta: 1 / dSd };
  }

  // fit(studies, {type, method}) — studies: array of level arrays; each level
  // {dose, cases, n, logrr, se, type?}. Per-study type is read from the level's `type`
  // (default opts.type || 'cc'). Reference level has se null/NaN (v=0).
  function fit(studies, opts) {
    opts = opts || {};
    var defType = opts.type || "cc", method = opts.method || "REML";
    var per = [];
    studies.forEach(function (rows) {
      var type = (rows[0] && rows[0].type) || defType;
      var levels = rows.map(function (r) {
        var v = (r.se == null || isNaN(r.se)) ? 0 : r.se * r.se;
        return { dose: +r.dose, cases: +r.cases, n: +r.n, y: +r.logrr || 0, v: v, ref: v === 0 };
      });
      if (!levels.some(function (l) { return l.ref; })) return;
      var s = _studySlope(levels, type, !!opts.exactCovariance);
      if (s && isFinite(s.beta) && s.varBeta > 0) per.push(s);
    });
    if (per.length < 2) return { slope: per.length ? per[0].beta : NaN, se: NaN, tau2: 0, perStudy: per, k: per.length };
    var yi = per.map(function (p) { return p.beta; }), vi = per.map(function (p) { return p.varBeta; });
    var pooled = global.AlmMaCore.pool(yi, vi, { method: method });
    return { slope: pooled.mu, se: pooled.se, tau2: pooled.tau2, ciLo: pooled.ciLo, ciHi: pooled.ciHi, perStudy: per, k: per.length };
  }

  // ---- Restricted cubic spline (non-linear) dose-response ----
  // Generalises the two-stage GL pipeline to a coefficient VECTOR: per study a
  // multivariate GLS fit of the RCS basis, then a multivariate (mvmeta) REML pool.
  // Matches dosresmeta(formula = logrr ~ rcs(dose, k), method="reml").

  // R type-7 quantile on a sorted ascending array.
  function _quantile7(sorted, p) {
    var n = sorted.length; if (n === 1) return sorted[0];
    var h = (n - 1) * p, lo = Math.floor(h), frac = h - lo;
    return sorted[lo] + frac * (sorted[Math.min(lo + 1, n - 1)] - sorted[lo]);
  }
  // Harrell knot percentiles for k = 3,4,5 knots.
  var _KNOT_PCT = { 3: [0.10, 0.50, 0.90], 4: [0.05, 0.35, 0.65, 0.95], 5: [0.05, 0.275, 0.50, 0.725, 0.95] };
  function rcsKnots(doses, nk) {
    var s = doses.slice().sort(function (a, b) { return a - b; });
    return (_KNOT_PCT[nk] || _KNOT_PCT[3]).map(function (p) { return _quantile7(s, p); });
  }
  // Harrell restricted-cubic-spline basis: returns (nk-1) terms. First term is x; the
  // remaining are the truncated-power spline functions (Harrell, rms::rcspline.eval).
  function rcsBasis(x, kn) {
    var nk = kn.length, t1 = kn[0], tk = kn[nk - 1], tkm1 = kn[nk - 2], sc = (tk - t1) * (tk - t1);
    function pp(u) { return u > 0 ? u * u * u : 0; }
    var out = [x];
    for (var j = 0; j < nk - 2; j++) {
      var tj = kn[j];
      out.push((pp(x - tj) - pp(x - tkm1) * (tk - tj) / (tk - tkm1) + pp(x - tk) * (tkm1 - tj) / (tk - tkm1)) / sc);
    }
    return out;
  }

  // --- small dense-matrix helpers (p ≤ 5) ---
  function _matInv(M) {
    var n = M.length, A = M.map(function (r, i) { return r.concat(r.map(function (_, j) { return i === j ? 1 : 0; })); });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      var t = A[c]; A[c] = A[p]; A[p] = t; var d = A[c][c]; if (Math.abs(d) < 1e-300) return null;
      for (var j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (var r2 = 0; r2 < n; r2++) { if (r2 === c) continue; var f = A[r2][c]; for (var j2 = 0; j2 < 2 * n; j2++) A[r2][j2] -= f * A[c][j2]; }
    }
    return A.map(function (r) { return r.slice(n); });
  }
  function _logdet(M) { // via LU with partial pivoting
    var n = M.length, A = M.map(function (r) { return r.slice(); }), ld = 0;
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (p !== c) { var t = A[c]; A[c] = A[p]; A[p] = t; }
      var d = A[c][c]; if (Math.abs(d) < 1e-300) return -Infinity; ld += Math.log(Math.abs(d));
      for (var r2 = c + 1; r2 < n; r2++) { var f = A[r2][c] / d; for (var j = c; j < n; j++) A[r2][j] -= f * A[c][j]; }
    }
    return ld;
  }
  function _matVec(M, v) { return M.map(function (row) { return row.reduce(function (a, x, j) { return a + x * v[j]; }, 0); }); }
  function _quad(W, v) { var Wv = _matVec(W, v), s = 0; for (var i = 0; i < v.length; i++) s += v[i] * Wv[i]; return s; }

  // ==========================================================================================
  // fitDR — dosresmeta-equivalent dose-response meta-analysis.
  //
  // Ports the algorithms of the R packages dosresmeta 2.2.0 (Crippa & Orsini) and mvmeta 1.0.3
  // (Gasparrini) so that, given the same data, the app reproduces dosresmeta's estimates:
  //   covariance  "gl" (grl), "h" (hamling: Nelder–Mead on the pseudo-count equations), "indep"
  //   design      dose relative to each study's reference row (dosresmeta center = TRUE)
  //   models      linear, quadratic, restricted cubic spline (rms::rcs basis; any knots)
  //   2stage      per-study GLS, then the mvmeta estimators: "reml"/"ml" (10 (R)IGLS iterations
  //               from Ψ = 0.001·I, then BFGS = R's vmmin with the analytic gradient, reltol =
  //               sqrt(eps), maxit 100), "mm" (multivariate method of moments), "fixed";
  //               optional study-level covariate (meta-regression, dosresmeta `mod`)
  //   1stage      dosresmeta.reml/.ml (10 IGLS iterations from Ψ = 1e-4·I, then Nelder–Mead =
  //               R's nmmin, maxit 100) or "fixed"
  //   tests       qtest (Q, df, p; per coefficient), I², Wald (overall; non-linearity),
  //               gof (deviance, R², adjusted R², decorrelated residuals), predict (any xref)
  // ==========================================================================================
  var LOG2PI = Math.log(2 * Math.PI), SQRT_EPS = 1.4901161193847656e-8, Z975 = 1.959963984540054;

  function DRError(msg) { this.message = msg; this.name = "DRError"; }
  DRError.prototype = Object.create(Error.prototype);

  function mz(r, c) { var M = []; for (var i = 0; i < r; i++) M.push(new Array(c).fill(0)); return M; }
  function meye(n) { var M = mz(n, n); for (var i = 0; i < n; i++) M[i][i] = 1; return M; }
  function mt(A) { var r = A.length, c = A[0].length, T = mz(c, r); for (var i = 0; i < r; i++) for (var j = 0; j < c; j++) T[j][i] = A[i][j]; return T; }
  function mmul(A, B) {
    var r = A.length, n = B.length, c = B[0].length, C = mz(r, c);
    for (var i = 0; i < r; i++) { var Ai = A[i], Ci = C[i]; for (var k = 0; k < n; k++) { var a = Ai[k]; if (a === 0) continue; var Bk = B[k]; for (var j = 0; j < c; j++) Ci[j] += a * Bk[j]; } }
    return C;
  }
  function mvec(A, v) { return A.map(function (row) { var s = 0; for (var j = 0; j < v.length; j++) s += row[j] * v[j]; return s; }); }
  function madd(A, B) { return A.map(function (row, i) { return row.map(function (v, j) { return v + B[i][j]; }); }); }
  function mtrace(A) { var s = 0; for (var i = 0; i < A.length; i++) s += A[i][i]; return s; }
  function trProd(A, B) { var s = 0, n = A.length, m = B.length; for (var i = 0; i < n; i++) for (var k = 0; k < m; k++) s += A[i][k] * B[k][i]; return s; }
  function crossp(A) { return mmul(mt(A), A); }
  // R chol(): upper-triangular U with U'U = A; null when A is not positive definite.
  function cholU(A) {
    var n = A.length, U = mz(n, n);
    for (var j = 0; j < n; j++) {
      var s = A[j][j]; for (var k = 0; k < j; k++) s -= U[k][j] * U[k][j];
      if (!(s > 0)) return null;
      U[j][j] = Math.sqrt(s);
      for (var i = j + 1; i < n; i++) { var t = A[j][i]; for (var k2 = 0; k2 < j; k2++) t -= U[k2][j] * U[k2][i]; U[j][i] = t / U[j][j]; }
    }
    return U;
  }
  function invUpper(U) { // backsolve(U, diag(n))
    var n = U.length, X = mz(n, n);
    for (var c = 0; c < n; c++) for (var i = n - 1; i >= 0; i--) {
      var s = (i === c) ? 1 : 0; for (var k = i + 1; k < n; k++) s -= U[i][k] * X[k][c];
      X[i][c] = s / U[i][i];
    }
    return X;
  }
  function cholInv(A, what) { // chol2inv(chol(A))
    var U = cholU(A); if (!U) throw new DRError((what || "matrix") + " is not positive definite");
    var Ui = invUpper(U); return mmul(Ui, mt(Ui));
  }
  // Householder least squares (R qr.solve for a full-rank tall matrix): coef and R.
  function qrLS(A, b) {
    var n = A.length, p = A[0].length, Q = A.map(function (r) { return r.slice(); }), y = b.slice(), i, j, c;
    if (n < p) throw new DRError("singular matrix in least squares");
    var cn = []; for (j = 0; j < p; j++) { var s0 = 0; for (i = 0; i < n; i++) s0 += A[i][j] * A[i][j]; cn.push(Math.sqrt(s0)); }
    for (j = 0; j < p; j++) {
      var norm = 0; for (i = j; i < n; i++) norm += Q[i][j] * Q[i][j]; norm = Math.sqrt(norm);
      if (!(norm > 1e-7 * cn[j])) throw new DRError("singular matrix in least squares (rank-deficient design)");
      var alpha = Q[j][j] > 0 ? -norm : norm, v = [];
      for (i = j; i < n; i++) v.push(Q[i][j]); v[0] -= alpha;
      var vn = 0; for (i = 0; i < v.length; i++) vn += v[i] * v[i];
      if (vn > 0) {
        for (c = j; c < p; c++) { var s = 0; for (i = j; i < n; i++) s += v[i - j] * Q[i][c]; var f = 2 * s / vn; for (i = j; i < n; i++) Q[i][c] -= f * v[i - j]; }
        var sy = 0; for (i = j; i < n; i++) sy += v[i - j] * y[i]; var fy = 2 * sy / vn; for (i = j; i < n; i++) y[i] -= fy * v[i - j];
      }
    }
    var R = mz(p, p); for (i = 0; i < p; i++) for (j = i; j < p; j++) R[i][j] = Q[i][j];
    var coef = new Array(p).fill(0);
    for (i = p - 1; i >= 0; i--) { var t = y[i]; for (j = i + 1; j < p; j++) t -= R[i][j] * coef[j]; coef[i] = t / R[i][i]; }
    return { coef: coef, R: R };
  }
  function vcovFromR(R) { var Ri = invUpper(R); return mmul(Ri, mt(Ri)); }
  // Symmetric eigen-decomposition (cyclic Jacobi).
  function symEigen(A) {
    var n = A.length, a = A.map(function (r) { return r.slice(); }), V = meye(n);
    for (var sweep = 0; sweep < 100; sweep++) {
      var off = 0; for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
      if (off < 1e-300) break;
      for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) {
        if (a[p][q] === 0) continue;
        var th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (var k = 0; k < n; k++) { var akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (k = 0; k < n; k++) { var apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
        for (k = 0; k < n; k++) { var vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
      }
    }
    return { values: a.map(function (r, i) { return r[i]; }), vectors: V };
  }
  function fromEigen(e, vals) { var n = vals.length, M = mz(n, n); for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) { var s = 0; for (var k = 0; k < n; k++) s += e.vectors[i][k] * vals[k] * e.vectors[j][k]; M[i][j] = s; } return M; }
  function nearestPD(M) { // a covariance estimate must not have negative variances: such eigenvalues become sqrt(eps)
    var e = symEigen(M); if (Math.min.apply(null, e.values) >= 0) return M;
    return fromEigen(e, e.values.map(function (v) { return v < 0 ? SQRT_EPS : v; }));
  }
  // vech (lower triangle, column-major) <-> matrices
  function vechIdx(k) { var r = []; for (var b = 0; b < k; b++) for (var a = b; a < k; a++) r.push([a, b]); return r; }
  function xpnd(v, k) { var M = mz(k, k); vechIdx(k).forEach(function (ab, t) { M[ab[0]][ab[1]] = v[t]; M[ab[1]][ab[0]] = v[t]; }); return M; }
  function parToL(par, k) { var L = mz(k, k); vechIdx(k).forEach(function (ab, t) { L[ab[0]][ab[1]] = par[t]; }); return L; }
  function parToPsi(par, k) { var L = parToL(par, k); return mmul(L, mt(L)); }
  function psiToPar(Psi) { var U = cholU(Psi); if (!U) throw new DRError("between-study covariance is not positive definite"); var L = mt(U); return vechIdx(Psi.length).map(function (ab) { return L[ab[0]][ab[1]]; }); }
  function kron(A, B) { var ra = A.length, ca = A[0].length, rb = B.length, cb = B[0].length, K = mz(ra * rb, ca * cb);
    for (var i = 0; i < ra; i++) for (var j = 0; j < ca; j++) for (var k = 0; k < rb; k++) for (var l = 0; l < cb; l++) K[i * rb + k][j * cb + l] = A[i][j] * B[k][l]; return K; }

  // chi-square upper tail: 1 - P(df/2, x/2) (regularised incomplete gamma)
  function lgam(x) { // Lanczos (g = 7, n = 9)
    var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgam(1 - x);
    x -= 1; var a = c[0], t = x + 7.5; for (var i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a); }
  function pchisqUpper(x, df) {
    if (!(x > 0)) return 1; var a = df / 2, z = x / 2, gln = lgam(a);
    if (z < a + 1) { var ap = a, sum = 1 / a, del = sum; for (var n = 0; n < 1000; n++) { ap++; del *= z / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; } return 1 - sum * Math.exp(-z + a * Math.log(z) - gln); }
    var b = z + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (var i = 1; i < 1000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-16) break; }
    return Math.exp(-z + a * Math.log(z) - gln) * h;
  }

  // ---- R optim(method = "Nelder-Mead"): port of nmmin (src/appl/optim.c) ----
  function nmmin(fn, x0, maxit, reltol) {
    var n = x0.length, n1 = n + 1, C = n + 2, big = 1.0e+35, alpha = 1, bet = 0.5, gamm = 2;
    var P = mz(n1, n + 2), Bvec = x0.slice(), f = fn(Bvec), funcount = 1, fail = 0, i, j, L, H, VH, VL, VR, size, oldsize, step, trystep, calcvert, temp;
    if (!isFinite(f)) throw new DRError("function cannot be evaluated at initial parameters");
    var convtol = reltol * (Math.abs(f) + reltol);
    P[n1 - 1][0] = f; for (i = 0; i < n; i++) P[i][0] = Bvec[i];
    L = 1; size = 0; step = 0;
    for (i = 0; i < n; i++) if (0.1 * Math.abs(Bvec[i]) > step) step = 0.1 * Math.abs(Bvec[i]);
    if (step === 0) step = 0.1;
    for (j = 2; j <= n1; j++) {
      for (i = 0; i < n; i++) P[i][j - 1] = Bvec[i];
      trystep = step; while (P[j - 2][j - 1] === Bvec[j - 2]) { P[j - 2][j - 1] = Bvec[j - 2] + trystep; trystep *= 10; }
      size += trystep;
    }
    oldsize = size; calcvert = true;
    do {
      if (calcvert) {
        for (j = 0; j < n1; j++) if (j + 1 !== L) { for (i = 0; i < n; i++) Bvec[i] = P[i][j]; f = fn(Bvec); if (!isFinite(f)) f = big; funcount++; P[n1 - 1][j] = f; }
        calcvert = false;
      }
      VL = P[n1 - 1][L - 1]; VH = VL; H = L;
      for (j = 1; j <= n1; j++) if (j !== L) { f = P[n1 - 1][j - 1]; if (f < VL) { L = j; VL = f; } if (f > VH) { H = j; VH = f; } }
      if (VH <= VL + convtol) break;
      for (i = 0; i < n; i++) { temp = -P[i][H - 1]; for (j = 0; j < n1; j++) temp += P[i][j]; P[i][C - 1] = temp / n; }
      for (i = 0; i < n; i++) Bvec[i] = (1 + alpha) * P[i][C - 1] - alpha * P[i][H - 1];
      f = fn(Bvec); if (!isFinite(f)) f = big; funcount++; VR = f;
      if (VR < VL) {
        P[n1 - 1][C - 1] = f;
        for (i = 0; i < n; i++) { f = gamm * Bvec[i] + (1 - gamm) * P[i][C - 1]; P[i][C - 1] = Bvec[i]; Bvec[i] = f; }
        f = fn(Bvec); if (!isFinite(f)) f = big; funcount++;
        if (f < VR) { for (i = 0; i < n; i++) P[i][H - 1] = Bvec[i]; P[n1 - 1][H - 1] = f; }
        else { for (i = 0; i < n; i++) P[i][H - 1] = P[i][C - 1]; P[n1 - 1][H - 1] = VR; }
      } else {
        if (VR < VH) { for (i = 0; i < n; i++) P[i][H - 1] = Bvec[i]; P[n1 - 1][H - 1] = VR; }
        for (i = 0; i < n; i++) Bvec[i] = (1 - bet) * P[i][H - 1] + bet * P[i][C - 1];
        f = fn(Bvec); if (!isFinite(f)) f = big; funcount++;
        if (f < P[n1 - 1][H - 1]) { for (i = 0; i < n; i++) P[i][H - 1] = Bvec[i]; P[n1 - 1][H - 1] = f; }
        else if (VR >= VH) {
          calcvert = true; size = 0;
          for (j = 0; j < n1; j++) if (j + 1 !== L) for (i = 0; i < n; i++) { P[i][j] = bet * (P[i][j] - P[i][L - 1]) + P[i][L - 1]; size += Math.abs(P[i][j] - P[i][L - 1]); }
          if (size < oldsize) oldsize = size; else { fail = 10; break; }
        }
      }
    } while (funcount <= maxit);
    var x = []; for (i = 0; i < n; i++) x.push(P[i][L - 1]);
    if (funcount > maxit) fail = 1;
    return { x: x, f: P[n1 - 1][L - 1], fail: fail, count: funcount };
  }

  // ---- R optim(method = "BFGS"): port of vmmin (src/appl/optim.c), minimising fn ----
  function vmmin(fn, gr, b0, maxit, reltol) {
    var n = b0.length, b = b0.slice(), stepredn = 0.2, acctol = 0.0001, reltest = 10.0;
    var f = fn(b); if (!isFinite(f)) throw new DRError("initial value in 'vmmin' is not finite");
    var Fmin = f, funcount = 1, gradcount = 1, g = gr(b), iter = 1, ilast = gradcount, count, i, j, s;
    var t = new Array(n), X = new Array(n), c = new Array(n), B = mz(n, n), gradproj, steplength, accpoint, enough, D1, D2;
    do {
      if (ilast === gradcount) for (i = 0; i < n; i++) { for (j = 0; j < i; j++) B[i][j] = 0; B[i][i] = 1; }
      for (i = 0; i < n; i++) { X[i] = b[i]; c[i] = g[i]; }
      gradproj = 0;
      for (i = 0; i < n; i++) { s = 0; for (j = 0; j <= i; j++) s -= B[i][j] * g[j]; for (j = i + 1; j < n; j++) s -= B[j][i] * g[j]; t[i] = s; gradproj += s * g[i]; }
      if (gradproj < 0) {
        steplength = 1.0; accpoint = false;
        do {
          count = 0;
          for (i = 0; i < n; i++) { b[i] = X[i] + steplength * t[i]; if (reltest + X[i] === reltest + b[i]) count++; }
          if (count < n) { f = fn(b); funcount++; accpoint = isFinite(f) && (f <= Fmin + gradproj * steplength * acctol); if (!accpoint) steplength *= stepredn; }
        } while (!(count === n || accpoint));
        enough = (f > -Infinity) && Math.abs(f - Fmin) > reltol * (Math.abs(Fmin) + reltol);
        if (!enough) { count = n; Fmin = f; }
        if (count < n) {
          Fmin = f; g = gr(b); gradcount++; iter++; D1 = 0;
          for (i = 0; i < n; i++) { t[i] = steplength * t[i]; c[i] = g[i] - c[i]; D1 += t[i] * c[i]; }
          if (D1 > 0) {
            D2 = 0;
            for (i = 0; i < n; i++) { s = 0; for (j = 0; j <= i; j++) s += B[i][j] * c[j]; for (j = i + 1; j < n; j++) s += B[j][i] * c[j]; X[i] = s; D2 += s * c[i]; }
            D2 = 1.0 + D2 / D1;
            for (i = 0; i < n; i++) for (j = 0; j <= i; j++) B[i][j] += (D2 * t[i] * t[j] - X[i] * t[j] - t[i] * X[j]) / D1;
          } else ilast = gradcount;
        } else if (ilast < gradcount) { count = 0; ilast = gradcount; }
      } else { count = 0; if (ilast === gradcount) count = n; else ilast = gradcount; }
      if (iter >= maxit) break;
      if (gradcount - ilast > 2 * n) ilast = gradcount;
    } while (count !== n || ilast !== gradcount);
    return { x: b, f: Fmin, fail: iter < maxit ? 0 : 1, iter: iter };
  }

  // ---- generalised least squares (mvmeta/dosresmeta glsfit) ----
  function glsfit(Xl, yl, Sigl) {
    var o = { Ul: [], invUl: [], tUXl: [], tUyl: [], tUX: [], tUy: [] };
    for (var i = 0; i < Xl.length; i++) {
      var U = cholU(Sigl[i]); if (!U) throw new DRError("a covariance matrix is not positive definite");
      var iU = invUpper(U), tiU = mt(iU), tX = mmul(tiU, Xl[i]), ty = mvec(tiU, yl[i]);
      o.Ul.push(U); o.invUl.push(iU); o.tUXl.push(tX); o.tUyl.push(ty);
      Array.prototype.push.apply(o.tUX, tX); Array.prototype.push.apply(o.tUy, ty);
    }
    var qr = qrLS(o.tUX, o.tUy); o.coef = qr.coef; o.R = qr.R;
    return o;
  }
  function glsRSS(g) { var s = 0, fit = mvec(g.tUX, g.coef); for (var i = 0; i < fit.length; i++) { var r = g.tUy[i] - fit[i]; s += r * r; } return s; }
  function sumLogDiag(U) { var s = 0; for (var i = 0; i < U.length; i++) s += Math.log(U[i][i]); return s; }
  function sumCross(l) { var S = null; l.forEach(function (A) { var C = crossp(A); S = S ? madd(S, C) : C; }); return S; }

  // Sigma_i = S_i + Z_i Psi Z_i' (Z_i = null: identity, the two-stage case)
  function sigmas(ctx, Psi) { return ctx.S.map(function (S, i) { var Z = ctx.Z ? ctx.Z[i] : null; return madd(S, Z ? mmul(mmul(Z, Psi), mt(Z)) : Psi); }); }
  function loglik(ctx, Psi) {
    var g = glsfit(ctx.X, ctx.y, sigmas(ctx, Psi)), ll = -0.5 * glsRSS(g);
    g.Ul.forEach(function (U) { ll -= sumLogDiag(U); });
    if (ctx.reml) { var U2 = cholU(sumCross(g.tUXl)); if (!U2) throw new DRError("X'WX is not positive definite"); ll -= sumLogDiag(U2); }
    return ll + ctx.const;
  }
  // analytic gradient of the (RE)ML log-likelihood wrt the lower-Cholesky parameters of Psi
  // (mvmeta gradchol.reml / gradchol.ml; two-stage case Z = I)
  function llGrad(ctx, par) {
    var k = ctx.k, Lm = parToL(par, k), Psi = mmul(Lm, mt(Lm)), g = glsfit(ctx.X, ctx.y, sigmas(ctx, Psi));
    var invS = g.invUl.map(function (iU) { return mmul(iU, mt(iU)); });
    var res = ctx.X.map(function (X, i) { var f = mvec(X, g.coef); return ctx.y[i].map(function (v, j) { return v - f[j]; }); });
    var iXWX = ctx.reml ? cholInv(sumCross(g.tUXl), "X'WX") : null;
    return vechIdx(k).map(function (ab) {
      var a = ab[0], bcol = ab[1], D = mz(k, k);
      for (var j = 0; j < k; j++) { D[a][j] += Lm[j][bcol]; D[j][a] += Lm[j][bcol]; }
      var gr = 0;
      for (var i = 0; i < invS.length; i++) {
        var E = mmul(mmul(invS[i], D), invS[i]), r = res[i], F = 0, Er = mvec(E, r);
        for (var u = 0; u < r.length; u++) F += r[u] * Er[u];
        var G = trProd(invS[i], D), Hh = 0;
        if (iXWX) Hh = trProd(iXWX, mmul(mmul(mt(ctx.X[i]), E), ctx.X[i]));
        gr += 0.5 * (F - G + Hh);
      }
      return gr;
    });
  }
  // One step of (restricted) iterative generalised least squares for the two-stage starting value, from
  // Goldstein (1986) Biometrika 73:43 (ML) and (1989) Biometrika 76:622 (REML). With r_i the residuals at
  // the current Psi and W_i = (S_i + Psi)^-1, the matrix M_i = r_i r_i' - S_i has expectation Psi once
  // X_i V X_i' is added for the estimated coefficients (V their covariance; REML only). The new Psi is the
  // weighted least-squares fit to the M_i:  [sum W_i (x) W_i] vec(Psi) = vec(sum W_i M_i W_i).
  function rescaledStep(ctx, Psi) {
    var k = ctx.k, g = glsfit(ctx.X, ctx.y, sigmas(ctx, Psi)), V = ctx.reml ? vcovFromR(g.R) : null, lhs = null, rhs = null;
    g.invUl.forEach(function (iU, i) {
      var X = ctx.X[i], W = mmul(iU, mt(iU)), fit = mvec(X, g.coef);
      var r = ctx.y[i].map(function (v, j) { return v - fit[j]; });
      var M = ctx.S[i].map(function (row, a) { return row.map(function (v, b) { return r[a] * r[b] - v; }); });
      if (V) M = madd(M, mmul(mmul(X, V), mt(X)));
      var WMW = mmul(mmul(W, M), W), WW = kron(W, W);
      lhs = lhs ? madd(lhs, WW) : WW; rhs = rhs ? madd(rhs, WMW) : WMW;
    });
    // The start must be accurate to rounding: where the likelihood is flat, an error of 1e-11 here can move the
    // point at which R's stopping rule ends the search. So the system is scaled to a unit diagonal, solved, and
    // corrected twice with its own residual.
    var b0 = [].concat.apply([], rhs), d = lhs.map(function (row, i) { return 1 / Math.sqrt(row[i]); }), out = mz(k, k);
    var rescale = function (A) { return A.map(function (row, i) { return row.map(function (x, j) { return x * d[i] * d[j]; }); }); };
    var inv = rescale(cholInv(rescale(lhs), "IGLS system")), v = mvec(inv, b0);
    for (var n = 0; n < 2; n++) {
      var fitted = mvec(lhs, v), step = mvec(inv, b0.map(function (x, i) { return x - fitted[i]; }));
      v = v.map(function (x, i) { return x + step[i]; });
    }
    for (var a = 0; a < k; a++) for (var b = 0; b < k; b++) out[a][b] = (v[a * k + b] + v[b * k + a]) / 2;
    return nearestPD(out);
  }
  // dosresmeta iter.igls (one-stage initial values), ported verbatim including its basis matrices
  function iglsIterDR(ctx, Psi) {
    var q = ctx.k, npar = q * (q + 1) / 2, Sig = sigmas(ctx, Psi), g = glsfit(ctx.X, ctx.y, Sig);
    var lowPos = [], upPos = [], a, b;
    for (b = 0; b < q; b++) for (a = 0; a < q; a++) { if (a >= b) lowPos.push([a, b]); if (a <= b) upPos.push([a, b]); }
    var h = []; for (var x = 0; x < npar; x++) { var M = mz(q, q); M[lowPos[x][0]][lowPos[x][1]] = 1; M[upPos[x][0]][upPos[x][1]] = 1; h.push(M); }
    var rowsZ = [], rowsF = [];
    for (var i = 0; i < ctx.X.length; i++) {
      var X = ctx.X[i], Z = ctx.Z[i], ni = X.length, fit = mvec(X, g.coef), r = ctx.y[i].map(function (v, j) { return v - fit[j]; });
      var eU = cholU(kron(Sig[i], Sig[i])); if (!eU) throw new DRError("IGLS: covariance is not positive definite");
      var tiE = mt(invUpper(eU)), fvec = [], Zy = [];
      for (b = 0; b < ni; b++) for (a = 0; a < ni; a++) fvec.push(r[a] * r[b] - ctx.S[i][a][b]);
      var ZhZ = h.map(function (hm) { return mmul(mmul(Z, hm), mt(Z)); });
      for (b = 0; b < ni; b++) for (a = 0; a < ni; a++) Zy.push(ZhZ.map(function (m) { return m[a][b]; }));
      Array.prototype.push.apply(rowsZ, mmul(tiE, Zy)); Array.prototype.push.apply(rowsF, mvec(tiE, fvec));
    }
    var th = qrLS(rowsZ, rowsF).coef, e = symEigen(xpnd(th, q));
    return fromEigen(e, e.values.map(function (v) { return Math.max(v, 1e-8); }));
  }
  // multivariate method of moments (mvmeta.mm), two-stage, no missing outcomes
  function mmPsi(ctx) {
    var k = ctx.k, m = ctx.X.length, g = glsfit(ctx.X, ctx.y, ctx.S), N = m * k, P = ctx.X[0][0].length, i, j, a, b;
    var W = mz(N, N); g.invUl.forEach(function (iU, s) { var Wi = mmul(iU, mt(iU)); for (a = 0; a < k; a++) for (b = 0; b < k; b++) W[s * k + a][s * k + b] = Wi[a][b]; });
    var X = [], y = []; ctx.X.forEach(function (Xi, s) { Array.prototype.push.apply(X, Xi); Array.prototype.push.apply(y, ctx.y[s]); });
    var iXWX = cholInv(sumCross(g.tUXl), "X'WX"), H = mmul(mmul(mmul(X, iXWX), mt(X)), W), IH = mz(N, N);
    for (i = 0; i < N; i++) for (j = 0; j < N; j++) IH[i][j] = (i === j ? 1 : 0) - H[i][j];
    var ry = mvec(IH, y), WO = mmul(W, ry.map(function (u) { return ry.map(function (v) { return u * v; }); }));
    var fbtr = function (A) { var Bt = mz(k, k); for (var s = 0; s < m; s++) for (a = 0; a < k; a++) for (b = 0; b < k; b++) Bt[a][b] += A[s * k + a][s * k + b]; return Bt; };
    var Qm = fbtr(WO), A = mmul(mt(IH), W), Bm = mt(IH), btrB = fbtr(Bm), tBA = mz(k * k, k * k);
    for (var s1 = 0; s1 < m; s1++) for (var s2 = 0; s2 < m; s2++) {
      var blk = function (M) { var o = mz(k, k); for (a = 0; a < k; a++) for (b = 0; b < k; b++) o[a][b] = M[s1 * k + a][s2 * k + b]; return o; };
      var K = kron(blk(Bm), blk(A)); for (a = 0; a < k * k; a++) for (b = 0; b < k * k; b++) tBA[a][b] += K[b][a];
    }
    var rhs = []; for (b = 0; b < k; b++) for (a = 0; a < k; a++) rhs.push(Qm[a][b] - btrB[a][b]);
    var v = qrLS(tBA, rhs).coef, P1 = mz(k, k); for (b = 0; b < k; b++) for (a = 0; a < k; a++) P1[a][b] = v[b * k + a];
    var Psi = mz(k, k); for (a = 0; a < k; a++) for (b = 0; b < k; b++) Psi[a][b] = (P1[a][b] + P1[b][a]) / 2;
    return nearestPD(Psi);
  }

  // ---- within-study covariance of the non-reference log relative risks ----
  // levels: [{dose, cases, n, y, v}] with exactly one v == 0 row (the reference)
  //
  // exact = false (the default) is dosresmeta 2.2.0, ported verbatim. Two of its reconstructions do not
  // return the entered counts when given crude data (audit register I001, I002):
  //  - Greenland–Longnecker, "ci": it solves the odds-ratio equation log(A/(N-A)) - log(A0/(N0-A0)) = y.
  //    The log risk ratio is log(A/N) - log(A0/N0): with N fixed that is the rate-ratio equation, which
  //    has an explicit solution.
  //  - Hamling: the "ir" and "ci" equations are exchanged. Rates: v = 1/A + 1/A0. Risks:
  //    v = 1/A - 1/N + 1/A0 - 1/N0. Both: exp(y) = (A/N)/(A0/N0).
  // exact = true uses the equations of the design entered. Case-control data, and rate data under
  // Greenland–Longnecker, are the same either way.
  function grlCounts(L, type, exact) { // dosresmeta::grl (tol 1e-5), ported verbatim when !exact
    var ir = type === "ir", tot = 0, ref = -1, i, j;
    L.forEach(function (l, k) { tot += l.cases; if (l.v === 0) ref = k; });
    var Ax = L.map(function (l) { return l.cases; }), Axp = Ax.slice(), nr = [];
    for (i = 0; i < L.length; i++) if (i !== ref) nr.push(i);
    // With N fixed the ratio equation has one solution, and it is explicit: A = A0 exp(y) N/N0, the counts adding to the
    // total. Newton steps from the entered counts can leave the valid range (reference count below 0) on ordinary data.
    function ratioCounts() {
      var w = L.map(function (l, k) { return k === ref ? 1 : Math.exp(l.y) * l.n / L[ref].n; });
      var A0 = tot / w.reduce(function (s, x) { return s + x; }, 0);
      return L.map(function (l, k) { return { A: A0 * w[k], N: l.n }; });
    }
    if (exact && type === "ci") return ratioCounts();
    for (var it = 0; it < 1000; it++) {
      var A0 = tot; nr.forEach(function (k) { A0 -= Ax[k]; });
      var cx = L.map(function (l, k) { return ir ? 1 / Ax[k] : 1 / Ax[k] + 1 / (l.n - Ax[k]); });
      var e = nr.map(function (k) { var l = L[k]; return ir ? l.y + Math.log(A0) + Math.log(l.n) - Math.log(Ax[k]) - Math.log(L[ref].n)
        : l.y + Math.log(A0) + Math.log(l.n - Ax[k]) - Math.log(Ax[k]) - Math.log(L[ref].n - A0); });
      var H = nr.map(function (k, a) { return nr.map(function (k2, b) { return a === b ? cx[k] + cx[ref] : cx[ref]; }); });
      var dA = _solve(H, e); if (!dA && exact && ir) return ratioCounts();
      if (!dA) throw new DRError("Greenland–Longnecker reconstruction failed");
      Axp = Ax.slice(); Axp[ref] = A0; var delta = 0;
      nr.forEach(function (k, a) { Axp[k] = Ax[k] + dA[a]; delta += dA[a] * dA[a]; });
      if (delta < 1e-5) break;
      Ax = Axp;
    }
    // Rate data are the ported fit either way; only where its steps ended outside the valid range is the solution taken directly.
    if (exact && ir && !Axp.every(function (a) { return a > 0 && isFinite(a); })) return ratioCounts();
    return L.map(function (l, k) { return { A: Axp[k], N: l.n }; });
  }
  function hamlingCounts(L, type, exact) { // dosresmeta::hamling, with an exact one-contrast IR solution
    var cc = type === "cc", ref = -1, sNA = 0, sA = 0, sN = 0;
    // which non-cc rows solve the risk (cumulative incidence) equations: dosresmeta 2.2.0 gives them to "ir"
    var riskEq = exact ? type === "ci" : type === "ir";
    L.forEach(function (l, k) { if (l.v === 0) ref = k; sNA += l.n - l.cases; sA += l.cases; sN += l.n; });
    var p0 = cc ? (L[ref].n - L[ref].cases) / sNA : L[ref].n / sN, z0 = cc ? sNA / sA : sN / sA;
    if (type === "ir" && L.length === 2) {
      // With one contrast, preserve the reference person-time fraction p0 and
      // total person-time/cases z0, and solve RR and v = 1/A0 + 1/A1 directly.
      // The general R port below can instead converge to negative IR counts.
      var other = 1 - ref, ratio = Math.exp(L[other].y) * L[other].n / L[ref].n;
      var a0 = (1 + 1 / ratio) / L[other].v, a1 = (1 + ratio) / L[other].v;
      var totalN = z0 * (a0 + a1);
      return L.map(function (l, k) { return { A: k === ref ? a0 : a1, N: l.n / sN * totalN }; });
    }
    function ps(par) {
      var A0 = par[0], N0 = par[1];
      return L.map(function (l, k) {
        if (k === ref) return { A: A0, N: N0 };
        var ey = Math.exp(l.y), A, N;
        if (type === "cc") { var dd = l.v - 1 / A0 - 1 / (N0 - A0); A = (1 + ey * A0 / (N0 - A0)) / dd; N = A + (1 + (N0 - A0) / (A0 * ey)) / dd; }
        else if (riskEq) { var di = l.v - 1 / A0 + 1 / N0; A = (1 - ey * A0 / N0) / di; N = (N0 / (A0 * ey) - 1) / di; }
        else { var dc = l.v - 1 / A0; A = 1 / dc; N = (N0 / (A0 * ey)) / dc; }
        return { A: A, N: N };
      });
    }
    function fh(par) {
      var P = ps(par), p1, z1, sNA1 = 0, sA1 = 0, sN1 = 0;
      P.forEach(function (o) { sNA1 += o.N - o.A; sA1 += o.A; sN1 += o.N; });
      if (cc) { p1 = (P[ref].N - P[ref].A) / sNA1; z1 = sNA1 / sA1; } else { p1 = P[ref].N / sN1; z1 = sN1 / sA1; }
      return Math.pow((p1 - p0) / p0, 2) + Math.pow((z1 - z0) / z0, 2);
    }
    var par = nmmin(fh, [L[ref].cases, L[ref].n], 500, SQRT_EPS).x;
    // The corrected equations have nothing to reproduce, so the search is restarted until it stops moving.
    if (exact && !cc) for (var rs = 0; rs < 6; rs++) { var nx = nmmin(fh, par, 500, 1e-15); par = nx.x; if (!(nx.f > 0)) break; }
    return ps(par);
  }
  function covarLogRR(L, type, covariance, exact) {
    var nr = L.filter(function (l) { return l.v !== 0; }), m = nr.length, S = mz(m, m), a, b;
    if (covariance === "indep") { nr.forEach(function (l, i) { S[i][i] = l.v; }); return S; }
    var ps = covariance === "h" ? hamlingCounts(L, type, exact) : grlCounts(L, type, exact), ref = 0;
    // Even a one-contrast matrix must have valid reconstructed counts: its
    // diagonal alone is copied from the supplied variance and cannot prove this.
    ps.forEach(function (p, k) {
      if (!isFinite(p.A) || !isFinite(p.N) || !(p.A > 0) || !(p.N > 0) ||
          (type === "cc" && !(p.A < p.N)) || (type === "ci" && p.A > p.N)) {
        throw new DRError("covariance reconstruction failed at row " + (k + 1) + " (invalid reconstructed cases or n)");
      }
    });
    L.forEach(function (l, k) { if (l.v === 0) ref = k; });
    var A0 = ps[ref].A, N0 = ps[ref].N, s0 = type === "ir" ? 1 / A0 : (type === "ci" ? 1 / A0 - 1 / N0 : 1 / A0 + 1 / (N0 - A0));
    if (!isFinite(s0) || s0 < 0) throw new DRError("covariance reconstruction failed at row " + (ref + 1) + " (invalid reference variance)");
    var si = []; L.forEach(function (l, k) {
      if (k === ref) return;
      var A = ps[k].A, N = ps[k].N, v = s0 + (type === "ir" ? 1 / A : (type === "ci" ? 1 / A - 1 / N : 1 / A + 1 / (N - A)));
      if (!isFinite(v) || !(v > 0)) throw new DRError("covariance reconstruction failed at row " + (k + 1) + " (invalid contrast variance)");
      si.push(v);
    });
    for (a = 0; a < m; a++) for (b = 0; b < m; b++) S[a][b] = a === b ? nr[a].v : Math.sqrt(nr[a].v * nr[b].v) * s0 / Math.sqrt(si[a] * si[b]);
    for (a = 0; a < m; a++) if (!isFinite(S[a][a]) || S[a].some(function (v) { return !isFinite(v); })) throw new DRError("covariance reconstruction failed (non-finite values)");
    return S;
  }

  // ---- fractional polynomials (dosresmeta::fracpol) ----
  // Default shift and scale exactly as fracpol(scaling = TRUE) derives them from all doses.
  function _rRound(x) { var f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); }
  function fpScaling(doses, shift, scale) {
    var x = doses.map(Number), i, mn = Math.min.apply(null, x);
    if (shift == null) {
      shift = 0;
      if (mn <= 0) {
        var srt = x.slice().sort(function (a, b) { return a - b; }), gap = Infinity;
        for (i = 1; i < srt.length; i++) { var z = srt[i] - srt[i - 1]; if (z > 0 && z < gap) gap = z; }
        if (!isFinite(gap)) throw new DRError("fractional polynomials need at least two different doses");
        shift = Math.ceil((gap - mn) * 10) / 10;
      }
    }
    if (scale == null) {
      var sum = 0; for (i = 0; i < x.length; i++) sum += x[i] + shift;
      var range = sum / x.length, l10 = Math.log10(range);
      if (!(range > 0)) throw new DRError("fractional polynomials need positive doses after the shift");
      scale = Math.pow(10, (l10 > 0 ? 1 : l10 < 0 ? -1 : 0) * _rRound(Math.abs(l10)));
    }
    if (!isFinite(shift) || !isFinite(scale) || !(scale > 0)) throw new DRError("the shift must be a number and the scale a positive number");
    if (!(mn + shift > 0)) throw new DRError("every dose plus the shift must be greater than 0 for a fractional polynomial (lowest dose " + mn + ", shift " + shift + ")");
    return { shift: shift, scale: scale };
  }
  function fpTerm(z, p) { return p === 0 ? Math.log(z) : Math.pow(z, p); }
  function fpBasisFn(powers, sc) {
    var p1 = powers[0], p2 = powers.length > 1 ? powers[1] : null;
    return function (x) {
      var z = (x + sc.shift) / sc.scale;
      if (p2 === null) return [fpTerm(z, p1)];
      return [fpTerm(z, p1), p1 === p2 ? fpTerm(z, p2) * Math.log(z) : fpTerm(z, p2)];
    };
  }
  function fpNames(powers) {
    var nm = function (p) { return p === 0 ? "log(x)" : "x^" + p; };
    if (powers.length === 1) return [nm(powers[0])];
    return [nm(powers[0]), powers[0] === powers[1] ? (powers[1] === 0 ? "log(x)^2" : "log(x)·x^" + powers[1]) : nm(powers[1])];
  }
  // Gradient of the profiled (RE)ML log-likelihood in the lower-Cholesky parameters of Psi for
  // Sigma_i = S_i + Z_i Psi Z_i' (Z_i = null: identity). Used to carry a fit on to the exact optimum.
  function llGradZ(ctx, par) {
    var k = ctx.k, Lm = parToL(par, k), Psi = mmul(Lm, mt(Lm)), g = glsfit(ctx.X, ctx.y, sigmas(ctx, Psi));
    var invS = g.invUl.map(function (iU) { return mmul(iU, mt(iU)); });
    var res = ctx.X.map(function (X, i) { var f = mvec(X, g.coef); return ctx.y[i].map(function (v, j) { return v - f[j]; }); });
    var iXWX = ctx.reml ? cholInv(sumCross(g.tUXl), "X'WX") : null;
    // A_i = Z_i' Sigma_i^-1 r_i ; B_i = Z_i' Sigma_i^-1 Z_i ; C_i = Z_i' Sigma_i^-1 X_i (X'WX)^-1 X_i' Sigma_i^-1 Z_i
    var M = mz(k, k);
    for (var i = 0; i < invS.length; i++) {
      var Z = ctx.Z ? ctx.Z[i] : meye(k), ZtW = mmul(mt(Z), invS[i]), a = mvec(ZtW, res[i]), B = mmul(ZtW, Z), C = null;
      if (iXWX) { var ZWX = mmul(ZtW, ctx.X[i]); C = mmul(mmul(ZWX, iXWX), mt(ZWX)); }
      for (var u = 0; u < k; u++) for (var v = 0; v < k; v++) M[u][v] += 0.5 * (a[u] * a[v] - B[u][v] + (C ? C[u][v] : 0));
    }
    // dll/dPsi = M (symmetric); Psi = L L' -> dll/dL = 2 M L
    var ML = mmul(M, Lm);
    return vechIdx(k).map(function (ab) { return 2 * ML[ab[0]][ab[1]]; });
  }
  // Continue from Psi to the exact maximum: BFGS with the exact gradient, restarted until the
  // log-likelihood no longer moves. Returns {Psi, logLik, grad (largest |gradient|), iter}.
  // The search runs on orthonormal dose terms (X R^-1 with R'R = X'X / n over all non-reference rows):
  // the optimum is the same, and the Cholesky parameters stay on one scale when the terms are of very
  // different size (powers -2 and 3) or nearly collinear (a repeated power).
  var EXTRA_C = [1e-4, 0.01, 1, 100, 1e4], EXTRA_I = [10, 100];
  // multi = false: the quick polish (six starts), the default of opts.polish. It reports a maximum, which can be a
  // local one. multi = "multistart" (opts.polish = "multistart"): 23 further starts, see below; several times slower.
  // multi = "check" (opts.polish = "check"): the six starts plus the five that most often led to a higher maximum
  // in a scan of 1,368 one-stage fits (20 of the 21 higher maxima that "multistart" found): correlation +-0.9 at
  // scale 100 on the orthonormal terms, at scale 1e4 on the raw dose terms, and the caller's Psi. About the cost of
  // one more quick fit. It is a test for "is there a higher maximum", not a replacement for "multistart".
  function polishPsi(ctx0, Psi0, Rm, multi, extraPsi) {
    var k = ctx0.k, Ri = invUpper(Rm), Rt = mt(Rm), Rit = mt(Ri);
    var fwd = function (M) { return mmul(mmul(Rm, M), Rt); }, back = function (M) { return mmul(mmul(Ri, M), Rit); };
    var ctx = { k: k, reml: ctx0.reml, const: ctx0.const };
    if (ctx0.Z) { ctx.X = ctx0.X.map(function (X) { return mmul(X, Ri); }); ctx.Z = ctx0.Z.map(function (Z) { return mmul(Z, Ri); }); ctx.y = ctx0.y; ctx.S = ctx0.S; }
    else { ctx.X = ctx0.X; ctx.Z = null; ctx.y = ctx0.y.map(function (y) { return mvec(Rm, y); }); ctx.S = ctx0.S.map(fwd); }
    var Psi = fwd(Psi0);
    var fn = function (p) { var v; try { v = -loglik(ctx, parToPsi(p, k)); } catch (e) { if (!(e instanceof DRError)) throw e; v = Infinity; } return v; },
      gr = function (p) { return llGradZ(ctx, p).map(function (v) { return -v; }); },
      amax = function (v) { return Math.max.apply(null, v.map(Math.abs)); }, iter = 0;
    // first pass from every start: one BFGS run to a moderate tolerance, enough to tell the maxima apart
    function scout(par) { var f = fn(par); if (!isFinite(f)) return null; var o = vmmin(fn, gr, par, 300, 1e-10); iter += o.iter; return { par: o.x, f: o.f }; }
    function climb(par) {
      var f = fn(par), opt;
      if (!isFinite(f)) return null;
      for (var round = 0; round < 40; round++) {
        opt = vmmin(fn, gr, par, 500, 1e-15); iter += opt.iter;
        var better = f - opt.f; par = opt.x; f = opt.f;
        if (amax(gr(par)) < 1e-9 || (round > 0 && !(better > 1e-13 * (Math.abs(f) + 1)))) break;
      }
      // Newton steps on the gradient equations (Jacobian of the exact gradient by central differences,
      // Levenberg damping); a step is kept only when it lowers the largest |gradient| without lowering the likelihood.
      var n = par.length, g0 = gr(par), gmax = amax(g0);
      for (var nt = 0; nt < 30 && gmax > 1e-12; nt++) {
        var J = mz(n, n), j, i2;
        for (j = 0; j < n; j++) {
          var h = 1e-5 * (Math.abs(par[j]) + 1e-3), pp = par.slice(), pm = par.slice(); pp[j] += h; pm[j] -= h;
          var gp = gr(pp), gmn = gr(pm); for (i2 = 0; i2 < n; i2++) J[i2][j] = (gp[i2] - gmn[i2]) / (2 * h);
        }
        for (i2 = 0; i2 < n; i2++) for (j = 0; j < i2; j++) { J[i2][j] = J[j][i2] = 0.5 * (J[i2][j] + J[j][i2]); }
        var jscale = 0; for (i2 = 0; i2 < n; i2++) jscale = Math.max(jscale, Math.abs(J[i2][i2]));
        var moved = false;
        for (var lam = 0, tries = 0; tries < 12; tries++, lam = lam ? lam * 10 : 1e-10 * (jscale || 1)) {
          var A = J.map(function (r, a) { return r.map(function (v, b) { return v + (a === b ? lam : 0); }); }), Ai = _matInv(A);
          if (!Ai) continue;
          var step = mvec(Ai, g0), cand = par.map(function (v, a) { return v - step[a]; });
          if (!cand.every(Number.isFinite)) continue;
          var fc = fn(cand); if (!isFinite(fc) || fc > f + 1e-12 * (Math.abs(f) + 1)) continue;
          var gc = gr(cand), gcm = amax(gc);
          if (gcm < gmax) { par = cand; f = Math.min(f, fc); g0 = gc; gmax = gcm; moved = true; iter++; break; }
        }
        if (!moved) break;
      }
      return { par: par, f: fn(par), grad: gmax };
    }
    // The likelihood can have more than one local maximum (seen with dosresmeta's alcohol_cvd data, powers
    // 1 and 2 or 1 and 3), so the climb starts from the optimiser's Psi, from its diagonal and from c I for
    // c = 1e-4, 0.01, 0.1 and 1 (in the orthonormal basis); the highest maximum found is kept.
    var P = nearestPD(Psi), starts = [], dg = mz(k, k), ii;
    for (ii = 0; ii < k; ii++) dg[ii][ii] = Math.max(P[ii][ii], 1e-6);
    try { starts.push(psiToPar(P)); } catch (e) { if (!(e instanceof DRError)) throw e; }
    starts.push(psiToPar(dg));
    [1e-4, 0.01, 0.1, 1].forEach(function (c) { starts.push(psiToPar(meye(k).map(function (r) { return r.map(function (v) { return v * c; }); }))); });
    // The six starts above all have uncorrelated (or the optimiser's own) random effects. With two or more dose
    // terms the highest maximum is often at a Psi with correlation near +1 or -1, which they do not reach (seen
    // with alcohol_esoph powers 2 and 3: a maximum 15.6 log-likelihood units higher). So the climb also starts
    // from strongly correlated Psi, c (0.1 I + 0.9 s s') with s = (1, +-1, 1, ...), and from larger c I.
    var full = multi === "multistart";
    if (multi && k > 1) {
      [1, -1].forEach(function (sg) {
        var sv = []; for (ii = 0; ii < k; ii++) sv.push(ii % 2 ? sg : 1);
        EXTRA_C.forEach(function (c, ci) { if (!full && ci !== 3) return; starts.push(psiToPar(meye(k).map(function (r, a) { return r.map(function (v, b) { return c * (0.1 * v + 0.9 * sv[a] * sv[b]); }); }))); });
      });
      if (full) EXTRA_I.forEach(function (c) { starts.push(psiToPar(meye(k).map(function (r) { return r.map(function (v) { return v * c; }); }))); });
      // the same strongly correlated shapes on the scale of the dose terms themselves (not orthonormalised):
      // with a repeated power the two bases differ by a near-singular rotation and each misses maxima of the other
      var RtR = mmul(Rt, Rm), dsc = []; for (ii = 0; ii < k; ii++) dsc.push(1 / Math.sqrt(RtR[ii][ii]));
      [1, -1].forEach(function (sg) {
        var sv = []; for (ii = 0; ii < k; ii++) sv.push((ii % 2 ? sg : 1) * dsc[ii]);
        EXTRA_C.forEach(function (c, ci) {
          if (!full && ci !== 4) return;
          var Mo = meye(k).map(function (r, a) { return r.map(function (v, b) { return c * (0.1 * v * dsc[a] * dsc[a] + 0.9 * sv[a] * sv[b]); }); });
          try { starts.push(psiToPar(nearestPD(fwd(Mo)))); } catch (e) { if (!(e instanceof DRError)) throw e; }
        });
      });
    }
    // starts handed in by the caller (the one-stage fit hands in the two-stage Psi, which is often close)
    if (multi) (extraPsi || []).forEach(function (E) { try { starts.push(psiToPar(nearestPD(fwd(E)))); } catch (e) { if (!(e instanceof DRError)) throw e; } });
    var scouts = [];
    starts.forEach(function (st) { var c; try { c = scout(st); } catch (e) { if (!(e instanceof DRError)) throw e; c = null; } if (c && isFinite(c.f)) scouts.push(c); });
    if (!scouts.length) throw new DRError("the log-likelihood could not be maximised");
    scouts.sort(function (a, b) { return a.f - b.f; });
    // the highest maximum is refined to the end; distinct runners-up within 1e-5 (at most five) are refined too, in case one ends higher
    var bestC = null;
    var climbed = [];
    scouts.forEach(function (sc, i) {
      if (!multi) { // quick polish: the best scout, and the runner-up when it is within 1e-5 and a different point
        if (i > 0 && (sc.f - scouts[0].f > 1e-5 * (Math.abs(scouts[0].f) + 1) || i > 1)) return;
        if (i > 0 && sc.par.every(function (v, j) { return Math.abs(v - scouts[0].par[j]) < 1e-4 * (Math.abs(v) + 1e-3); })) return;
      }
      else if (i > 0 && (sc.f - scouts[0].f > 1e-5 * (Math.abs(scouts[0].f) + 1) || climbed.length > 5)) return;
      else if (climbed.some(function (cp) { return sc.par.every(function (v, j) { return Math.abs(v - cp[j]) < 1e-4 * (Math.abs(v) + 1e-3); }); })) return;
      climbed.push(sc.par);
      var c; try { c = climb(sc.par); } catch (e) { if (!(e instanceof DRError)) throw e; c = null; }
      if (c && isFinite(c.f) && (!bestC || c.f < bestC.f - 1e-12)) bestC = c;
    });
    if (!bestC) throw new DRError("the log-likelihood could not be maximised");
    var par = bestC.par, gmax = bestC.grad;
    var out = back(parToPsi(par, k)); out = out.map(function (r, i2) { return r.map(function (v, j2) { return 0.5 * (v + out[j2][i2]); }); });
    return { Psi: out, logLik: loglik(ctx0, out), grad: gmax, iter: iter, starts: scouts.length };
  }

  function colScale(S, q) { // upper-triangular R with R'R = X'X / n (identity when X'X is not positive definite)
    var A = mz(q, q), n = 0;
    S.forEach(function (s) { s.Xb.forEach(function (r) { n++; for (var a = 0; a < q; a++) for (var b = 0; b < q; b++) A[a][b] += r[a] * r[b]; }); });
    var U = cholU(A.map(function (r) { return r.map(function (v) { return v / n; }); }));
    return U && U.every(function (r, i) { return isFinite(r[i]) && r[i] > 0; }) ? U : meye(q);
  }

  function basisFn(model, knots) {
    if (model === "linear") return function (x) { return [x]; };
    if (model === "quadratic") return function (x) { return [x, x * x]; };
    return function (x) { return rcsBasis(x, knots); };
  }
  function basisNames(model, knots) {
    if (model === "linear") return ["dose"];
    if (model === "quadratic") return ["dose", "dose²"];
    return knots.slice(1).map(function (_, j) { return j === 0 ? "dose" : "dose" + "'".repeat(j); });
  }

  function predictionError(dose) {
    return new DRError("Prediction overflow or non-finite result at dose " + dose + ". Use less extreme doses, reference dose or covariate values.");
  }
  // Shared with the app's PM/DL predictor: never publish unrepresentable uncertainty.
  function predictionResult(dose, pred, se) {
    var lo = pred - Z975 * se, hi = pred + Z975 * se;
    var rr = Math.exp(pred), rrLo = Math.exp(lo), rrHi = Math.exp(hi);
    if (![dose, pred, se, lo, hi, rr, rrLo, rrHi].every(Number.isFinite)) throw predictionError(dose);
    return { dose: dose, logRR: pred, se: se, ciLo: lo, ciHi: hi, rr: rr, rrLo: rrLo, rrHi: rrHi };
  }

  function predictionSE(V, x) {
    var variance = _quad(V, x);
    // Preserve ordinary-range arithmetic; rescale only when the quadratic form overflows.
    if (Number.isFinite(variance)) return Math.sqrt(Math.max(0, variance));
    var scale = Math.max.apply(null, x.map(Math.abs));
    if (!(scale > 0)) return NaN;
    variance = _quad(V, x.map(function (v) { return v / scale; }));
    return Number.isFinite(variance) ? Math.sqrt(Math.max(0, variance)) * scale : NaN;
  }

  // studies: [{id, rows: [{dose, cases, n, logrr, se, type}], mod?: number}]; the reference
  // row of each study has se null/NaN/0. opts: {model, knots (count or array), covariance,
  // proc, method, mod (bool), maxiter (one-stage; default 100 as in dosresmeta), exactCovariance (bool;
  // default false = dosresmeta 2.2.0's reconstruction, see grlCounts)}.
  function fitDR(studies, opts) {
    opts = opts || {};
    var model = opts.model || "linear", covariance = opts.covariance || "gl", proc = opts.proc || "2stage", method = opts.method || "reml";
    var useMod = !!opts.mod && proc === "2stage", maxiter = opts.maxiter || 100, exact = !!opts.exactCovariance;
    var out = { ok: false, model: model, covariance: covariance, proc: proc, method: method, mod: useMod, excluded: [], warnings: [] };
    // Which reconstruction of the within-study covariance was asked for, and (set below) the studies for
    // which the two reconstructions use different equations and have a covariance to reconstruct.
    out.covarianceReconstruction = covariance === "indep" ? "none" : exact ? "corrected" : "dosresmeta-2.2.0";
    out.covarianceAffected = [];
    try {
      if (["linear", "quadratic", "rcs", "fp"].indexOf(model) < 0) throw new DRError("unknown model " + model);
      if (["gl", "h", "indep"].indexOf(covariance) < 0) throw new DRError("unknown covariance " + covariance);
      if (proc === "2stage" ? ["reml", "ml", "mm", "fixed"].indexOf(method) < 0 : ["reml", "ml", "fixed"].indexOf(method) < 0) throw new DRError("method " + method + " is not available for the " + proc + " approach");
      // A covariate asked for with the one-stage approach was dropped without a word; refuse instead.
      if (opts.mod && proc !== "2stage") throw new DRError("meta-regression is available for the two-stage approach only; choose the two-stage approach or leave the covariate out");
      var S = [];
      studies.forEach(function (st) {
        var rows = st.rows, type = (rows[0] && rows[0].type) || opts.type || "cc";
        var L = rows.map(function (r) { var se = (r.se == null || r.se === "") ? NaN : +r.se; var v = isNaN(se) ? 0 : se * se;
          // A missing count is missing, not 0 (+null and +"" are 0; Codex #764): it fails the covariance check below.
          var cnt = function (x) { return x == null || x === "" ? NaN : +x; };
          return { dose: +r.dose, cases: cnt(r.cases), n: cnt(r.n), y: (r.logrr == null || r.logrr === "" || isNaN(+r.logrr)) ? 0 : +r.logrr, v: v }; });
        var nref = L.filter(function (l) { return l.v === 0; }).length;
        if (nref !== 1) { out.excluded.push({ id: st.id, reason: nref ? "more than one reference row" : "no reference row (SE blank)" }); return; }
        if (L.length < 2) { out.excluded.push({ id: st.id, reason: "no non-reference dose" }); return; }
        if (covariance !== "indep") {
          for (var row = 0; row < L.length; row++) {
            var l = L[row], reason = null;
            if (!isFinite(l.cases) || !isFinite(l.n) || l.cases < 0 || !(l.n > 0)) reason = "cases must be finite and non-negative; n must be finite and greater than 0 for covariance reconstruction";
            else if ((type === "cc" || type === "ci") && l.cases > l.n) reason = "cases must not exceed n for " + type + " covariance reconstruction";
            if (reason) { out.excluded.push({ id: st.id, reason: "row " + (row + 1) + ": " + reason }); return; }
          }
        }
        // dosresmeta does not add a continuity correction to supplied counts.
        // Hamling can reconstruct a zero non-reference category; GL cannot.
        if (covariance !== "indep" && L.some(function (l) { return l.cases === 0; })) {
          if (covariance === "gl" || L.some(function (l) { return l.v === 0 && l.cases === 0; })) {
            throw new DRError("study " + st.id + ": zero cases prevent " + (covariance === "gl" ? "Greenland-Longnecker" : "Hamling reference-cell") +
              " covariance reconstruction in dosresmeta; no continuity correction is applied. The analysis was not fitted and the study was not dropped.");
          }
          out.warnings.push("Study " + st.id + ": zero-case category retained using Hamling reconstruction, as in dosresmeta; no continuity correction applied.");
        }
        S.push({ id: st.id, type: type, L: L, mod: st.mod });
      });
      if (S.length < 1) throw new DRError("at least 1 usable study is needed (0 usable)");
      // dosresmeta fits a single study by switching to proc = "1stage", method = "fixed",
      // whatever was requested (dosresmeta 2.2.0: `if (length(unique(id)) == 1L)`).
      if (S.length === 1) {
        if (useMod) throw new DRError("meta-regression needs at least 2 studies (1 usable)");
        if (proc !== "1stage" || method !== "fixed") {
          out.warnings.push("A single study was fitted as a one-stage fixed-effect analysis, as dosresmeta does; between-study heterogeneity cannot be estimated from one study.");
        }
        proc = out.proc = "1stage"; method = out.method = "fixed";
      }
      var allDoses = []; S.forEach(function (s) { s.L.forEach(function (l) { allDoses.push(l.dose); }); });
      var knots = null;
      if (model === "rcs") {
        knots = Array.isArray(opts.knots) ? opts.knots.map(Number).sort(function (a, b) { return a - b; }) : rcsKnots(allDoses, opts.knots || 3);
        if (knots.length < 3 || knots.length > 7) throw new DRError("a restricted cubic spline needs 3 to 7 knots");
        for (var kk = 1; kk < knots.length; kk++) if (!(knots[kk] > knots[kk - 1])) throw new DRError("knots must be distinct");
      }
      var bf, q;
      if (model === "fp") {
        var pw = (opts.powers || []).map(Number);
        if (pw.length < 1 || pw.length > 2 || !pw.every(Number.isFinite)) throw new DRError("a fractional polynomial needs one or two powers");
        if (useMod) throw new DRError("meta-regression is not available for fractional polynomials");
        var sc = fpScaling(allDoses, opts.shift == null || opts.shift === "" ? null : +opts.shift, opts.scale == null || opts.scale === "" ? null : +opts.scale);
        bf = fpBasisFn(pw, sc); q = pw.length;
        out.powers = pw; out.shift = sc.shift; out.scale = sc.scale; out.knots = null; out.q = q; out.names = fpNames(pw);
      } else {
        bf = basisFn(model, knots); q = bf(0).length;
        out.knots = knots; out.q = q; out.names = basisNames(model, knots);
      }
      // per-study centred design, response and within-study covariance
      S.forEach(function (s) {
        var ref = s.L.filter(function (l) { return l.v === 0; })[0], b0 = bf(ref.dose);
        s.refDose = ref.dose;
        s.nr = s.L.filter(function (l) { return l.v !== 0; });
        s.Xb = s.nr.map(function (l) { return bf(l.dose).map(function (v, j) { return v - b0[j]; }); });
        s.y = s.nr.map(function (l) { return l.y; });
        if (s.nr.length > 1 && ((s.type === "ci" && covariance !== "indep") || (s.type === "ir" && covariance === "h"))) out.covarianceAffected.push(s.id);
        try { s.S = covarLogRR(s.L, s.type, covariance, exact); }
        catch (e) {
          if (!(e instanceof DRError)) throw e;
          throw new DRError("study " + s.id + ": " + e.message);
        }
      });
      if (useMod && S.some(function (s) { return !isFinite(s.mod); })) throw new DRError("every study needs a numeric covariate value for meta-regression");
      // One covariate value for all studies makes the meta-regression design singular (a raw Cholesky or least-squares error before).
      if (useMod && S.every(function (s) { return +s.mod === +S[0].mod; })) throw new DRError("meta-regression needs a covariate that differs between studies (every study has covariate " + (+S[0].mod) + ")");
      out.k = S.length; out.nobs = S.reduce(function (a, s) { return a + s.nr.length; }, 0);
      out.studies = S.map(function (s) { return { id: s.id, type: s.type, refDose: s.refDose, nNonRef: s.nr.length, mod: s.mod }; });
      var res;
      // opts.polish: true = quick polish (six starts; the result is a maximum but can be a local one);
      // "multistart" = the quick starts plus strongly correlated and larger starts (slower, finds higher maxima on some data).
      // "check" = the quick starts plus five chosen ones (cheap test for a higher maximum; see polishPsi).
      var pmode = opts.polish === "multistart" || opts.polish === "check" ? opts.polish : (opts.polish ? "quick" : false);
      if (proc === "2stage") res = twoStage(S, q, method, useMod, pmode);
      else res = oneStage(S, q, method, maxiter, pmode);
      if (pmode && res.Psi) out.polish = pmode;
      for (var key in res) out[key] = res[key];
      // Two studies and a covariate: as many coefficients as study estimates, so nothing is left to estimate Psi from.
      // The numbers are left as dosresmeta gives them (REML stays at its starting value 0.001 I); the fit says so.
      if (useMod && out.Psi && S.length * q - out.coef.length <= 0) out.warnings.push("This meta-regression has as many coefficients as study estimates (" + S.length + " studies, " + out.coef.length + " coefficients), so the between-study variance cannot be estimated: the value shown is not an estimate (with REML it is the optimiser's starting value 0.001, as in dosresmeta), and the standard errors and tests depend on it. Use the fixed-effect method or add studies.");
      if (out.converged === false) out.warnings.push(proc === "1stage"
        ? "The optimiser stopped at its iteration limit (" + maxiter + " likelihood evaluations, dosresmeta's default) before converging; dosresmeta reports the same warning."
        : "The optimiser stopped at its iteration limit before converging.");
      // Wald tests (dosresmeta::waldtest)
      var pAll = out.coef.length;
      out.wald = waldtest(out.vcov, out.coef, seqTerms(0, pAll));
      if (q > 1 && !useMod) out.waldNonlin = waldtest(out.vcov, out.coef, seqTerms(1, q));
      out.gof = gof(S, q, useMod);
      var coef = out.coef, V = out.vcov;
      out.predict = function (doses, xref, modValue) {
        xref = (xref == null) ? 0 : +xref;
        var bx = bf(xref);
        return doses.map(function (d) {
          var c = bf(+d).map(function (v, j) { return v - bx[j]; }), x = c;
          if (useMod) { var z = (modValue == null) ? 0 : +modValue; x = c.concat(c.map(function (v) { return v * z; })); }
          if (!x.every(Number.isFinite)) throw predictionError(+d);
          var pred = 0; for (var j = 0; j < x.length; j++) pred += x[j] * coef[j];
          return predictionResult(+d, pred, predictionSE(V, x));
        });
      };
      out.doseRange = [Math.min.apply(null, allDoses), Math.max.apply(null, allDoses)];
      out.ok = true;
    } catch (e) {
      if (!(e instanceof DRError)) throw e;
      out.error = e.message;
    }
    return out;
  }
  function seqTerms(a, b) { var r = []; for (var i = a; i < b; i++) r.push(i); return r; }
  function waldtest(V, b, terms) {
    var w = terms.length, f = terms.map(function (t) { return b[t]; }), Vs = terms.map(function (t) { return terms.map(function (u) { return V[t][u]; }); });
    var M = _matInv(Vs); if (!M) return null;
    var chi2 = _quad(M, f); return { chi2: chi2, df: w, p: pchisqUpper(chi2, w) };
  }

  // Scalar intercept-only REML has an exact solution for two studies or equal
  // sampling variances. Work in dimensionless coefficient units: an absolute
  // Psi start/stopping tolerance can otherwise dominate tiny or huge variances.
  function scalarRemlClosedForm(ctx) {
    var n = ctx.y.length;
    if (ctx.k !== 1 || ctx.X[0][0].length !== 1 || n < 2) return null;
    var v0 = ctx.S[0][0][0], equal = ctx.S.every(function (s) { return s[0][0] === v0; });
    if (n !== 2 && !equal) return null;
    var center = ctx.y[0][0], scale = 0;
    ctx.y.forEach(function (y, i) { scale = Math.max(scale, Math.abs(y[0] - center), Math.sqrt(ctx.S[i][0][0])); });
    var y = ctx.y.map(function (r) { return (r[0] - center) / scale; });
    var v = ctx.S.map(function (s) { return (s[0][0] / scale) / scale; }), tau;
    if (n === 2) tau = ((y[0] - y[1]) * (y[0] - y[1]) - v[0] - v[1]) / 2;
    else {
      var mean = y.reduce(function (a, b) { return a + b; }, 0) / n;
      tau = y.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (n - 1) - v[0];
    }
    return Math.max(0, tau) * scale * scale;
  }

  function twoStage(S, q, method, useMod, polish) {
    var short = S.filter(function (s) { return s.nr.length < q; });
    if (short.length) throw new DRError("A two-stage fit needs at least " + q + " non-reference dose levels in every study; too few in: " +
      short.map(function (s) { return s.id + " (" + s.nr.length + ")"; }).join(", ") + ". Use the one-stage approach, a simpler curve, or remove these studies.");
    var per = S.map(function (s) {
      var g;
      try { g = glsfit([s.Xb], [s.y], [s.S]); }
      catch (e) {
        // One study's own curve cannot be fitted: say which study and why (dosresmeta: "singular matrix 'a' in solve").
        if (!(e instanceof DRError)) throw e;
        if (/singular matrix/.test(e.message)) throw new DRError("study " + s.id + ": its doses cannot separate the " + q + " dose term" + (q > 1 ? "s" : "") +
          " of this curve (doses equal to its reference dose " + s.refDose + ", or too few different doses). A two-stage fit needs every study's own curve." +
          " Use the one-stage approach, a simpler curve, or remove this study.");
        throw new DRError("study " + s.id + ": " + e.message);
      }
      return { id: s.id, beta: g.coef, cov: vcovFromR(g.R) };
    });
    var pm = useMod ? 2 : 1, I = meye(q);
    var ctx = { k: q, S: per.map(function (p) { return p.cov; }), y: per.map(function (p) { return p.beta; }), Z: null,
      X: S.map(function (s) { return kron([useMod ? [1, s.mod] : [1]], I); }) };
    var nall = q * S.length, Psi = null, logLik, converged = true, niter = 0, g;
    if (method === "fixed") {
      g = glsfit(ctx.X, ctx.y, ctx.S);
      logLik = -0.5 * nall * LOG2PI - ctx.S.reduce(function (a, s, i) { return a + sumLogDiag(g.Ul[i]); }, 0) - 0.5 * glsRSS(g);
    } else if (method === "mm") {
      Psi = mmPsi(ctx); logLik = null;
    } else {
      ctx.reml = method === "reml";
      var U0 = cholU(sumCross(ctx.X));
      // A covariate that differs between studies only in its last digits is singular to rounding.
      if (!U0) throw new DRError("the covariate barely differs between studies relative to its size, so meta-regression cannot be computed. Subtract the same number from every value (for example their mean), or untick meta-regression.");
      ctx.const = ctx.reml ? -0.5 * (nall - ctx.X[0][0].length) * LOG2PI + sumLogDiag(U0) : -0.5 * nall * LOG2PI;
      var exactTau = ctx.reml ? scalarRemlClosedForm(ctx) : null;
      if (exactTau !== null) {
        Psi = [[exactTau]]; logLik = loglik(ctx, Psi);
      } else {
        Psi = mz(q, q); for (var i = 0; i < q; i++) Psi[i][i] = 0.001;
        // The fixed start 0.001 I is in units of the coefficients squared. With very small doses it can be so small
        // against the sampling variances of every study that adding it is lost in rounding: the search in the doses'
        // own units then fails or stops short by chance. Such a fit goes straight to the search on rescaled terms.
        var rescue = Psi.some(function (r, j) { return 0.001 < SQRT_EPS * Math.min.apply(null, ctx.S.map(function (s) { return s[j][j]; })); });
        if (!rescue) try {
          for (var it = 0; it < 10; it++) Psi = rescaledStep(ctx, Psi);
          var opt = vmmin(function (p) { return -loglik(ctx, parToPsi(p, q)); }, function (p) { return llGrad(ctx, p).map(function (v) { return -v; }); },
            psiToPar(Psi), 100, SQRT_EPS);
          Psi = parToPsi(opt.x, q); logLik = -opt.f; converged = opt.fail === 0; niter = opt.iter;
        } catch (e) {
          // On very small or very large doses the search in the doses' own units can fail on rounding alone (a
          // Cholesky error at a nearly singular Psi). The likelihood is still well defined, so the search is then
          // made on rescaled dose terms (polishPsi), which does not depend on the unit of the dose.
          if (!(e instanceof DRError)) throw e;
          rescue = true; Psi = mz(q, q); for (var i0 = 0; i0 < q; i0++) Psi[i0][i0] = 0.001;
        }
        if (polish || rescue) { var pol = polishPsi(ctx, Psi, colScale(S, q), polish === "quick" ? false : polish); Psi = pol.Psi; logLik = pol.logLik; converged = true; niter += pol.iter; var polGrad = pol.grad, polStarts = pol.starts; }
      }
    }
    g = glsfit(ctx.X, ctx.y, Psi ? sigmas(ctx, Psi) : ctx.S);
    var vcov = vcovFromR(g.R), coef = g.coef;
    // dosresmeta::qtest — fixed-effect GLS of the study coefficients (Psi = 0)
    var gq = glsfit(ctx.X, ctx.y, ctx.S), Qall = glsRSS(gq), dfAll = nall - q * pm, Q = { Q: [Qall], df: [dfAll] };
    if (q > 1) {
      for (var j = 0; j < q; j++) {
        var sQ = 0; per.forEach(function (p, s) { var f = mvec(ctx.X[s], gq.coef); sQ += Math.pow(p.beta[j] - f[j], 2) / p.cov[j][j]; });
        Q.Q.push(sQ); Q.df.push(S.length - q);
      }
    }
    Q.p = Q.Q.map(function (v, i) { return pchisqUpper(v, Q.df[i]); });
    // Q.df and Q.p are dosresmeta 2.2.0's and are kept as they are. Its per-coefficient tests take
    // df = studies - dose terms (audit register I023) and report p = 0 at 0 df (I024). mixmeta::qtest on
    // the same study coefficients takes df = studies - predictors (1, or 2 with a covariate). For
    // homogeneous studies E[Q_j] = k - sum_i w_ij Var(fitted_ij), which lies in [k - predictors, k), so
    // the mixmeta df is the nearer one (exact when dose terms are uncorrelated within studies).
    // No p-value is given without degrees of freedom.
    Q.dfPredictors = Q.Q.map(function (_, i) { return i === 0 ? dfAll : S.length - pm; });
    Q.pPredictors = Q.Q.map(function (v, i) { return Q.dfPredictors[i] > 0 ? pchisqUpper(v, Q.dfPredictors[i]) : null; });
    var I2 = Qall > 0 ? Math.max(0, (Qall - dfAll) / Qall) * 100 : 0;
    var npar = q * pm + (Psi ? q * (q + 1) / 2 : 0);
    return { coef: coef, vcov: vcov, Psi: Psi, logLik: logLik, aic: logLik == null ? null : -2 * logLik + 2 * npar, converged: converged, niter: niter,
      qtest: Q, I2: I2, perStudy: per, grad: polGrad == null ? null : polGrad, polishStarts: polStarts == null ? null : polStarts };
  }

  function oneStage(S, q, method, maxiter, polish) {
    var ctx = { k: q, X: S.map(function (s) { return s.Xb; }), Z: S.map(function (s) { return s.Xb; }), y: S.map(function (s) { return s.y; }), S: S.map(function (s) { return s.S; }) };
    var nall = S.reduce(function (a, s) { return a + s.nr.length; }, 0), Psi = null, logLik, converged = true, niter = 0;
    if (method === "fixed") {
      var gf = glsfit(ctx.X, ctx.y, ctx.S);
      logLik = -0.5 * nall * LOG2PI - gf.Ul.reduce(function (a, U) { return a + sumLogDiag(U); }, 0) - 0.5 * glsRSS(gf);
    } else {
      ctx.reml = method === "reml";
      ctx.const = ctx.reml ? -0.5 * (nall - q) * LOG2PI : -0.5 * nall * LOG2PI; // dosresmeta remlprof.fn / mlprof.fn
      Psi = mz(q, q); for (var i = 0; i < q; i++) Psi[i][i] = 1e-4;
      try {
        for (var it = 0; it < 10; it++) Psi = iglsIterDR(ctx, Psi);
        var opt = nmmin(function (p) { return -loglik(ctx, parToPsi(p, q)); }, psiToPar(Psi), maxiter, SQRT_EPS);
        Psi = parToPsi(opt.x, q); logLik = -opt.f; converged = opt.fail === 0; niter = opt.count;
      } catch (e) {
        // dosresmeta's starting values can fail numerically (a Cholesky error on badly scaled dose terms) and it
        // then stops; when the fit is carried to the exact maximum anyway, the search simply starts elsewhere.
        if (!(e instanceof DRError) || !polish) throw e;
        Psi = mz(q, q); for (var i0 = 0; i0 < q; i0++) Psi[i0][i0] = 1e-4;
      }
      if (polish) {
        // The between-study covariance of the two-stage fit of the same data is a further start: on milk_mort
        // (powers -2 and -0.5) it leads to a maximum 20 log-likelihood units above every other start.
        var extra = [];
        if (polish !== "quick" && q > 1) { try { var ts = twoStage(S, q, method, false, polish === "multistart" ? "multistart" : "quick"); if (ts.Psi) extra.push(ts.Psi); } catch (e2) { if (!(e2 instanceof DRError)) throw e2; } }
        var pol = polishPsi(ctx, Psi, colScale(S, q), polish === "quick" ? false : polish, extra); Psi = pol.Psi; logLik = pol.logLik; converged = true; niter += pol.iter; var polGrad = pol.grad, polStarts = pol.starts;
      }
    }
    var g = glsfit(ctx.X, ctx.y, Psi ? sigmas(ctx, Psi) : ctx.S);
    var npar = q + (Psi ? q * (q + 1) / 2 : 0);
    return { coef: g.coef, vcov: vcovFromR(g.R), Psi: Psi, logLik: logLik, aic: -2 * logLik + 2 * npar, converged: converged, niter: niter, qtest: null, I2: null, grad: polGrad == null ? null : polGrad, polishStarts: polStarts == null ? null : polStarts };
  }

  // dosresmeta::gof(fixed = TRUE): decorrelated least squares of all non-reference points
  function gof(S, q, useMod) {
    var Xl = S.map(function (s) { return useMod ? s.Xb.map(function (r) { return r.concat(r.map(function (v) { return v * s.mod; })); }) : s.Xb; });
    var g = glsfit(Xl, S.map(function (s) { return s.y; }), S.map(function (s) { return s.S; }));
    var fit = mvec(g.tUX, g.coef), n = fit.length, p = g.coef.length, rss = 0, mss = 0, resid = [];
    for (var i = 0; i < n; i++) { var r = g.tUy[i] - fit[i]; rss += r * r; mss += fit[i] * fit[i]; resid.push(r); }
    var r2 = mss / (mss + rss), rdf = n - p, pts = [], t = 0;
    S.forEach(function (s) { s.nr.forEach(function (l) { pts.push({ id: s.id, dose: l.dose, resid: resid[t++] }); }); });
    return { D: rss, df: rdf, p: pchisqUpper(rss, rdf), R2: r2, R2adj: 1 - (1 - r2) * (n / rdf), residuals: pts };
  }

  // fitSpline(studies, {type, nk | knots}) — two-stage restricted cubic spline (GL covariance,
  // REML), kept for backward compatibility; a thin wrapper over fitDR. studies: array of level
  // arrays (same row shape as fit()). Returns beta: null and an error message when dosresmeta
  // would refuse the fit (e.g. a study with fewer non-reference doses than spline coefficients).
  function fitSpline(studies, opts) {
    opts = opts || {};
    var r = fitDR(studies.map(function (rows, i) { return { id: (rows[0] && (rows[0].study || rows[0].id)) || String(i + 1), rows: rows }; }),
      { model: "rcs", knots: opts.knots || opts.nk || 3, covariance: "gl", proc: "2stage", method: "reml", type: opts.type });
    if (!r.ok) return { beta: null, knots: r.knots || null, k: r.k || 0, error: r.error, fit: r };
    return { beta: r.coef, cov: r.vcov, Psi: r.Psi, knots: r.knots, k: r.k, perStudy: r.perStudy, fit: r,
      predict: function (dose, refDose) { var p = r.predict([dose], refDose || 0)[0]; return { logRR: p.logRR, se: p.se, ciLo: p.ciLo, ciHi: p.ciHi }; } };
  }

  var api = { fit: fit, fitSpline: fitSpline, fitDR: fitDR, rcsBasis: rcsBasis, rcsKnots: rcsKnots, _grl: _grl, _studySlope: _studySlope, _quantile7: _quantile7, fpScaling: fpScaling,
    _internal: { nmmin: nmmin, vmmin: vmmin, covarLogRR: covarLogRR, grlCounts: grlCounts, hamlingCounts: hamlingCounts, pchisqUpper: pchisqUpper, symEigen: symEigen, qrLS: qrLS, predictionResult: predictionResult } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmDoseResponse = api;
})(typeof window !== "undefined" ? window : globalThis);
