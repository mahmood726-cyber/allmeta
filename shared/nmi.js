/* shared/nmi.js — Network Meta-Interpolation (NMI).
 *
 * Harari, Soltanifar, Cappelleri, Chen, Coello, Cro, Marion, Simms, van Elteren,
 * Wei, Cope & Kaddar (2023), "Network meta-interpolation: effect modification
 * adjustment in network meta-analysis using subgroup analyses", Research
 * Synthesis Methods 14(2):211-233. Reference implementation (no CRAN package):
 * github.com/oharari/Network-Meta-Interpolation (NMI_Functions.R).
 *
 * PROBLEM. An anchored indirect comparison (Bucher / NMA) is only valid when the
 * effect modifiers (EMs) are balanced across the studies being combined. MAIC and
 * ML-NMR fix this but MAIC discards the connected network (it reduces to a single
 * unanchored/anchored pair) and ML-NMR needs individual-patient data (IPD) plus a
 * Bayesian outcome model. NMI needs only PUBLISHED SUBGROUP SUMMARIES: each study
 * reporting its treatment effect at >=2 EM levels (e.g. the A-vs-B effect in the
 * biomarker-positive and biomarker-negative subgroups, each with an SE).
 *
 * METHOD (three steps; this module implements all three).
 *  (1) INTERPOLATION. Within each study fit the linear EM -> treatment-effect
 *      surface by OLS,  TE = beta0 + sum_j beta_j x_j , over the study's design
 *      points (its overall row and its subgroup rows). Evaluate (interpolate or
 *      extrapolate) that surface at a COMMON target EM vector x*  ->  TE*(study).
 *      With >1 EM the subgroup rows report only one EM at a time, so the other
 *      EMs are imputed by the Best Linear Unbiased Predictor (BLUP) using the
 *      overall means, the within-study Bernoulli SDs and the EM-EM correlation
 *      rho (from IPD, or supplied / varied as a sensitivity analysis).
 *  (2) COVARIANCE RECONSTRUCTION. Turn the per-point SEs into a covariance for
 *      beta so the interpolated SE* = sqrt(x*' C x*) is available. Two modes:
 *        - "independent" (default): the subgroup estimates are DISJOINT patient
 *          sets, hence independent, so C = (Z'Z)^-1 Z' diag(se^2) Z (Z'Z)^-1
 *          (the exact OLS-with-known-variances sandwich). In the saturated
 *          two-subgroup single-EM case this is exact and REDUCES to ordinary
 *          subgroup meta-regression (see (a) below).
 *        - "minnorm": the published reference reconstruction — solve the
 *          under-determined  M2 vech(C) = se^2  by minimum norm (pseudo-inverse)
 *          then repair non-positive-definiteness by an eigen shift. Faithful to
 *          NMI_Functions.R; used when the overall row is included and points are
 *          not all independent. (This does NOT reproduce the independent-case SE
 *          -- min norm ignores the independence structure; see LIMITATIONS.)
 *  (3) ANCHORED NMA. Every study now contributes ONE contrast evaluated at the
 *      SAME x*, so the network is balanced and a plain anchored fixed/random NMA
 *      on the interpolated (TE*, SE*) contrasts yields the population-adjusted
 *      indirect estimates -- WITHOUT breaking the connected network. Delegated to
 *      shared/nma-multiarm-v1.js (multi-arm-correct GLS), which is verified vs
 *      netmeta to 1e-6.
 *
 * VERIFIED REDUCTIONS (see tests/test_nmi.py, anchors computed live with metafor
 * / netmeta 4.6.0):
 *  (a) single EM, two subgroup points (levels x_a, x_b), cov="independent":
 *      interpolateStudy TE* and SE* equal metafor::rma(yi, vi, mods=~EM)
 *      predicted at x* to <1e-9 (point) / <1e-9 (SE) -- ordinary subgroup
 *      meta-regression.
 *  (b) no EM variation (every study's subgroup effects equal its overall effect):
 *      fit() reduces to the plain anchored FE NMA / Bucher indirect estimate,
 *      matching shared/nma-multiarm-v1.js and netmeta to <1e-9.
 *  (c) faithfulness: interpolateStudy with the reference BLUP design and
 *      cov="minnorm" reproduces the reference NMI_Functions.R interpolated
 *      TE* and SE* on the paper's own 2-EM example to <1e-6.
 *
 * LIMITATIONS. The "minnorm" covariance is a heuristic reconstruction; it is
 * anticonservative/inconsistent relative to the exact independent SE and is NOT
 * a meta-regression SE. Random-effects heterogeneity across the interpolated
 * contrasts is delegated to the DL estimator in the NMA engine. No between-study
 * EM interaction shrinkage; the within-study surface is linear (as in the paper).
 *
 * Pure / dependency-free numerics; browser (window.AlmNMI) and Node.
 */
(function (global) {
  "use strict";

  // shared engines: NMA (multi-arm GLS) and normal quantile.
  var NMA = (typeof global !== "undefined" && global.AlmNmaMultiarm) ? global.AlmNmaMultiarm
    : (typeof require === "function" ? require("./nma-multiarm-v1.js") : null);
  var MC = (typeof global !== "undefined" && global.AlmMaCore) ? global.AlmMaCore
    : (typeof require === "function" ? (function () { try { return require("./ma-core.js"); } catch (e) { return null; } })() : null);
  function _qnorm(p) { return MC && MC._qnorm ? MC._qnorm(p) : _qnormLocal(p); }
  function _qnormLocal(p) { // Acklam fallback (used only if ma-core absent)
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    var a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239],
      b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1],
      c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416], pl = 0.02425, x, q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p <= 1 - pl) { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    else { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    return x;
  }

  // ---------- tiny dense linear algebra (designs are small) ----------------
  function zeros(r, c) { var M = new Array(r), i; for (i = 0; i < r; i++) M[i] = new Array(c).fill(0); return M; }
  function transpose(A) { var m = A.length, n = A[0].length, B = zeros(n, m), i, j; for (i = 0; i < m; i++) for (j = 0; j < n; j++) B[j][i] = A[i][j]; return B; }
  function matmul(A, B) {
    var m = A.length, n = A[0].length, p = B[0].length, C = zeros(m, p), i, j, k, s;
    for (i = 0; i < m; i++) for (j = 0; j < p; j++) { s = 0; for (k = 0; k < n; k++) s += A[i][k] * B[k][j]; C[i][j] = s; }
    return C;
  }
  function matvec(A, v) { return A.map(function (row) { var s = 0, j; for (j = 0; j < v.length; j++) s += row[j] * v[j]; return s; }); }
  function quad(v, M) { // v' M v
    var s = 0, i, j; for (i = 0; i < v.length; i++) for (j = 0; j < v.length; j++) s += v[i] * M[i][j] * v[j]; return s;
  }
  function invert(A) {
    var n = A.length, M = zeros(n, 2 * n), i, j, r;
    for (i = 0; i < n; i++) { for (j = 0; j < n; j++) M[i][j] = A[i][j]; M[i][n + i] = 1; }
    for (i = 0; i < n; i++) {
      var pivot = M[i][i], pr = i;
      for (r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(pivot)) { pivot = M[r][i]; pr = r; }
      if (Math.abs(pivot) < 1e-300) return null;
      if (pr !== i) { var tmp = M[i]; M[i] = M[pr]; M[pr] = tmp; }
      var inv = 1 / M[i][i];
      for (j = 0; j < 2 * n; j++) M[i][j] *= inv;
      for (r = 0; r < n; r++) if (r !== i) { var f = M[r][i]; if (f !== 0) for (j = 0; j < 2 * n; j++) M[r][j] -= f * M[i][j]; }
    }
    var Inv = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) Inv[i][j] = M[i][n + j];
    return Inv;
  }
  // symmetric eigenvalues via Jacobi (small matrices) -> min eigenvalue only.
  function minEig(A) {
    var n = A.length, S = A.map(function (r) { return r.slice(); }), it, p, q, i, j;
    for (it = 0; it < 100; it++) {
      var off = 0, mp = 0, mq = 1, mx = 0;
      for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) { var a = Math.abs(S[p][q]); off += a * a; if (a > mx) { mx = a; mp = p; mq = q; } }
      // Converged when the off-diagonal part is negligible RELATIVE to the matrix. (An absolute 1e-24 stopped at once
      // on a covariance in small units, e.g. SEs near 1e-5, and returned the smallest diagonal entry as the smallest
      // eigenvalue: an indefinite matrix then passed as positive definite and the reference's shift was skipped.)
      var dg = 0; for (p = 0; p < n; p++) dg += S[p][p] * S[p][p];
      if (off <= 1e-30 * (dg + 2 * off)) break;
      p = mp; q = mq;
      var app = S[p][p], aqq = S[q][q], apq = S[p][q];
      if (Math.abs(apq) < 1e-300) break;
      var phi = 0.5 * Math.atan2(2 * apq, aqq - app), c = Math.cos(phi), s = Math.sin(phi);
      for (i = 0; i < n; i++) { var sip = S[i][p], siq = S[i][q]; S[i][p] = c * sip - s * siq; S[i][q] = s * sip + c * siq; }
      for (i = 0; i < n; i++) { var spi = S[p][i], sqi = S[q][i]; S[p][i] = c * spi - s * sqi; S[q][i] = s * spi + c * sqi; }
    }
    var m = Infinity; for (i = 0; i < n; i++) if (S[i][i] < m) m = S[i][i]; return m;
  }

  // ---------- effect-modifier correlation from IPD ----------
  function pearson(rows, cols) {
    var n = rows.length, p = cols.length, means = new Array(p).fill(0), i, j, k;
    for (i = 0; i < n; i++) for (j = 0; j < p; j++) means[j] += (+rows[i][cols[j]]) / n;
    var R = zeros(p, p), sd = new Array(p).fill(0);
    for (j = 0; j < p; j++) { var s = 0; for (i = 0; i < n; i++) { var d = (+rows[i][cols[j]]) - means[j]; s += d * d; } sd[j] = Math.sqrt(s / (n - 1)); }
    for (j = 0; j < p; j++) for (k = 0; k < p; k++) {
      var cov = 0; for (i = 0; i < n; i++) cov += ((+rows[i][cols[j]]) - means[j]) * ((+rows[i][cols[k]]) - means[k]);
      R[j][k] = (cov / (n - 1)) / (sd[j] * sd[k]);
    }
    return R;
  }

  // ---------- BLUP design: reference row order (overall; EM1=1;EM1=0;EM2=1;EM2=0;...) ----------
  // xbar: length-p overall EM means; n: study size; rho: p x p EM correlation.
  // Returns the (2p+1) x p design matrix with subgroup rows BLUP-imputed exactly
  // as NMI_Functions.R::BLUP_impute (Sbar_j/Sbar_ind * rho * (level - xbar_ind) + xbar_j).
  function blupDesign(xbar, n, rho) {
    var p = xbar.length, i, j, ind, level;
    var Sbar = xbar.map(function (x) { return Math.sqrt(x * (1 - x) / n); });
    var X = [xbar.slice()]; // row 0 = overall
    for (i = 0; i < p; i++) {
      for (level = 1; level >= 0; level--) {
        var row = new Array(p);
        ind = i;
        for (j = 0; j < p; j++) {
          var temp;
          if (xbar[j] === 1) temp = 1;
          else if (xbar[j] === 0) temp = 0;
          else if (j === ind) temp = level;
          else temp = Sbar[j] / Sbar[ind] * rho[ind][j] * (level - xbar[ind]) + xbar[j];
          row[j] = Math.max(0, Math.min(1, temp));
        }
        X.push(row);
      }
    }
    return X;
  }

  // ---------- reference vech(C) <-> matrix (diagonal first, then upper rows) ----------
  function sigmaVecToMat(sigma) {
    var M = sigma.length, K = Math.round((Math.sqrt(1 + 8 * M) - 1) / 2), C = zeros(K, K), i, j, t = K;
    for (i = 0; i < K; i++) C[i][i] = sigma[i];
    for (i = 0; i < K - 1; i++) for (j = i + 1; j < K; j++) { C[i][j] = sigma[t]; C[j][i] = sigma[t]; t++; }
    return C;
  }
  // M2 columns matching sigmaVecToMat order: [1, x_j^2 (j), 2 x_j (j), 2 x_j x_k (j<k)].
  function designM2(X) {
    var np = X.length, p = X[0].length, i, j, k;
    var rows = [];
    for (i = 0; i < np; i++) {
      var xi = X[i], r = [1];
      for (j = 0; j < p; j++) r.push(xi[j] * xi[j]);          // diagonal slope vars
      for (j = 0; j < p; j++) r.push(2 * xi[j]);              // intercept-slope covs (row 0)
      for (j = 0; j < p; j++) for (k = j + 1; k < p; k++) r.push(2 * xi[j] * xi[k]); // slope-slope
      rows.push(r);
    }
    return rows;
  }

  // OLS beta for TE ~ 1 + X ; returns { beta (len p+1), Zt, ZtZinv, Z }.
  function olsBeta(X, TE) {
    var np = X.length, p = X[0].length, i, j;
    var Z = []; for (i = 0; i < np; i++) { var r = [1]; for (j = 0; j < p; j++) r.push(X[i][j]); Z.push(r); }
    var Zt = transpose(Z), ZtZ = matmul(Zt, Z), ZtZinv = invert(ZtZ);
    if (!ZtZinv) return null;
    var ZtY = matvec(Zt, TE), beta = matvec(ZtZinv, ZtY);
    return { beta: beta, Z: Z, Zt: Zt, ZtZinv: ZtZinv };
  }

  // Thin SVD A = U diag(s) V' (one-sided Jacobi with V accumulated; the matrices here are small). One-sided Jacobi
  // keeps high relative accuracy in the small singular values, and nothing below forms A'A or an inverse: the
  // conditioning of every solve is that of A, not its square. Returns { U (n x m), s (m, decreasing), V (k x m) },
  // m = min(n, k); a wide A is done through its transpose.
  function svd(A) {
    var n = A.length, k = A[0].length, i, a, b;
    if (n < k) { var t = svd(transpose(A)); return { U: t.V, s: t.s, V: t.U }; }
    var W = A.map(function (r) { return r.slice(); }), V = zeros(k, k);
    for (i = 0; i < k; i++) V[i][i] = 1;
    for (var sweep = 0; sweep < 80; sweep++) {
      var rotated = false;
      for (a = 0; a < k; a++) for (b = a + 1; b < k; b++) {
        var al = 0, be = 0, ga = 0;
        for (i = 0; i < n; i++) { al += W[i][a] * W[i][a]; be += W[i][b] * W[i][b]; ga += W[i][a] * W[i][b]; }
        if (ga === 0 || Math.abs(ga) <= 1e-15 * Math.sqrt(al * be)) continue;
        rotated = true;
        var ze = (be - al) / (2 * ga), tt = (ze >= 0 ? 1 : -1) / (Math.abs(ze) + Math.sqrt(1 + ze * ze));
        var c = 1 / Math.sqrt(1 + tt * tt), sn = c * tt, x, y;
        for (i = 0; i < n; i++) { x = W[i][a]; y = W[i][b]; W[i][a] = c * x - sn * y; W[i][b] = sn * x + c * y; }
        for (i = 0; i < k; i++) { x = V[i][a]; y = V[i][b]; V[i][a] = c * x - sn * y; V[i][b] = sn * x + c * y; }
      }
      if (!rotated) break;
    }
    var sv = [];
    for (a = 0; a < k; a++) { var ss = 0; for (i = 0; i < n; i++) ss += W[i][a] * W[i][a]; sv.push(Math.sqrt(ss)); }
    var ord = sv.map(function (_, j) { return j; }).sort(function (x, y) { return sv[y] - sv[x]; });
    return {
      s: ord.map(function (j) { return sv[j]; }),
      U: W.map(function (row) { return ord.map(function (j) { return sv[j] > 0 ? row[j] / sv[j] : 0; }); }),
      V: V.map(function (row) { return ord.map(function (j) { return row[j]; }); }),
    };
  }
  // Rank of an SVD: singular values above 1e-12 x the largest (the only threshold; below it the solve is refused or,
  // for a collinear design, restricted to the estimable part).
  function svdRank(d) { var r = 0; for (var i = 0; i < d.s.length; i++) if (d.s[i] > 1e-12 * d.s[0]) r++; return r; }
  // g = diag(1/s_r) V_r' x (length r): x' A^+ = (U_r g)'. Never forms an inverse.
  function svdSolveRow(d, r, x) {
    var g = new Array(r), i, j;
    for (j = 0; j < r; j++) { var s = 0; for (i = 0; i < x.length; i++) s += d.V[i][j] * x[i]; g[j] = s / d.s[j]; }
    return g;
  }

  // The design in unit-free form. Each modifier column has its first value subtracted (exact for close values) and is
  // divided by its spread (max - min), and the target likewise, so every rank, constancy and estimability decision and
  // every solve below is unchanged when a modifier is rescaled, shifted by a constant, or the subgroups are reordered;
  // the column space of [1|X], and so the fitted value at x*, is unchanged. Two distinct doubles are distinct data: a
  // column is constant only if all its values are exactly equal (max === min). A constant column becomes zeros, and its
  // target entry is 0 if x* equals that value exactly, else 1 (which no combination of the subgroups can reach).
  function unitFree(X, xTarget) {
    var n = X.length, p = X[0].length, Xs = X.map(function () { return new Array(p); }), xt = new Array(p);
    var centre = new Array(p), spread = new Array(p), constant = new Array(p), i, j;
    for (j = 0; j < p; j++) {
      var lo = Infinity, hi = -Infinity;
      for (i = 0; i < n; i++) { var x = X[i][j]; if (x < lo) lo = x; if (x > hi) hi = x; }
      var c = X[0][j], sp = hi - lo;
      centre[j] = c; spread[j] = sp; constant[j] = (hi === lo);
      if (constant[j]) {
        for (i = 0; i < n; i++) Xs[i][j] = 0;
        xt[j] = xTarget[j] === c ? 0 : 1;
      } else {
        for (i = 0; i < n; i++) Xs[i][j] = (X[i][j] - c) / sp;
        xt[j] = (xTarget[j] - c) / sp;
      }
    }
    return { X: Xs, x: xt, centre: centre, spread: spread, constant: constant };
  }
  function ivPool(idx, TE, se) {
    var sw = 0, swy = 0;
    idx.forEach(function (i) { var w = 1 / (se[i] * se[i]); sw += w; swy += w * TE[i]; });
    return { TE: swy / sw, se: Math.sqrt(1 / sw) };
  }
  /**
   * interpolateStudy({X, TE, se}, xTarget, opts) -> { TE, se, beta, cov, degenerate }.
   *   X: n x p design (rows = the study's design points; already BLUP-imputed / full).
   *   TE, se: length-n effect estimates and SEs at those points.
   *   xTarget: length-p target EM vector.
   *   opts.cov: "independent" (default, exact for disjoint subgroups) | "minnorm" (reference).
   *   opts.points: "overall-first" (default: row 0 is the study's overall estimate, as in
   *     the reference) | "subgroups" (every row is a disjoint subgroup, no overall row).
   * If the EM design is rank-deficient the study is degenerate (degenerate:true). With
   * "overall-first" it returns row 0's TE/se unchanged (the reference convention). With
   * "subgroups": if every design row is the same there is no EM variation, so it returns
   * the inverse-variance pool of all rows (pooled:true), since the subgroups together are
   * the whole study. Otherwise the modifiers are collinear, not constant: a target in the
   * row space of [1|X] is estimated by the regression on a full-rank subset of the columns
   * (basis "estimable"; also when the target is an observed row, so the other subgroups
   * still count), and any other target returns { error } (the study cannot speak to it).
   */
  function interpolateStudy(study, xTarget, opts) {
    opts = opts || {};
    var X = study.X.map(function (r) { return r.slice(); }), TE = study.TE.slice(), se = study.se.slice();
    var p = X[0].length, n = X.length, k = p + 1, xs = [1].concat(xTarget), i, j;
    var refuse = { error: "its subgroups' modifier values are too close together, relative to their size, for the regression to be solved reliably, so this study cannot be interpolated." };
    // One method for every solve: the SVD of the unit-free design Z = [1|Xu] (OLS, so unweighted). The fitted value at
    // x* is a'TE with a = U_r diag(1/s_r) V_r' xu, and its independent-sandwich variance is sum_i a_i^2 se_i^2; beta is
    // V_r diag(1/s_r) U_r' TE. No normal equations and no inverse are formed. Rank r counts singular values above
    // 1e-12 x the largest.
    var U = unitFree(X, xTarget), xu = [1].concat(U.x), Z = U.X.map(function (r) { return [1].concat(r); });
    var d = svd(Z), r = svdRank(d);
    if (!(d.s[0] > 0) || !d.s.every(isFinite)) return refuse;
    var g = svdSolveRow(d, r, xu), aw = new Array(n);
    for (i = 0; i < n; i++) { var s0 = 0; for (j = 0; j < r; j++) s0 += d.U[i][j] * g[j]; aw[i] = s0; }
    var point = 0, vInd = 0;
    for (i = 0; i < n; i++) { point += aw[i] * TE[i]; vInd += aw[i] * aw[i] * se[i] * se[i]; }
    if (r < k) {
      // Every subgroup at one modifier level and x* elsewhere: the study says nothing about how the effect changes
      // with the modifier, so its value at x* assumes no effect modification. Kept (main read these too), with a warning.
      var allConstant = U.constant.every(function (c) { return c; });
      var offLevel = allConstant && U.x.some(function (v) { return v !== 0; });
      var offWarn = "The target x* lies outside the only effect-modifier level observed in this study, so its value at x* assumes no effect modification.";
      if (opts.points === "subgroups") {
        if (allConstant) {
          var pa = ivPool(X.map(function (row, jj) { return jj; }), TE, se);
          var po = { TE: pa.TE, se: pa.se, beta: null, cov: null, degenerate: true, pooled: true };
          if (offLevel) po.warning = offWarn;
          return po;
        }
        // Estimable only if xu lies in the row space of Z (the span of V_r), to 1e-9 relative.
        var res = xu.slice(), nx = 0;
        for (i = 0; i < k; i++) nx += xu[i] * xu[i];
        for (j = 0; j < r; j++) { var pr = 0; for (i = 0; i < k; i++) pr += d.V[i][j] * xu[i]; for (i = 0; i < k; i++) res[i] -= pr * d.V[i][j]; }
        var nr = 0; for (i = 0; i < k; i++) nr += res[i] * res[i];
        if (!(Math.sqrt(nr) <= 1e-9 * Math.sqrt(nx)))
          return { error: "its effect modifiers move together (the design is rank-deficient), and the target x* is not a combination of its subgroups' modifier values, so this study cannot be interpolated to it." };
        if (!(vInd > 0) || !isFinite(vInd) || !isFinite(point)) return refuse;
        return { TE: point, se: Math.sqrt(vInd), beta: null, cov: null, degenerate: true, pooled: false, basis: "estimable" };
      }
      var of = { TE: TE[0], se: se[0], beta: null, cov: null, degenerate: true, pooled: false };
      if (offLevel) of.warning = offWarn;
      return of;
    }
    // Full rank: beta_u = V diag(1/s) U' TE and B = V diag(1/s) U' (k x n), mapped back to raw units with T
    // (beta_raw = T beta_u: beta_0 = bu_0 - sum_j bu_j c_j / s_j, beta_j = bu_j / s_j).
    var B = zeros(k, n), a, b2;
    for (a = 0; a < k; a++) for (i = 0; i < n; i++) { var s1 = 0; for (j = 0; j < k; j++) s1 += d.V[a][j] * d.U[i][j] / d.s[j]; B[a][i] = s1; }
    var betaU = matvec(B, TE);
    var T = zeros(k, k); T[0][0] = 1;
    for (j = 0; j < p; j++) { T[0][j + 1] = -U.centre[j] / U.spread[j]; T[j + 1][j + 1] = 1 / U.spread[j]; }
    var betaRaw = matvec(T, betaU), C;
    if (!isFinite(point) || !betaRaw.every(isFinite)) return refuse;
    if ((opts.cov || "independent") === "minnorm") {
      // The reference's min-norm reconstruction: the minimum-norm vech(C) with z_i' C z_i = se_i^2 for every design row,
      // in the raw parametrisation (a minimum-norm solution depends on the parametrisation, so it is defined on the raw
      // modifier values, as in the reference, and is not shift-invariant): vech = M2^+ se^2 from the SVD of M2, refused
      // when M2's rank is below its row count.
      var M2 = designM2(X);
      if (M2.length > M2[0].length)
        return { error: "the min-norm (reference) covariance is defined for at most " + M2[0].length + " subgroups with " + p + " effect modifier" + (p > 1 ? "s" : "") + " (this study has " + M2.length + "), so it cannot be used here; use the independent covariance." };
      var dm = svd(M2), rm = svdRank(dm);
      if (rm < M2.length || !dm.s.every(isFinite)) return refuse;
      var s2 = se.map(function (sx) { return sx * sx; }), m = M2[0].length, h = new Array(rm), vech = new Array(m).fill(0);
      for (j = 0; j < rm; j++) { var s3 = 0; for (i = 0; i < M2.length; i++) s3 += dm.U[i][j] * s2[i]; h[j] = s3 / dm.s[j]; }
      for (i = 0; i < m; i++) for (j = 0; j < rm; j++) vech[i] += dm.V[i][j] * h[j];
      C = sigmaVecToMat(vech);
      var lmin = minEig(C);
      if (lmin <= 0) for (i = 0; i < C.length; i++) C[i][i] += (-lmin + 1e-6);
      var v = quad(xs, C);
      if (!(v > 0) || !isFinite(v)) return refuse;
      return { TE: point, se: Math.sqrt(v), beta: betaRaw, cov: C, degenerate: false };
    }
    // independent sandwich: Cu = B diag(se^2) B'; the variance at x* is vInd = sum_i a_i^2 se_i^2 from the same factors.
    if (!(vInd > 0) || !isFinite(vInd)) return refuse;
    var Cu = zeros(k, k);
    for (a = 0; a < k; a++) for (b2 = 0; b2 < k; b2++) { var s4 = 0; for (i = 0; i < n; i++) s4 += B[a][i] * se[i] * se[i] * B[b2][i]; Cu[a][b2] = s4; }
    C = matmul(matmul(T, Cu), transpose(T));
    return { TE: point, se: Math.sqrt(vInd), beta: betaRaw, cov: C, degenerate: false };
  }

  // Build a full design (X, TE, se) for a study from overall + subgroup summaries.
  // study = { overall:{x:[...], TE, se}, subgroups:[{em, level, TE, se}...], n, rho }
  // subgroup rows have only EM `em` observed; the rest are BLUP-imputed from overall.
  function _studyToDesign(study, rho) {
    if (study.X) return study; // already a full design
    var xbar = study.overall.x, n = study.n, p = xbar.length;
    var Sbar = xbar.map(function (x) { return Math.sqrt(x * (1 - x) / n); });
    var X = [xbar.slice()], TE = [study.overall.TE], se = [study.overall.se];
    study.subgroups.forEach(function (sg) {
      var ind = sg.em, row = new Array(p), j;
      for (j = 0; j < p; j++) {
        var t;
        if (xbar[j] === 1) t = 1; else if (xbar[j] === 0) t = 0;
        else if (j === ind) t = sg.level;
        else t = Sbar[j] / Sbar[ind] * rho[ind][j] * (sg.level - xbar[ind]) + xbar[j];
        row[j] = Math.max(0, Math.min(1, t));
      }
      X.push(row); TE.push(sg.TE); se.push(sg.se);
    });
    return { X: X, TE: TE, se: se };
  }

  /**
   * fit(studies, xTarget, opts) — full NMI.
   *   studies: [{ study, t1, t2, overall:{x,TE,se}, subgroups:[{em,level,TE,se}], n }]
   *            (or supply a full design per study via {X,TE,se}). t1->t2 is the
   *            reported contrast (est = effect of t2 vs t1 at the study population).
   *   xTarget: length-p common EM vector to evaluate the network at.
   *   opts: { ref, model:"fe"|"re", cov:"independent"|"minnorm", rho, alpha,
   *           points:"overall-first"|"subgroups" (how to read a supplied X; see interpolateStudy) }.
   * Returns { ok, refTreat, treatments, nonref, d, cov, tau2, contrasts:[...],
   *           interpolated:[{study,t1,t2,est,se}], xTarget }.
   */
  function fit(studies, xTarget, opts) {
    opts = opts || {};
    if (!NMA) return { ok: false, error: "shared/nma-multiarm-v1.js not available" };
    var rho = opts.rho || null, alpha = opts.alpha != null ? opts.alpha : 0.05;
    var interp = [], rows = [], studyWarnings = [];
    for (var i = 0; i < studies.length; i++) {
      var st = studies[i];
      var design = _studyToDesign(st, rho);
      var r = interpolateStudy(design, xTarget, { cov: opts.cov || "independent",
        points: st.X ? opts.points : "overall-first" });
      if (r.error) return { ok: false, error: "Nothing was calculated. Study " + st.study + ": " + r.error, interpolated: interp };
      interp.push({ study: st.study, t1: st.t1, t2: st.t2, est: r.TE, se: r.se,
        degenerate: r.degenerate, pooled: !!r.pooled, basis: r.basis || null, beta: r.beta, slope: r.beta ? r.beta[1] : null,
        warning: r.warning || null });
      if (r.warning) studyWarnings.push("Study " + st.study + ": " + r.warning);
      rows.push({ study: st.study, t1: st.t1, t2: st.t2, est: r.TE, se: r.se });
    }
    var nmaFit = NMA.fit(rows, { ref: opts.ref, model: opts.model || "fe" });
    if (!nmaFit.ok) return { ok: false, error: nmaFit.error, interpolated: interp };
    // The min-norm (reference) covariance is a minimum-norm solution in the raw modifier values, so its standard
    // errors change when the same subgroups are coded in another unit or from another origin (0 and 1 -> 40 and 60:
    // SE 0.31 -> 2.9 on the page's example). The reference codes modifiers as proportions in [0, 1]. Say so whenever
    // min-norm is used, and name the studies whose values are outside that range.
    if ((opts.cov || "independent") === "minnorm") {
      var outside = [];
      for (i = 0; i < studies.length; i++) {
        var Xd = studies[i].X || _studyToDesign(studies[i], rho).X;
        if (Xd.some(function (row) { return row.some(function (v) { return v < 0 || v > 1; }); })) outside.push(studies[i].study);
      }
      studyWarnings.push("Min-norm (reference) standard errors and intervals depend on the unit and origin in which the effect modifier is coded: " +
        "the same subgroups on another scale give other standard errors (the point estimates do not change). The reference method codes a modifier as a proportion from 0 to 1." +
        (outside.length ? " Modifier values outside 0 to 1 are used here (study " + outside.slice(0, 5).join(", ") + (outside.length > 5 ? ", ..." : "") +
          "), so these standard errors are specific to this coding." : "") +
        " The independent covariance does not depend on the coding.");
    }

    // all pairwise contrasts with z-based CIs
    var z = _qnorm(1 - alpha / 2);
    var treats = nmaFit.treatments, ref = nmaFit.refTreat, nonref = nmaFit.nonref, d = nmaFit.d, cov = nmaFit.cov;
    function dOf(t) { if (t === ref) return 0; return d[nonref.indexOf(t)]; }
    function varOf(a, b) { // Var(d_a - d_b) with ref implicit 0
        var ia = a === ref ? -1 : nonref.indexOf(a), ib = b === ref ? -1 : nonref.indexOf(b);
        var va = ia < 0 ? 0 : cov[ia][ia], vb = ib < 0 ? 0 : cov[ib][ib], cab = (ia < 0 || ib < 0) ? 0 : cov[ia][ib];
        return va + vb - 2 * cab;
    }
    var contrasts = [];
    for (i = 0; i < treats.length; i++) for (var j = i + 1; j < treats.length; j++) {
      var a = treats[i], b = treats[j], est = dOf(b) - dOf(a), v = varOf(b, a), se = Math.sqrt(Math.max(0, v));
      contrasts.push({ from: a, to: b, est: est, se: se, lo: est - z * se, hi: est + z * se, z: se > 0 ? est / se : null });
    }
    return {
      ok: true, refTreat: ref, treatments: treats, nonref: nonref, d: d, cov: cov,
      tau2: nmaFit.tau2, Q: nmaFit.Q, df: nmaFit.df, model: (opts.model || "fe"),
      contrasts: contrasts, interpolated: interp, xTarget: xTarget, alpha: alpha,
      warnings: studyWarnings.concat(nmaFit.warnings || []),
    };
  }

  var api = {
    fit: fit,
    interpolateStudy: interpolateStudy,
    blupDesign: blupDesign,
    pearson: pearson,
    sigmaVecToMat: sigmaVecToMat,
    designM2: designM2,
    _olsBeta: olsBeta, _invert: invert, _minEig: minEig, _qnorm: _qnorm,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNMI = api;
})(typeof window !== "undefined" ? window : globalThis);
