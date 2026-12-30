/* shared/multi-outcome-nma.js — multi-arm × multi-outcome NMA.
 *
 * Achana et al. 2014 §3.2 model. Each study i contributes one or more
 * contrast rows (one per pairwise treatment comparison in that study)
 * for each of K correlated outcomes. The full random-effects covariance
 * combines two structures:
 *
 *   1. WITHIN-STUDY:   the standard NMA multi-arm correction
 *                       (Σ_within off-diag = τ²_k/2 for contrast rows
 *                        sharing a control arm, per outcome k).
 *
 *   2. ACROSS-OUTCOMES: a K×K matrix Σ_RE^outcomes captures the between-
 *                       study correlation across outcomes — borrowing
 *                       strength like the bivariate model.
 *
 * The combined full Σ for a study with k arms and K outcomes is a
 * Kronecker-style block: Σ_study = Σ_RE^outcomes ⊗ G_arm  where G_arm
 * is the k×k matrix with 1 on the diagonal and 1/2 off-diagonal (the
 * multi-arm structure on the contrast scale).
 *
 * This first ship handles K=2 with arbitrary arms per study. The
 * generalised K-variate path is exposed via `fit({K, ...})` and routes
 * to the multi-outcome Newton-Raphson under the hood with the multi-
 * arm correction layered on. For complex 4-arm × 3-outcome networks
 * use the dedicated WinBUGS / OpenBUGS implementation — this is the
 * browser-side analytic equivalent for the common 2-arm-per-study
 * majority case.
 *
 * Reference: Achana FA, Cooper NJ, Bujkiewicz S, Hubbard SJ, Kendrick D,
 * Jones DR, Sutton AJ. "Network meta-analysis of multiple outcome measures
 * accounting for borrowing of information across outcomes",
 * BMC Med Res Methodol 2014;14:92. doi:10.1186/1471-2288-14-92.
 */
(function (global) {
  "use strict";

  // ---- Mini matrix utilities (duplicate; this module is standalone) -----

  function zeros(n, m) {
    var A = new Array(n);
    for (var i = 0; i < n; i++) { A[i] = new Array(m); for (var j = 0; j < m; j++) A[i][j] = 0; }
    return A;
  }
  function identity(n) {
    var I = zeros(n, n);
    for (var i = 0; i < n; i++) I[i][i] = 1;
    return I;
  }
  function inverseAndDet(A) {
    var n = A.length;
    var M = new Array(n);
    for (var i = 0; i < n; i++) M[i] = A[i].slice().concat(identity(n)[i]);
    var det = 1;
    for (var c = 0; c < n; c++) {
      var pivRow = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pivRow][c])) pivRow = r;
      if (Math.abs(M[pivRow][c]) < 1e-14) return { inv: null, det: 0 };
      if (pivRow !== c) { var tmp = M[c]; M[c] = M[pivRow]; M[pivRow] = tmp; det = -det; }
      var piv = M[c][c];
      det *= piv;
      for (var j = 0; j < 2 * n; j++) M[c][j] /= piv;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === c) continue;
        var f = M[r2][c];
        if (f === 0) continue;
        for (var j2 = 0; j2 < 2 * n; j2++) M[r2][j2] -= f * M[c][j2];
      }
    }
    var inv = zeros(n, n);
    for (var ii = 0; ii < n; ii++) for (var jj = 0; jj < n; jj++) inv[ii][jj] = M[ii][n + jj];
    return { inv: inv, det: det };
  }
  // Inverse of a symmetric positive-definite matrix, scale-free: A is first brought to unit diagonal
  // (A_ij / sqrt(A_ii A_jj)), so the "pivot < 1e-14 means singular" test in inverseAndDet is made on a matrix whose
  // entries are of order 1 whatever units the outcomes are in. On the raw matrix that test refused a connected
  // network whose standard errors were large (SE 1e6 gives entries of X'WX of order 1e-12) and would pass a singular
  // one whose entries were large. A matrix without a positive diagonal is inverted as it is.
  function inverse(A) {
    var n = A.length, d = new Array(n), i, j, ok = true;
    for (i = 0; i < n; i++) { d[i] = Math.sqrt(A[i][i]); if (!(d[i] > 0) || !isFinite(d[i])) ok = false; }
    if (!ok) { var r0 = inverseAndDet(A); if (!r0.inv) throw new Error("singular"); return r0.inv; }
    var B = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) B[i][j] = A[i][j] / (d[i] * d[j]);
    var r = inverseAndDet(B);
    if (!r.inv) throw new Error("singular");
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) r.inv[i][j] /= (d[i] * d[j]);
    return r.inv;
  }

  // ---- Build the per-study multi-outcome × multi-arm Σ ------------------

  /**
   * Build the (k × K) × (k × K) Σ_study = Σ_RE^outcomes ⊗ G_arm where:
   *   G_arm = I_k + (J_k − I_k)/2  (k×k, 1 on diag, 0.5 off)
   *   Σ_RE^outcomes is the K×K between-study covariance across outcomes
   * Rows are ordered (arm 0, outcome 0..K-1, arm 1, outcome 0..K-1, ...).
   * V_within is k × K of within-study sampling variances (block-diagonal
   * across arms; off-diagonal across outcomes within the same arm
   * captured by the within-study correlation matrix W).
   */
  function buildStudySigma(kArms, K, SigmaOutcomes) {
    var G = zeros(kArms, kArms);
    for (var i = 0; i < kArms; i++)
      for (var j = 0; j < kArms; j++)
        G[i][j] = (i === j) ? 1 : 0.5;
    var n = kArms * K;
    var Sigma = zeros(n, n);
    // Sigma[(a*K)+o, (b*K)+o'] = G[a][b] * SigmaOutcomes[o][o']
    for (var a = 0; a < kArms; a++)
      for (var b = 0; b < kArms; b++)
        for (var o = 0; o < K; o++)
          for (var op = 0; op < K; op++)
            Sigma[a * K + o][b * K + op] = G[a][b] * SigmaOutcomes[o][op];
    return Sigma;
  }

  // ---- symmetric eigen-decomposition (cyclic Jacobi; K is small) ------
  // Returns { values, vectors } with values in decreasing order and vectors[i][j] = component i of eigenvector j.
  function symEigen(A) {
    var n = A.length, M = A.map(function (r) { return r.slice(); }), V = zeros(n, n), i, j, k;
    for (i = 0; i < n; i++) V[i][i] = 1;
    for (var sweep = 0; sweep < 100; sweep++) {
      var off = 0, scale = 0;
      for (i = 0; i < n; i++) { scale += M[i][i] * M[i][i]; for (j = i + 1; j < n; j++) off += M[i][j] * M[i][j]; }
      if (off <= 1e-32 * Math.max(scale, 1e-300)) break;
      for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) {
        if (M[p][q] === 0) continue;
        var th = (M[q][q] - M[p][p]) / (2 * M[p][q]);
        var t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        var c = 1 / Math.sqrt(t * t + 1), sn = t * c, a, b;
        for (k = 0; k < n; k++) { a = M[k][p]; b = M[k][q]; M[k][p] = c * a - sn * b; M[k][q] = sn * a + c * b; }
        for (k = 0; k < n; k++) { a = M[p][k]; b = M[q][k]; M[p][k] = c * a - sn * b; M[q][k] = sn * a + c * b; }
        for (k = 0; k < n; k++) { a = V[k][p]; b = V[k][q]; V[k][p] = c * a - sn * b; V[k][q] = sn * a + c * b; }
      }
    }
    var ord = []; for (i = 0; i < n; i++) ord.push(i);
    ord.sort(function (x, y) { return M[y][y] - M[x][x]; });
    return { values: ord.map(function (o) { return M[o][o]; }),
             vectors: V.map(function (row) { return ord.map(function (o) { return row[o]; }); }) };
  }

  // ---- nearest correlation matrix (Higham 2002) ------------------------
  // Alternating projections with Dykstra's correction onto the PSD cone and the unit-diagonal set, then the
  // posd.tol eigenvalue floor: the algorithm and defaults of R Matrix::nearPD(x, corr = TRUE) (eig.tol 1e-6,
  // conv.tol 1e-7 in the infinity norm, posd.tol 1e-8, maxit 100). Returns { mat, converged }.
  function nearCorr(x) {
    var n = x.length, X = x.map(function (r) { return r.slice(); }), DS = zeros(n, n), i, j, k;
    function infNorm(A) { var m = 0; for (var a = 0; a < n; a++) { var s = 0; for (var b = 0; b < n; b++) s += Math.abs(A[a][b]); if (s > m) m = s; } return m; }
    function rebuild(e, d) {
      var R = zeros(n, n);
      for (var a = 0; a < n; a++) for (var b = 0; b < n; b++) { var s = 0; for (var c = 0; c < n; c++) if (d[c] !== null) s += e.vectors[a][c] * d[c] * e.vectors[b][c]; R[a][b] = s; }
      return R;
    }
    var converged = false;
    for (var iter = 0; iter < 100 && !converged; iter++) {
      var Y = X, Rm = zeros(n, n);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) Rm[i][j] = Y[i][j] - DS[i][j];
      var e = symEigen(Rm), d1 = e.values[0];
      if (!(d1 > 0)) return { mat: null, converged: false };
      X = rebuild(e, e.values.map(function (v) { return v > 1e-6 * d1 ? v : null; }));
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) DS[i][j] = X[i][j] - Rm[i][j];
      for (i = 0; i < n; i++) X[i][i] = 1;
      var Dm = zeros(n, n);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) Dm[i][j] = Y[i][j] - X[i][j];
      converged = infNorm(Dm) / infNorm(Y) <= 1e-7;
    }
    var e2 = symEigen(X), eps = 1e-8 * Math.abs(e2.values[0]);
    if (e2.values[n - 1] < eps) {
      var od = X.map(function (r, a) { return r[a]; });
      X = rebuild(e2, e2.values.map(function (v) { return v < eps ? eps : v; }));
      var D = X.map(function (r, a) { return Math.sqrt(Math.max(eps, od[a]) / r[a]); });
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) X[i][j] *= D[i] * D[j];
    }
    for (i = 0; i < n; i++) X[i][i] = 1;
    for (i = 0; i < n; i++) for (k = i + 1; k < n; k++) { var m2 = (X[i][k] + X[k][i]) / 2; X[i][k] = m2; X[k][i] = m2; }
    return { mat: X, converged: converged };
  }

  // ---- DL τ² per outcome (about the fitted NMA consistency effects) -----
  //
  // Generalized (Jackson) DerSimonian-Laird: Q is measured about the FE
  // network fit d̂ (not a single grand mean), so between-treatment effect
  // differences are NOT counted as heterogeneity. df = n_rows − nBasic and
  // the denominator is tr(W) − tr((X'WX)⁻¹ X'W²X). On a zero-heterogeneity
  // star network this returns τ²≈0 (a plain grand-mean pool inflates it).

  function _tau2_DL_perOutcome(rowsPerOutcome, nBasic, dhatOut, whyNotOut) {
    // rowsPerOutcome = [ [{yi, vi, iA, iB}, ...], ... ] (length K)
    // iA/iB = treatment indices (0 = reference); design column = idx−1.
    // dhatOut (optional array): receives each outcome's FE network effects d̂
    // (null when not estimable) so callers can form residuals y − X d̂.
    var taus = [];
    for (var k = 0; k < rowsPerOutcome.length; k++) {
      var rows = rowsPerOutcome[k];
      var df = rows.length - nBasic;
      if (dhatOut) dhatOut[k] = null;
      // whyNotOut (optional array): null when tau was estimated, else the reason it could not be. The 0 pushed
      // below is then a placeholder, not an estimate of "no heterogeneity".
      if (whyNotOut) whyNotOut[k] = null;
      if (rows.length < 2 || df < 1) {
        if (whyNotOut) whyNotOut[k] = rows.length + " contrast row" + (rows.length === 1 ? "" : "s") + " for " + nBasic +
          " treatment effect" + (nBasic === 1 ? "" : "s") + " leave" + (rows.length === 1 ? "s" : "") + " no replication";
        taus.push(0); continue;
      }
      // Per-outcome NMA design (n_rows × nBasic) and FE weights W = diag(1/vi).
      var Xk = zeros(rows.length, nBasic);
      var w = new Array(rows.length);
      for (var i = 0; i < rows.length; i++) {
        w[i] = 1 / rows[i].vi;
        if (rows[i].iA > 0) Xk[i][rows[i].iA - 1] = -1;
        if (rows[i].iB > 0) Xk[i][rows[i].iB - 1] = +1;
      }
      // X'WX and X'Wy.
      var XtWX = zeros(nBasic, nBasic);
      var XtWy = new Array(nBasic).fill(0);
      for (var i2 = 0; i2 < rows.length; i2++) {
        for (var a = 0; a < nBasic; a++) {
          XtWy[a] += Xk[i2][a] * w[i2] * rows[i2].yi;
          for (var b = 0; b < nBasic; b++) {
            XtWX[a][b] += Xk[i2][a] * w[i2] * Xk[i2][b];
          }
        }
      }
      var XtWXinv;
      try { XtWXinv = inverse(XtWX); } catch (e) {
        if (whyNotOut) whyNotOut[k] = "the rows reporting this outcome do not connect every treatment";
        taus.push(0); continue;
      }
      // FE network effects d̂ = (X'WX)⁻¹ X'Wy.
      var dhat = new Array(nBasic).fill(0);
      for (var a2 = 0; a2 < nBasic; a2++)
        for (var b2 = 0; b2 < nBasic; b2++) dhat[a2] += XtWXinv[a2][b2] * XtWy[b2];
      if (dhatOut) dhatOut[k] = dhat;
      // Q about the fitted network effects.
      var Q = 0;
      for (var i3 = 0; i3 < rows.length; i3++) {
        var fitv = 0;
        for (var c = 0; c < nBasic; c++) fitv += Xk[i3][c] * dhat[c];
        var e = rows[i3].yi - fitv;
        Q += w[i3] * e * e;
      }
      // With R = I - X(X'WX)^-1 X'W, R'WR = W - WX(X'WX)^-1 X'W.
      // Its trace is sum_ij w_i R_ij^2: positive terms, avoiding subtraction
      // of nearly equal traces and an arbitrary cutoff relative to tr(W).
      var Xi = zeros(rows.length, nBasic), denom = 0;
      for (var i4 = 0; i4 < rows.length; i4++)
        for (var a3 = 0; a3 < nBasic; a3++)
          for (var b3 = 0; b3 < nBasic; b3++) Xi[i4][a3] += Xk[i4][b3] * XtWXinv[b3][a3];
      for (var i5 = 0; i5 < rows.length; i5++) {
        for (var j = 0; j < rows.length; j++) {
          var h = 0;
          for (var c2 = 0; c2 < nBasic; c2++) h += Xi[i5][c2] * Xk[j][c2];
          var residual = (i5 === j ? 1 : 0) - h * w[j];
          denom += w[i5] * residual * residual;
        }
      }
      if (!(denom > 0) || !isFinite(denom) || !isFinite(Q)) {
        throw new Error("Outcome " + (k + 1) + ": heterogeneity could not be calculated at this numerical scale.");
      }
      taus.push(Math.sqrt(Math.max(0, (Q - df) / denom)));
    }
    return taus;
  }

  // ---- Main fit: contrast-based multi-outcome NMA ----------------------
  //
  // Input shape:
  //   studies: [
  //     { id, contrasts: [  // each contrast is a treatment pair
  //         { trtA, trtB, outcomes: [ {yi, sei}, {yi, sei}, ... K entries ] },
  //         ...
  //       ]
  //     },
  //     ...
  //   ]
  //   treatments: ordered array of treatment labels (first = reference)
  //   opts.rhoWithin: accepted but NOT used. The sampling covariance between
  //                    outcomes (and between the rows of a multi-arm trial) is
  //                    taken as 0; only the sampling variances enter Σ.
  //
  // We construct the design matrix X (n_rows × p) for basic-parameter
  // contrasts and apply the multi-outcome random-effects Σ via the
  // Kronecker structure, then solve the GLS system. Σ_RE^outcomes is
  // estimated by per-outcome DL + uncentred correlation of the residuals
  // (a closed-form approximation; for full REML use the K-variate path
  // in shared/multi-outcome-ma.js applied to the contrast residuals).

  // A study's rows get the shared-arm structure (G_arm: 1 on the diagonal, 1/2 off), which holds only
  // for rows that all share the first-listed arm (A-B, A-C, ...). netmeta takes every pairwise row of a
  // multi-arm study and refuses rows whose effects do not add up ("inconsistent treatment estimates",
  // tol.multiarm 0.001) or a row set that is not all pairs ("wrong number of comparisons"). Same here:
  // a complete consistent set is cut to the rows against one shared arm (the first-listed arm that has
  // rows for every outcome the other rows report; noted), anything else
  // that is not a shared-arm set is refused, naming the study.
  var TOL_MULTIARM = 0.001;
  function _sharedArmRows(s, K, notes) {
    var cs = s.contrasts || [];
    for (var i0 = 0; i0 < cs.length; i0++) {
      if (cs[i0].trtA === cs[i0].trtB) return { error: "Study " + s.id + ": a row compares " + cs[i0].trtA + " with itself." };
    }
    if (cs.length < 2) return { contrasts: cs };
    var arms = [], seen = Object.create(null), pairs = Object.create(null);
    for (var i = 0; i < cs.length; i++) {
      var a = cs[i].trtA, b = cs[i].trtB;
      [a, b].forEach(function (t) { if (!seen[t]) { seen[t] = 1; arms.push(t); } });
      var key = a < b ? a + "\u0000" + b : b + "\u0000" + a;
      if (pairs[key]) return { error: "Study " + s.id + ": the comparison " + a + " vs " + b + " is given twice." };
      pairs[key] = cs[i];
    }
    var hubArm = cs[0].trtA, c = arms.length;
    var isHub = cs.every(function (r) { return r.trtA === hubArm; }) && cs.length === c - 1;
    if (isHub) return { contrasts: cs };
    var EPS = 1e-12;
    // Least-squares fit of arm effects to the rows given for one outcome (netmeta: TE - B ginv(B) TE).
    // Normal equations with the rows' Laplacian; a zero pivot (an arm fixed by the others or absent) is set to 0.
    function residuals(rowsK, kk) {
      var ix = Object.create(null), n = 0;
      rowsK.forEach(function (r) { [r.trtA, r.trtB].forEach(function (t) { if (!(t in ix)) ix[t] = n++; }); });
      var L = [], bv = [], i2, j2;
      for (i2 = 0; i2 < n; i2++) { L.push(new Array(n).fill(0)); bv.push(0); }
      rowsK.forEach(function (r) {
        var a = ix[r.trtA], b = ix[r.trtB], y = r.outcomes[kk].yi;
        L[a][a] += 1; L[b][b] += 1; L[a][b] -= 1; L[b][a] -= 1; bv[b] += y; bv[a] -= y;
      });
      var piv = [];
      for (var col = 0, row = 0; col < n && row < n; col++) {
        var best = row;
        for (i2 = row + 1; i2 < n; i2++) if (Math.abs(L[i2][col]) > Math.abs(L[best][col])) best = i2;
        if (Math.abs(L[best][col]) < 1e-10) continue;
        var tmp = L[row]; L[row] = L[best]; L[best] = tmp; var tb = bv[row]; bv[row] = bv[best]; bv[best] = tb;
        for (i2 = 0; i2 < n; i2++) if (i2 !== row) {
          var fct = L[i2][col] / L[row][col];
          if (fct) { for (j2 = col; j2 < n; j2++) L[i2][j2] -= fct * L[row][j2]; bv[i2] -= fct * bv[row]; }
        }
        piv.push([row, col]); row++;
      }
      var th = new Array(n).fill(0);
      piv.forEach(function (pc) { th[pc[1]] = bv[pc[0]] / L[pc[0]][pc[1]]; });
      return rowsK.map(function (r) { return r.outcomes[kk].yi - (th[ix[r.trtB]] - th[ix[r.trtA]]); });
    }
    function has(r, k) { var o = r.outcomes[k]; return !!(o && isFinite(o.yi)); }
    function inconsistent(rq, kk, res) {
      return { error: "Study " + s.id + ", outcome " + (kk + 1) + ": the pairwise effects do not add up (inconsistent treatment estimates): " +
        rq.trtA + " vs " + rq.trtB + " is " + rq.outcomes[kk].yi + ", " + (+res.toFixed(6)) + " away from the fit of the study's rows (netmeta tolerance " + TOL_MULTIARM + "). Check the data." };
    }
    // An outcome missing on some rows: netmeta reads each outcome's network on its own, so each outcome's
    // rows are judged on their own here too. For each outcome the rows that report it must be a shared-arm
    // set (one first-listed arm) or all pairs of the arms they cover (checked to add up, then cut to the
    // rows against the first-listed of those arms, the others left out for that outcome only). The rows
    // need not share an arm across outcomes: fit() gives every pair of rows in a study the general
    // multi-arm covariance.
    function perOutcome() {
      var use = cs.map(function (r) { return r.outcomes.slice(); }), left = [];
      for (var k = 0; k < K; k++) {
        var idx = [], armsK = [];
        cs.forEach(function (r, j) {
          if (!has(r, k)) return;
          idx.push(j);
          [r.trtA, r.trtB].forEach(function (t) { if (armsK.indexOf(t) < 0) armsK.push(t); });
        });
        var nk = idx.length, mk = armsK.length;
        if (nk < 2) continue;
        var a0 = cs[idx[0]].trtA;
        if (nk === mk - 1 && idx.every(function (j) { return cs[j].trtA === a0; })) continue;
        if (nk !== mk * (mk - 1) / 2) {
          return { error: "Study " + s.id + ", outcome " + (k + 1) + ": " + nk + " rows for " + mk + " arms (" + armsK.join(", ") + "). For each outcome give either the " +
            (mk - 1) + " rows against one first-listed arm, or all " + (mk * (mk - 1) / 2) + " pairwise rows." };
        }
        var rowsK = idx.map(function (j) { return cs[j]; }), resK = residuals(rowsK, k);
        for (var q = 0; q < nk; q++) if (Math.abs(resK[q]) > TOL_MULTIARM + EPS) return inconsistent(rowsK[q], k, resK[q]);
        var h = armsK[0];
        idx.forEach(function (j) {
          var r = cs[j];
          if (r.trtA !== h && r.trtB !== h) { use[j][k] = { yi: NaN, sei: NaN }; left.push(r.trtA + " vs " + r.trtB + " (outcome " + (k + 1) + ")"); }
        });
      }
      var out = [];
      cs.forEach(function (r, j) { if (use[j].some(function (o) { return o && isFinite(o.yi); })) out.push({ trtA: r.trtA, trtB: r.trtB, outcomes: use[j] }); });
      if (left.length) notes.push("Study " + s.id + ": outcomes are given on different rows, so each outcome uses its own rows; " + left.join(", ") +
        " left out (the rows against the outcome's first-listed arm add up to it; its SE is not used).");
      return { contrasts: out };
    }
    if (cs.length !== c * (c - 1) / 2) return perOutcome();
    // Complete set: effect of t against arm h, per outcome (row value is trtB minus trtA).
    function vsArm(h, t, k) {
      if (t === h) return 0;
      var key = h < t ? h + "\u0000" + t : t + "\u0000" + h;
      var r = pairs[key], o = r.outcomes[k];
      if (!o || !isFinite(o.yi)) return NaN;
      return r.trtB === t ? o.yi : -o.yi;
    }
    // The shared arm: the first arm (in the order given) that has, for each outcome, a row to both arms of
    // every other row given for that outcome. An arm without an outcome (or missing a row) cannot carry it.
    function usable(h) {
      return cs.every(function (r) {
        if (r.trtA === h || r.trtB === h) return true;
        for (var k = 0; k < K; k++) {
          var o = r.outcomes[k];
          if (o && isFinite(o.yi) && !(isFinite(vsArm(h, r.trtA, k)) && isFinite(vsArm(h, r.trtB, k)))) return false;
        }
        return true;
      });
    }
    hubArm = null;
    for (var ai = 0; ai < arms.length && hubArm === null; ai++) if (usable(arms[ai])) hubArm = arms[ai];
    function vsHub(t, k) { return vsArm(hubArm, t, k); }
    // netmeta (chkmultiarm) checks the residuals of the rows' least-squares fit, TE - B ginv(B) TE, against
    // tol.multiarm. For a complete set of pairwise rows the fitted arm effect is the sum of its signed row
    // effects over the number of arms. Used for each outcome where all rows are given.
    for (var kk = 0; kk < K; kk++) {
      var rowsK = cs.filter(function (r) { return r.outcomes[kk] && isFinite(r.outcomes[kk].yi); });
      if (rowsK.length < 2) continue;
      var resK = residuals(rowsK, kk);
      for (var q = 0; q < rowsK.length; q++) {
        var rq = rowsK[q], res = resK[q];
        if (Math.abs(res) > TOL_MULTIARM + EPS) return inconsistent(rq, kk, res);
      }
    }
    // No one arm carries every outcome: judge and cut each outcome's rows on their own.
    if (hubArm === null) return perOutcome();
    var kept = [], dropped = [];
    for (var j = 0; j < cs.length; j++) {
      var r = cs[j], other;
      if (r.trtA === hubArm || r.trtB === hubArm) {
        if (r.trtA === hubArm) kept.push(r);
        else {   // written t-hub: turn it round so it is hub-t
          kept.push({ trtA: hubArm, trtB: r.trtA, outcomes: r.outcomes.map(function (o) { return o ? { yi: -o.yi, sei: o.sei } : o; }) });
        }
        continue;
      }
      for (var k = 0; k < K; k++) {
        var o = r.outcomes[k];
        if (!o || !isFinite(o.yi)) continue;
        var implied = vsHub(r.trtB, k) - vsHub(r.trtA, k);
        if (!isFinite(implied)) {
          return { error: "Study " + s.id + ", outcome " + (k + 1) + ": " + r.trtA + " vs " + r.trtB + " is given but a row against " + hubArm + " is missing, so it cannot be checked or used." };
        }
      }
      dropped.push(r.trtA + " vs " + r.trtB);
    }
    notes.push("Study " + s.id + ": all pairwise rows were given; they add up, so the rows against " + hubArm +
      " are used and " + dropped.join(", ") + " is left out (it repeats them; its SE is not used).");
    return { contrasts: kept };
  }

  function fit(studies, treatments, opts) {
    opts = opts || {};
    var K = (opts.K | 0) || 2;
    var rhoWithin = isFinite(opts.rhoWithin) ? opts.rhoWithin : 0;
    if (!Array.isArray(treatments) || treatments.length < 2) {
      throw new Error("Need at least 2 treatments in the network");
    }
    var refIdx = 0;
    var trtIndex = Object.create(null);
    for (var t = 0; t < treatments.length; t++) trtIndex[treatments[t]] = t;
    var nBasic = treatments.length - 1;

    var notes = [], checked = [];
    for (var si = 0; si < studies.length; si++) {
      var sr = _sharedArmRows(studies[si], K, notes);
      if (sr.error) return { ok: false, error: sr.error };
      checked.push({ id: studies[si].id, contrasts: sr.contrasts });
    }
    studies = checked;

    // Flatten contrasts into a row list across all studies; track which
    // (study, contrast) each row comes from so we can apply multi-arm
    // covariance correctly.
    var rows = [];           // each row: { studyId, contrastIdx, trtA, trtB, outcomes: [{yi, sei}] }
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      for (var ci = 0; ci < (s.contrasts || []).length; ci++) {
        var c = s.contrasts[ci];
        rows.push({
          studyId: s.id, contrastIdx: ci,
          trtA: c.trtA, trtB: c.trtB,
          outcomes: c.outcomes,
        });
      }
    }
    if (!rows.length) throw new Error("No contrast rows in input");

    // Rows of one study for the same contrast that give different outcomes ("S1, A, B, 0.2, 0.1, NA, NA" and
    // "S1, A, B, NA, NA, 0.4, 0.2", which main read as one record) are merged before the arm check below; B, A is the
    // same contrast as A, B with the sign changed. An outcome given twice for one contrast is the same data counted
    // twice: refused.
    // No row is turned to a canonical direction here: the merge is direction-free (the key is the unordered pair, the
    // sign is taken relative to the first row kept), and the between-outcome correlation below is the uncentred form,
    // which a row entered the other way round leaves unchanged.
    var merged = [], byContrast = Object.create(null);
    for (var mi = 0; mi < rows.length; mi++) {
      var mr = rows[mi], mkey = JSON.stringify([mr.studyId, [mr.trtA, mr.trtB].sort()]), into = byContrast[mkey];
      if (!into) {
        into = byContrast[mkey] = { studyId: mr.studyId, contrastIdx: mr.contrastIdx, trtA: mr.trtA, trtB: mr.trtB,
          outcomes: (mr.outcomes || []).map(function (o) { return o ? { yi: o.yi, sei: o.sei } : o; }) };
        merged.push(into);
        continue;
      }
      var sign = mr.trtA === into.trtA ? 1 : -1;
      for (var mk = 0; mk < K; mk++) {
        var mo = mr.outcomes && mr.outcomes[mk];
        if (!mo || !isFinite(mo.yi)) continue;
        if (into.outcomes[mk] && isFinite(into.outcomes[mk].yi)) {
          return { ok: false, error: "Nothing was calculated. Study " + mr.studyId + " gives outcome " + (mk + 1) + " for " +
            into.trtA + " vs " + into.trtB + " more than once, so the same data would be counted twice." };
        }
        into.outcomes[mk] = { yi: sign * mo.yi, sei: mo.sei };
      }
    }
    rows = merged;

    // The between-study block below gives every pair of rows of one study
    // +τ²/2, which is right only when all its rows start from one shared arm
    // (A-B, A-C, ...: k arms as k-1 rows). Rows that share one arm in another
    // position (B-A, C-A; or a chain A-B, B-C, which shares B) are turned so the
    // shared arm comes first, with the effects' signs changed: the same data, now
    // with the right covariance. All pairs (A-B, A-C, B-C) repeat the same data,
    // and rows with no single common arm cannot be described this way: both are
    // refused rather than fitted with the wrong covariance.
    var armsByStudy = Object.create(null), studyOrder = [];
    for (var ri = 0; ri < rows.length; ri++) {
      var sr = rows[ri];
      if (!armsByStudy[sr.studyId]) { armsByStudy[sr.studyId] = []; studyOrder.push(sr.studyId); }
      armsByStudy[sr.studyId].push(sr);
    }
    for (var so = 0; so < studyOrder.length; so++) {
      var srows = armsByStudy[studyOrder[so]];
      if (srows.length < 2) continue;
      var arms = Object.create(null), nArms = 0;
      srows.forEach(function (r) {
        if (!arms[r.trtA]) { arms[r.trtA] = 1; nArms++; }
        if (!arms[r.trtB]) { arms[r.trtB] = 1; nArms++; }
      });
      var how = " Enter a study with k arms as k−1 rows that all contain the same shared arm (e.g. A, B then A, C for arms A, B, C).";
      if (srows.length >= nArms) {
        return { ok: false, error: "Nothing was calculated. Study " + studyOrder[so] + " has " + srows.length +
          " rows for " + nArms + " arms, so the same data would be counted more than once." + how };
      }
      var hub = [srows[0].trtA, srows[0].trtB].filter(function (a) {
        return srows.every(function (r) { return r.trtA === a || r.trtB === a; });
      })[0];
      if (hub === undefined) {
        return { ok: false, error: "Nothing was calculated. The rows of study " + studyOrder[so] + " do not share one arm (" +
          srows.map(function (r) { return r.trtA + "-" + r.trtB; }).join(", ") + ")." + how };
      }
      srows.forEach(function (r) {
        if (r.trtA === hub) return;
        r.trtB = r.trtA; r.trtA = hub;
        r.outcomes = r.outcomes.map(function (o) { return o ? { yi: -o.yi, sei: o.sei } : o; });
      });
    }

    // Per-outcome row-pool for τ² seed.
    var perOutcomeRows = [];
    for (var k = 0; k < K; k++) {
      perOutcomeRows.push(rows.filter(function (r) {
        return r.outcomes[k] && isFinite(r.outcomes[k].yi);
      }).map(function (r) {
        return { yi: r.outcomes[k].yi, vi: r.outcomes[k].sei * r.outcomes[k].sei,
                 iA: trtIndex[r.trtA], iB: trtIndex[r.trtB] };
      }));
    }
    var feDhat = [];
    var tauWhyNot = [];
    var seedTaus = _tau2_DL_perOutcome(perOutcomeRows, nBasic, feDhat, tauWhyNot);
    // residual of a row about outcome k's FE network fit (y − X d̂); the RAW y
    // also carries the between-contrast mean differences (A-B vs A-C), which
    // are not between-study correlation (lane audit6: raw 0.285 vs residual
    // −0.926 = R cor(resid about netmeta common fit)).
    function resid(r, k) {
      var d = feDhat[k], iA = trtIndex[r.trtA], iB = trtIndex[r.trtB], f = 0;
      if (d) { if (iA > 0) f -= d[iA - 1]; if (iB > 0) f += d[iB - 1]; }
      return r.outcomes[k].yi - f;
    }

    // Seed Σ_RE^outcomes as diag(τ²_k) + off-diag from the uncentred correlation
    // of per-row residuals (rough but good enough for non-iterative).
    var SigmaOut = zeros(K, K), rhoM = zeros(K, K), corrNotEstimated = [];
    for (var k2 = 0; k2 < K; k2++) SigmaOut[k2][k2] = seedTaus[k2] * seedTaus[k2];
    for (var k3 = 0; k3 < K; k3++) {
      for (var k4 = k3 + 1; k4 < K; k4++) {
        // UNCENTRED correlation of per-row RESIDUAL pairs (about each outcome's
        // FE network fit) where both outcomes observed:
        //   r = sum(e1*e2) / sqrt(sum(e1^2) * sum(e2^2)).
        // The residuals have mean zero under the model, so no sample mean is
        // subtracted. Entering a row the other way round negates both of its
        // residuals and leaves every product unchanged; a centred (Pearson) r
        // subtracts a mean that does change, so it depended on the direction
        // rows were typed in, the reference and the treatment names (PR 904).
        var paired = rows.filter(function (r) {
          return r.outcomes[k3] && r.outcomes[k4]
                 && isFinite(r.outcomes[k3].yi) && isFinite(r.outcomes[k4].yi);
        });
        if (paired.length < 3) {
          // Too few rows report both outcomes to estimate their correlation: 0 is used. It matters only when both
          // between-study SDs are above 0; say so then (it used to be printed as an estimated covariance of 0.0000).
          if (seedTaus[k3] > 0 && seedTaus[k4] > 0) corrNotEstimated.push([k3, k4, paired.length]);
          SigmaOut[k3][k4] = 0; SigmaOut[k4][k3] = 0; continue;
        }
        var num = 0, dx = 0, dy = 0;
        for (var p2 = 0; p2 < paired.length; p2++) {
          var rx = resid(paired[p2], k3), ry = resid(paired[p2], k4);
          num += rx * ry; dx += rx * rx; dy += ry * ry;
        }
        var rho = (dx > 0 && dy > 0) ? num / Math.sqrt(dx * dy) : 0;
        if (rho > 0.99) rho = 0.99; if (rho < -0.99) rho = -0.99;
        rhoM[k3][k4] = rhoM[k4][k3] = rho;
        SigmaOut[k3][k4] = rho * seedTaus[k3] * seedTaus[k4];
        SigmaOut[k4][k3] = SigmaOut[k3][k4];
      }
    }
    // Each correlation above uses only the rows reporting both outcomes, so with outcomes missing the K x K matrix
    // need not be a correlation matrix (not positive semidefinite); GLS would then give negative variances. Among the
    // outcomes with tau > 0 (a zero tau makes its correlations irrelevant), a matrix with a negative eigenvalue is
    // replaced by the nearest correlation matrix (Higham 2002, as R Matrix::nearPD(corr = TRUE)), with a warning.
    var warnings = [];
    // A between-study SD that cannot be estimated is not a between-study SD of 0. With no replication (as many
    // contrast rows as treatment effects, or fewer) the generalised DerSimonian-Laird estimate is undefined; the fit
    // goes on with 0, which makes that outcome's results common-effect results, and it used to be shown as
    // "tau = 0.000" without a word. netmeta prints tau^2 = NA for such a network.
    var tauEstimable = seedTaus.map(function (_, kq) { return !tauWhyNot[kq]; });
    for (var kw = 0; kw < K; kw++) if (!tauEstimable[kw]) {
      warnings.push("Outcome " + (kw + 1) + ": the between-study SD (τ) cannot be estimated (" + tauWhyNot[kw] +
        "). It was taken as 0, so the results for this outcome are common-effect results: their SEs and CIs allow for no heterogeneity.");
    }
    corrNotEstimated.forEach(function (c) {
      warnings.push("Outcomes " + (c[0] + 1) + " and " + (c[1] + 1) + ": their between-study correlation was not estimated (" + c[2] +
        " contrast row" + (c[2] === 1 ? " reports" : "s report") + " both; 3 are needed) and was taken as 0.");
    });
    var live = []; for (var kl = 0; kl < K; kl++) if (seedTaus[kl] > 0) live.push(kl);
    if (live.length > 1) {
      var Rl = live.map(function (a) { return live.map(function (b) { return a === b ? 1 : rhoM[a][b]; }); });
      var minEv = symEigen(Rl).values[live.length - 1];
      if (minEv < 0) {
        var nc = nearCorr(Rl);
        if (!nc.mat || !nc.converged)
          return { ok: false, error: "Nothing was calculated. The between-outcome correlations, each estimated from the studies that report both outcomes, do not form a valid correlation matrix (smallest eigenvalue " + minEv.toFixed(4) + "), and the nearest valid one could not be found." };
        var maxChange = 0;
        for (var la = 0; la < live.length; la++) for (var lb = 0; lb < live.length; lb++) {
          var ka = live[la], kb = live[lb];
          if (ka === kb) continue;
          maxChange = Math.max(maxChange, Math.abs(nc.mat[la][lb] - rhoM[ka][kb]));
          rhoM[ka][kb] = nc.mat[la][lb];
          SigmaOut[ka][kb] = nc.mat[la][lb] * seedTaus[ka] * seedTaus[kb];
        }
        warnings.push("The between-outcome correlations, each estimated from the studies that report both outcomes, did not form a valid correlation matrix (smallest eigenvalue " + minEv.toFixed(4) + "), so they were replaced by the nearest valid correlation matrix (Higham 2002, as R Matrix::nearPD with corr = TRUE). The largest change in a correlation was " + maxChange.toFixed(4) + ".");
      }
    }

    // Build the design matrix X (n_rows*K × p*K). For each row, the
    // contrast (trtB − trtA) → +1 at trtB-index, −1 at trtA-index;
    // expanded per outcome means a row in the stacked (row × outcome)
    // observation vector gets the same X-row repeated across outcomes
    // but with the parameter index shifted to that outcome's basic-
    // parameter block. (Each outcome has its own pooled effect vector.)
    var p = nBasic * K;
    var n = rows.length * K;
    var X = zeros(n, p);
    var y = new Array(n);
    var v = new Array(n);
    var missingRow = new Array(n).fill(false);
    for (var ri = 0; ri < rows.length; ri++) {
      var r = rows[ri];
      var iA = trtIndex[r.trtA], iB = trtIndex[r.trtB];
      for (var ko = 0; ko < K; ko++) {
        var row = ri * K + ko;
        if (r.outcomes[ko] && isFinite(r.outcomes[ko].yi)) {
          y[row] = r.outcomes[ko].yi;
          v[row] = r.outcomes[ko].sei * r.outcomes[ko].sei;
          // Basic parameters for outcome ko occupy columns ko*nBasic .. (ko+1)*nBasic.
          var baseCol = ko * nBasic;
          if (iA > 0) X[row][baseCol + (iA - 1)] = -1;
          if (iB > 0) X[row][baseCol + (iB - 1)] = +1;
        } else {
          y[row] = 0; v[row] = 1; missingRow[row] = true;   // not observed: removed from the fit below
        }
      }
    }

    // Build the n×n Σ block-diagonal over studies. For a study with k
    // contrast rows × K outcomes, the local block uses Kronecker
    // (G_arm ⊗ Σ_RE^outcomes) for between-study + diag(v) for within.
    var Sigma = zeros(n, n);
    // Within-study sampling variance on the diagonal.
    for (var i2 = 0; i2 < n; i2++) Sigma[i2][i2] = v[i2];
    // Add the multi-arm × multi-outcome RE blocks (per study).
    var rowsByStudy = Object.create(null);
    for (var ri2 = 0; ri2 < rows.length; ri2++) {
      var sid = rows[ri2].studyId;
      if (!rowsByStudy[sid]) rowsByStudy[sid] = [];
      rowsByStudy[sid].push(ri2);
    }
    for (var sid2 in rowsByStudy) {
      var rowIdx = rowsByStudy[sid2];
      // G between two rows of a study (contrasts a1->b1 and a2->b2 of arm-level random effects):
      // ([a1=a2] + [b1=b2] - [a1=b2] - [b1=a2]) / 2. Rows sharing their first arm give 1/2 (the shared-arm
      // G_arm of buildStudySigma) and 1 on the diagonal; rows that do not share it (A-B with B-C, as when
      // outcomes are given on different rows) get the right sign: -1/2.
      for (var a = 0; a < rowIdx.length; a++) {
        for (var b = 0; b < rowIdx.length; b++) {
          var ra = rows[rowIdx[a]], rb = rows[rowIdx[b]];
          var g = ((ra.trtA === rb.trtA) + (ra.trtB === rb.trtB) - (ra.trtA === rb.trtB) - (ra.trtB === rb.trtA)) / 2;
          if (!g) continue;
          for (var o = 0; o < K; o++) {
            for (var op = 0; op < K; op++) {
              Sigma[rowIdx[a] * K + o][rowIdx[b] * K + op] += g * SigmaOut[o][op];
            }
          }
        }
      }
    }

    // An outcome a row does not report is not an observation: its (row, outcome) entry is removed from y, X and Σ.
    // It used to stay in the fit as y = 0 with variance 1e10, which only approximates removal and fails outright
    // when the real variances are themselves large (effects of order 1e6 have variances near 1e10: the placeholder
    // then counted as data and pulled every estimate towards 0).
    var keep = [];
    for (var kq = 0; kq < n; kq++) if (!missingRow[kq]) keep.push(kq);
    if (keep.length < n) {
      X = keep.map(function (a) { return X[a]; });
      y = keep.map(function (a) { return y[a]; });
      Sigma = keep.map(function (a) { return keep.map(function (b) { return Sigma[a][b]; }); });
      n = keep.length;
    }

    // Solve GLS: β̂ = (X' Σ⁻¹ X)⁻¹ X' Σ⁻¹ y, cov(β̂) = (X' Σ⁻¹ X)⁻¹.
    var SigInv = inverse(Sigma);
    var XtSi = zeros(p, n);
    for (var i3 = 0; i3 < p; i3++) for (var j3 = 0; j3 < n; j3++) {
      var s = 0;
      for (var kk = 0; kk < n; kk++) s += X[kk][i3] * SigInv[kk][j3];
      XtSi[i3][j3] = s;
    }
    var XtSiX = zeros(p, p);
    for (var i4 = 0; i4 < p; i4++) for (var j4 = 0; j4 < p; j4++) {
      var s2 = 0;
      for (var k5 = 0; k5 < n; k5++) s2 += XtSi[i4][k5] * X[k5][j4];
      XtSiX[i4][j4] = s2;
    }
    var XtSiy = new Array(p).fill(0);
    for (var i5 = 0; i5 < p; i5++) for (var k6 = 0; k6 < n; k6++) XtSiy[i5] += XtSi[i5][k6] * y[k6];
    var cov;
    try { cov = inverse(XtSiX); } catch (e) {
      return { ok: false, error: "X'Σ⁻¹X singular — network may be disconnected or design rank-deficient" };
    }
    var beta = new Array(p).fill(0);
    for (var i6 = 0; i6 < p; i6++) for (var j6 = 0; j6 < p; j6++) beta[i6] += cov[i6][j6] * XtSiy[j6];

    // Repackage as effects[outcome][treatment] arrays.
    var Z975 = 1.959963984540054;
    var effects = [];
    for (var ko2 = 0; ko2 < K; ko2++) {
      var base = ko2 * nBasic;
      var perTreat = Object.create(null);   // a treatment named "__proto__" must be a key, not the prototype
      perTreat[treatments[0]] = { estimate: 0, se: 0, ci_lo: 0, ci_hi: 0 };
      for (var t2 = 1; t2 < treatments.length; t2++) {
        var b = beta[base + (t2 - 1)], vb = cov[base + (t2 - 1)][base + (t2 - 1)];
        // A variance of zero or less (or not finite) is a numerical failure, not a precise estimate: refuse it,
        // never clamp it to 0 (that showed SE 0.0000 and a zero-width CI with ok:true).
        if (!(vb > 0) || !isFinite(vb) || !isFinite(b))
          return { ok: false, error: "Nothing was calculated. The fit gave " + treatments[t2] + " vs " + treatments[0] + ", outcome " + (ko2 + 1) + ", a variance of " + (isFinite(vb) ? vb.toPrecision(4) : String(vb)) + ", which is not a valid variance, so no standard error or confidence interval can be given." };
        var se = Math.sqrt(vb);
        perTreat[treatments[t2]] = {
          estimate: b, se: se,
          ci_lo: b - Z975 * se, ci_hi: b + Z975 * se,
        };
      }
      effects.push(perTreat);
    }

    return {
      ok: true, K: K,
      treatments: treatments, reference: treatments[0],
      beta: beta, cov: cov,
      effects: effects,
      Sigma_RE_outcomes: SigmaOut,
      warnings: warnings,
      taus: seedTaus,
      tauEstimable: tauEstimable,
      corrNotEstimated: corrNotEstimated.map(function (c) { return [c[0], c[1]]; }),
      n_contrasts: rows.length,
      n_studies: Object.keys(rowsByStudy).length,
      notes: notes,
    };
  }

  var api = {
    fit: fit,
    buildStudySigma: buildStudySigma,
    _tau2_DL_perOutcome: _tau2_DL_perOutcome,
    _nearCorr: nearCorr,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMultiOutcomeNMA = api;
})(typeof window !== "undefined" ? window : globalThis);
