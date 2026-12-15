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
  function inverse(A) { var r = inverseAndDet(A); if (!r.inv) throw new Error("singular"); return r.inv; }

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

  // ---- DL τ² per outcome (about the fitted NMA consistency effects) -----
  //
  // Generalized (Jackson) DerSimonian-Laird: Q is measured about the FE
  // network fit d̂ (not a single grand mean), so between-treatment effect
  // differences are NOT counted as heterogeneity. df = n_rows − nBasic and
  // the denominator is tr(W) − tr((X'WX)⁻¹ X'W²X). On a zero-heterogeneity
  // star network this returns τ²≈0 (a plain grand-mean pool inflates it).

  function _tau2_DL_perOutcome(rowsPerOutcome, nBasic, dhatOut) {
    // rowsPerOutcome = [ [{yi, vi, iA, iB}, ...], ... ] (length K)
    // iA/iB = treatment indices (0 = reference); design column = idx−1.
    // dhatOut (optional array): receives each outcome's FE network effects d̂
    // (null when not estimable) so callers can form residuals y − X d̂.
    var taus = [];
    for (var k = 0; k < rowsPerOutcome.length; k++) {
      var rows = rowsPerOutcome[k];
      var df = rows.length - nBasic;
      if (dhatOut) dhatOut[k] = null;
      if (rows.length < 2 || df < 1) { taus.push(0); continue; }
      // Per-outcome NMA design (n_rows × nBasic) and FE weights W = diag(1/vi).
      var Xk = zeros(rows.length, nBasic);
      var w = new Array(rows.length);
      for (var i = 0; i < rows.length; i++) {
        w[i] = 1 / rows[i].vi;
        if (rows[i].iA > 0) Xk[i][rows[i].iA - 1] = -1;
        if (rows[i].iB > 0) Xk[i][rows[i].iB - 1] = +1;
      }
      // X'WX, X'Wy, X'W²X and tr(W).
      var XtWX = zeros(nBasic, nBasic);
      var XtW2X = zeros(nBasic, nBasic);
      var XtWy = new Array(nBasic).fill(0);
      var trW = 0;
      for (var i2 = 0; i2 < rows.length; i2++) {
        trW += w[i2];
        for (var a = 0; a < nBasic; a++) {
          XtWy[a] += Xk[i2][a] * w[i2] * rows[i2].yi;
          for (var b = 0; b < nBasic; b++) {
            XtWX[a][b] += Xk[i2][a] * w[i2] * Xk[i2][b];
            XtW2X[a][b] += Xk[i2][a] * w[i2] * w[i2] * Xk[i2][b];
          }
        }
      }
      var XtWXinv;
      try { XtWXinv = inverse(XtWX); } catch (e) { taus.push(0); continue; }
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
      // Denominator: tr(W) − tr((X'WX)⁻¹ X'W²X).
      var trTerm = 0;
      for (var a3 = 0; a3 < nBasic; a3++)
        for (var b3 = 0; b3 < nBasic; b3++) trTerm += XtWXinv[a3][b3] * XtW2X[b3][a3];
      var denom = trW - trTerm;
      taus.push(Math.sqrt(denom > 1e-12 ? Math.max(0, (Q - df) / denom) : 0));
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
  //   opts.rhoWithin: scalar within-arm-within-study correlation across
  //                    outcomes (default 0; used when sampling cov is not
  //                    supplied for the contrast)
  //
  // We construct the design matrix X (n_rows × p) for basic-parameter
  // contrasts and apply the multi-outcome random-effects Σ via the
  // Kronecker structure, then solve the GLS system. Σ_RE^outcomes is
  // estimated by per-outcome DL + sample correlation of the residuals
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
    var seedTaus = _tau2_DL_perOutcome(perOutcomeRows, nBasic, feDhat);
    // residual of a row about outcome k's FE network fit (y − X d̂); the RAW y
    // also carries the between-contrast mean differences (A-B vs A-C), which
    // are not between-study correlation (lane audit6: raw 0.285 vs residual
    // −0.926 = R cor(resid about netmeta common fit)).
    function resid(r, k) {
      var d = feDhat[k], iA = trtIndex[r.trtA], iB = trtIndex[r.trtB], f = 0;
      if (d) { if (iA > 0) f -= d[iA - 1]; if (iB > 0) f += d[iB - 1]; }
      return r.outcomes[k].yi - f;
    }

    // Seed Σ_RE^outcomes as diag(τ²_k) + off-diag from sample correlation
    // of per-row residuals (rough but good enough for non-iterative).
    var SigmaOut = zeros(K, K);
    for (var k2 = 0; k2 < K; k2++) SigmaOut[k2][k2] = seedTaus[k2] * seedTaus[k2];
    for (var k3 = 0; k3 < K; k3++) {
      for (var k4 = k3 + 1; k4 < K; k4++) {
        // Pearson r of per-row RESIDUAL pairs (about each outcome's FE network
        // fit) where both outcomes observed.
        var paired = rows.filter(function (r) {
          return r.outcomes[k3] && r.outcomes[k4]
                 && isFinite(r.outcomes[k3].yi) && isFinite(r.outcomes[k4].yi);
        });
        if (paired.length < 3) { SigmaOut[k3][k4] = 0; SigmaOut[k4][k3] = 0; continue; }
        var sx = 0, sy = 0;
        for (var p = 0; p < paired.length; p++) {
          sx += resid(paired[p], k3); sy += resid(paired[p], k4);
        }
        sx /= paired.length; sy /= paired.length;
        var num = 0, dx = 0, dy = 0;
        for (var p2 = 0; p2 < paired.length; p2++) {
          var rx = resid(paired[p2], k3) - sx;
          var ry = resid(paired[p2], k4) - sy;
          num += rx * ry; dx += rx * rx; dy += ry * ry;
        }
        var rho = (dx > 0 && dy > 0) ? num / Math.sqrt(dx * dy) : 0;
        if (rho > 0.99) rho = 0.99; if (rho < -0.99) rho = -0.99;
        SigmaOut[k3][k4] = rho * seedTaus[k3] * seedTaus[k4];
        SigmaOut[k4][k3] = SigmaOut[k3][k4];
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
          y[row] = 0; v[row] = 1e10;   // huge variance ⇒ row is effectively dropped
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
      var perTreat = {};
      perTreat[treatments[0]] = { estimate: 0, se: 0, ci_lo: 0, ci_hi: 0 };
      for (var t2 = 1; t2 < treatments.length; t2++) {
        var b = beta[base + (t2 - 1)];
        var se = Math.sqrt(Math.max(0, cov[base + (t2 - 1)][base + (t2 - 1)]));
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
      taus: seedTaus,
      n_contrasts: rows.length,
      n_studies: Object.keys(rowsByStudy).length,
      notes: notes,
    };
  }

  var api = {
    fit: fit,
    buildStudySigma: buildStudySigma,
    _tau2_DL_perOutcome: _tau2_DL_perOutcome,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMultiOutcomeNMA = api;
})(typeof window !== "undefined" ? window : globalThis);
