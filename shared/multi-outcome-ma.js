/* shared/multi-outcome-ma.js — multivariate (multi-outcome) meta-analysis.
 *
 * Bivariate and K-variate random-effects meta-analysis with REML estimation
 * of the between-study covariance Σ_RE. Pooling jointly across outcomes
 * borrows strength when outcomes are correlated, tightening CIs and
 * recovering pooled estimates for studies that report only a subset of
 * outcomes (the "borrowing-of-strength" effect).
 *
 * References:
 *   - Riley RD et al. 2008. "An alternative model for bivariate random-effects
 *     meta-analysis when the within-study correlations are unknown",
 *     Biostatistics 9(1):172-186. doi:10.1093/biostatistics/kxm023
 *   - Achana FA, Cooper NJ, Bujkiewicz S, Hubbard SJ, Kendrick D, Jones DR,
 *     Sutton AJ 2014. "Network meta-analysis of multiple outcome measures
 *     accounting for borrowing of information across outcomes",
 *     BMC Med Res Methodol 2014;14:92. doi:10.1186/1471-2288-14-92
 *   - Jackson D, Riley R, White IR 2011. "Multivariate meta-analysis:
 *     potential and promise", Stat Med 30(20):2481-2498.
 *
 * Input rows: one row per study, with an array y_i (length K) of outcome
 * effects, an array se_i of within-study SEs, and a K×K within-study
 * correlation matrix W_i. Missing outcomes are coded as NaN — the REML
 * likelihood properly conditions on the observed sub-vector.
 *
 * Currently implemented:
 *   - K = 2 (bivariate, closed-form REML iteration per Riley 2008)
 *   - K >= 3 (general K-variate, Newton-Raphson on profiled REML — slower
 *     but still fast in JS for K up to ~8 and k_studies up to ~200)
 *
 * Network multi-outcome synthesis (Achana 2014 sec. 3.2) is shared/multi-outcome-nma.js.
 * K >= 3 is checked against metafor::rma.mv(struct = "UN"):
 * hub/shared/tests/unit/multi-outcome-ma-kvariate-r-validation.*
 */
(function (global) {
  "use strict";

  // ---- Mini matrix utilities --------------------------------------------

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
  function transpose(A) {
    var n = A.length, m = A[0].length;
    var T = zeros(m, n);
    for (var i = 0; i < n; i++) for (var j = 0; j < m; j++) T[j][i] = A[i][j];
    return T;
  }
  function matMul(A, B) {
    var n = A.length, m = B[0].length, k = B.length;
    var C = zeros(n, m);
    for (var i = 0; i < n; i++) for (var j = 0; j < m; j++) {
      var s = 0;
      for (var t = 0; t < k; t++) s += A[i][t] * B[t][j];
      C[i][j] = s;
    }
    return C;
  }
  function matVec(A, v) {
    var n = A.length, m = v.length;
    var out = new Array(n);
    for (var i = 0; i < n; i++) {
      var s = 0;
      for (var j = 0; j < m; j++) s += A[i][j] * v[j];
      out[i] = s;
    }
    return out;
  }
  // Gauss-Jordan inverse + determinant (returns null if singular).
  //
  // Singularity is judged on the EQUILIBRATED matrix D A D with D = diag(1/sqrt|A_ii|), so
  // the decision is invariant to rescaling any row/column pair (i.e. to the units of each
  // outcome). An absolute threshold (1e-14, until 2026-11-15) called a well-conditioned
  // covariance singular once effects were in small units; a threshold relative to the
  // largest entry still rejected diag(1e10, 1e-6) when outcomes are in very different units.
  function inverseAndDet(A) {
    var n = A.length;
    var dsc = new Array(n);
    for (var q = 0; q < n; q++) {
      var aq = Math.abs(A[q][q]);
      if (!(aq > 0) || !isFinite(aq)) return _inverseAndDetRaw(A);
      dsc[q] = 1 / Math.sqrt(aq);
    }
    var As = A.map(function (row, a) { return row.map(function (v, b) { return v * dsc[a] * dsc[b]; }); });
    var r = _inverseAndDetRaw(As);
    if (!r.inv) return r;
    var det = r.det;
    for (var q2 = 0; q2 < n; q2++) det /= dsc[q2] * dsc[q2];
    return { inv: r.inv.map(function (row, a) { return row.map(function (v, b) { return v * dsc[a] * dsc[b]; }); }), det: det };
  }
  function _inverseAndDetRaw(A) {
    var n = A.length;
    var M = new Array(n);
    for (var i = 0; i < n; i++) M[i] = A[i].slice().concat(identity(n)[i]);
    var det = 1;
    var maxAbs = 0;
    for (var i0 = 0; i0 < n; i0++) for (var j0 = 0; j0 < n; j0++) maxAbs = Math.max(maxAbs, Math.abs(A[i0][j0]));
    if (!(maxAbs > 0) || !isFinite(maxAbs)) return { inv: null, det: 0 };
    var pivTol = 1e-14 * maxAbs;
    for (var c = 0; c < n; c++) {
      var pivRow = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pivRow][c])) pivRow = r;
      if (Math.abs(M[pivRow][c]) < pivTol) return { inv: null, det: 0 };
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

  // ---- Within-study covariance helpers ----------------------------------

  // Build the K×K within-study covariance V_i from per-outcome SEs and the
  // within-study correlation matrix W_i (default I when unspecified).
  function buildV(seVec, wMat) {
    var K = seVec.length;
    var V = zeros(K, K);
    for (var i = 0; i < K; i++) for (var j = 0; j < K; j++) {
      var wij = wMat ? wMat[i][j] : (i === j ? 1 : 0);
      V[i][j] = wij * seVec[i] * seVec[j];
    }
    return V;
  }

  // ---- Σ_RE parametrisation: K(K+1)/2 free parameters (Cholesky LDL') --

  function sigmaFromParams(K, params) {
    // params = K τ scales (τ_1..τ_K) + K(K-1)/2 correlations (ρ_12, ρ_13, …)
    // To guarantee PSD, we parametrise via an unconstrained K-vector of
    // log-scales then unconstrained partial correlations mapped to (-1, 1)
    // through tanh. For UI input we accept the explicit (τ_k, ρ_jk) form.
    var Sigma = zeros(K, K);
    var corrIdx = K;   // first K params are τ
    for (var i = 0; i < K; i++) Sigma[i][i] = params[i] * params[i];
    for (var i2 = 0; i2 < K; i2++) for (var j2 = i2 + 1; j2 < K; j2++) {
      var rho = params[corrIdx++];
      // clamp for numerical safety
      if (rho > 1) rho = 1;
      if (rho < -1) rho = -1;
      Sigma[i2][j2] = rho * params[i2] * params[j2];
      Sigma[j2][i2] = Sigma[i2][j2];
    }
    return Sigma;
  }

  // ---- REML log-likelihood ----------------------------------------------
  //
  // For multi-outcome random-effects MA the REML log-likelihood is
  //   -2 log L_R = Σ_i log |Σ_i| + Σ_i r_i' Σ_i^{-1} r_i
  //              + log |X' (⨁ Σ_i)^{-1} X|
  // where Σ_i = V_i + Σ_RE and r_i = y_i - μ. The marginal X here is just
  // an identity for the K-variate intercept-only model (we estimate one
  // pooled effect per outcome).
  //
  // Missing outcomes (NaN y_ik) collapse the row + column k from Σ_i and
  // V_i for that study (study contributes only its observed sub-vector).

  function _observedIndices(yi) {
    var idx = [];
    for (var k = 0; k < yi.length; k++) if (isFinite(yi[k])) idx.push(k);
    return idx;
  }
  function _subVector(v, idx) { return idx.map(function (k) { return v[k]; }); }
  function _subMatrix(M, idx) {
    return idx.map(function (a) { return idx.map(function (b) { return M[a][b]; }); });
  }

  // Per-outcome natural scale: the median observed within-study SE. Every search grid,
  // step and floor on a between-study SD tau_k is expressed in units of this, so the
  // fit is equivariant to the units of the effects (rescaling y and SE by c rescales
  // mu, se and tau by exactly c and leaves rho unchanged). Until 2026-11-15 the grids
  // and steps were absolute (tau grid 0..2.0, step 0.05 -> 1e-5), which broke the fit
  // when effects were expressed in units 1000x smaller.
  function _outcomeScales(studies, K) {
    var out = new Array(K);
    for (var k = 0; k < K; k++) {
      var se = [];
      for (var i = 0; i < studies.length; i++) {
        var s = studies[i];
        if (isFinite(s.y[k]) && s.V && isFinite(s.V[k][k]) && s.V[k][k] > 0) se.push(Math.sqrt(s.V[k][k]));
      }
      se.sort(function (a, b) { return a - b; });
      var m = se.length ? (se.length % 2 ? se[(se.length - 1) / 2] : 0.5 * (se[se.length / 2 - 1] + se[se.length / 2])) : NaN;
      out[k] = (m > 0 && isFinite(m)) ? m : 1;
    }
    return out;
  }
  // Express every outcome in units of its scale: y_k / sc_k, V_jk / (sc_j sc_k). The fit
  // runs entirely on these unit-free rows (grids, steps, floors and convergence
  // thresholds are then automatically relative) and is mapped back with _unstandardize.
  function _standardize(studies, sc) {
    return studies.map(function (s) {
      var K = sc.length, V = zeros(K, K);
      for (var a = 0; a < K; a++) for (var b = 0; b < K; b++) V[a][b] = s.V[a][b] / (sc[a] * sc[b]);
      var r = {}; for (var key in s) r[key] = s[key];
      r.y = s.y.map(function (v, k) { return v / sc[k]; });
      r.V = V;
      return r;
    });
  }
  function _scaleCov(M, sc) {
    return M.map(function (row, a) { return row.map(function (v, b) { return v * sc[a] * sc[b]; }); });
  }

  // Pairs [a, b] (a < b) of outcomes that no study reports together.
  function _unreportedPairs(studies, K) {
    var out = [];
    for (var a = 0; a < K; a++) for (var b = a + 1; b < K; b++) {
      var both = false;
      for (var i = 0; i < studies.length && !both; i++) both = isFinite(studies[i].y[a]) && isFinite(studies[i].y[b]);
      if (!both) out.push([a, b]);
    }
    return out;
  }

  function _replLogLik(studies, Sigma, mu) {
    // Returns -2 log L_R (lower is better).
    var K = mu.length;
    var nll = 0;
    var sumSigmaInv = zeros(K, K);
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      var idx = _observedIndices(s.y);
      if (!idx.length) continue;
      var yi_obs = _subVector(s.y, idx);
      var Vi_obs = _subMatrix(s.V, idx);
      var Sigma_obs = _subMatrix(Sigma, idx);
      var Sig_i = idx.map(function (_, a) {
        return idx.map(function (_, b) { return Vi_obs[a][b] + Sigma_obs[a][b]; });
      });
      var inv = inverseAndDet(Sig_i);
      if (!inv.inv || inv.det <= 0) return Infinity;
      var resid = idx.map(function (k, a) { return yi_obs[a] - mu[k]; });
      var quad = 0;
      for (var a2 = 0; a2 < idx.length; a2++)
        for (var b2 = 0; b2 < idx.length; b2++)
          quad += resid[a2] * inv.inv[a2][b2] * resid[b2];
      nll += Math.log(inv.det) + quad;
      // Add Σ⁻¹ contribution (only at observed outcomes) to sumSigmaInv
      for (var a3 = 0; a3 < idx.length; a3++)
        for (var b3 = 0; b3 < idx.length; b3++)
          sumSigmaInv[idx[a3]][idx[b3]] += inv.inv[a3][b3];
    }
    // REML correction: + log |X' (⊕ Σ_i)⁻¹ X| = log |sumSigmaInv|
    var det = inverseAndDet(sumSigmaInv).det;
    if (det <= 0) return Infinity;
    return nll + Math.log(det);
  }

  // ---- Estimate μ given Σ_RE (closed form) -----------------------------
  //
  // μ̂ = (Σ_i X_i' Σ_i⁻¹ X_i)⁻¹ Σ_i X_i' Σ_i⁻¹ y_i
  // where X_i is a K×K "expansion" identity at the observed indices and 0
  // elsewhere — for intercept-only it's a K×K incidence matrix.

  function _muGivenSigma(studies, Sigma, K) {
    var XtSiX = zeros(K, K);
    var XtSiy = new Array(K).fill(0);
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      var idx = _observedIndices(s.y);
      if (!idx.length) continue;
      var yi_obs = _subVector(s.y, idx);
      var Vi_obs = _subMatrix(s.V, idx);
      var Sigma_obs = _subMatrix(Sigma, idx);
      var Sig_i = idx.map(function (_, a) {
        return idx.map(function (_, b) { return Vi_obs[a][b] + Sigma_obs[a][b]; });
      });
      var inv = inverseAndDet(Sig_i);
      if (!inv.inv) continue;
      for (var a = 0; a < idx.length; a++)
        for (var b = 0; b < idx.length; b++) {
          XtSiX[idx[a]][idx[b]] += inv.inv[a][b];
          XtSiy[idx[a]] += inv.inv[a][b] * yi_obs[b];
        }
    }
    return { mu: matVec(inverse(XtSiX), XtSiy), cov: inverse(XtSiX) };
  }

  // ---- Exact-gradient polish of a REML solution -------------------------
  //
  // -2logL_R (as _replLogLik, mu profiled out) together with its exact derivative G with respect to
  // Sigma_RE (dF = sum_ab G_ab dSigma_ab):
  //   G = sum_i A_i' ( W_i - W_i A_i C A_i' W_i - u_i u_i' ) A_i,   W_i = (V_i + Sigma)^-1, u_i = W_i r_i,
  //   C = (sum_i A_i' W_i A_i)^-1, A_i = the rows of I_K for the outcomes study i reports.
  function _replValueGrad(studies, Sigma, K) {
    var per = [], XtSiX = zeros(K, K), XtSiy = new Array(K).fill(0), F = 0, a, b, c, d;
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i], idx = _observedIndices(s.y);
      if (!idx.length) continue;
      var Sig = idx.map(function (p) { return idx.map(function (q) { return s.V[p][q] + Sigma[p][q]; }); });
      var inv = inverseAndDet(Sig);
      if (!inv.inv || !(inv.det > 0) || !isFinite(inv.det)) return null;
      F += Math.log(inv.det);
      for (a = 0; a < idx.length; a++) for (b = 0; b < idx.length; b++) {
        XtSiX[idx[a]][idx[b]] += inv.inv[a][b];
        XtSiy[idx[a]] += inv.inv[a][b] * s.y[idx[b]];
      }
      per.push({ idx: idx, W: inv.inv, y: s.y });
    }
    var cv = inverseAndDet(XtSiX);
    if (!cv.inv || !(cv.det > 0) || !isFinite(cv.det)) return null;
    var mu = matVec(cv.inv, XtSiy), G = zeros(K, K);
    F += Math.log(cv.det);
    for (var j = 0; j < per.length; j++) {
      var o = per[j].idx, W = per[j].W, m = o.length;
      var r = o.map(function (p) { return per[j].y[p] - mu[p]; }), u = matVec(W, r);
      for (a = 0; a < m; a++) F += r[a] * u[a];
      for (a = 0; a < m; a++) for (b = 0; b < m; b++) {
        var wcw = 0;
        for (c = 0; c < m; c++) for (d = 0; d < m; d++) wcw += W[a][c] * cv.inv[o[c]][o[d]] * W[d][b];
        G[o[a]][o[b]] += W[a][b] - wcw - u[a] * u[b];
      }
    }
    return isFinite(F) ? { f: F, G: G } : null;
  }
  // BFGS on the lower-triangular factor L (Sigma_RE = L L', positive semi-definite for every L) with the exact
  // gradient 2 G L, started from a solution Sigma0 (and from Sigma0 with any zero pivot lifted a little, so a start
  // on the boundary can move off it). Returns the Sigma with the lowest -2logL_R found, or null.
  //
  // Why: the coordinate search (K = 2) and the finite-difference Newton search (K >= 3) both stop short of the REML
  // optimum on a long narrow ridge, which is what the likelihood becomes when the between-study SDs are hundreds of
  // times the within-study SEs and the between-study correlation is at or near +/-1. Found 2026-12-24 against an
  // independent multistart optimum: K = 2, tau about 200 x SE, rho = +/-1: every one of 24 simulated sets stopped
  // short, -2logL_R up to 5.5 too high, tau up to 13% too small; K = 3, tau about 1000 x SE: -2logL_R up to 93 too
  // high, tau 135 where the optimum is 227. Nothing on the page said so.
  function _polishSigma(studies, K, Sigma0) {
    var n = K * (K + 1) / 2, best = null;
    function toSigma(th) {
      var L = zeros(K, K), c = 0, S = zeros(K, K), a, b, t;
      for (a = 0; a < K; a++) for (b = 0; b <= a; b++) L[a][b] = th[c++];
      for (a = 0; a < K; a++) for (b = 0; b < K; b++) { var v = 0; for (t = 0; t < K; t++) v += L[a][t] * L[b][t]; S[a][b] = v; }
      return { L: L, S: S };
    }
    function fg(th) {
      var u = toSigma(th), e = _replValueGrad(studies, u.S, K);
      if (!e) return null;
      var g = [], a, b, t;
      for (a = 0; a < K; a++) for (b = 0; b <= a; b++) { var v = 0; for (t = 0; t < K; t++) v += e.G[a][t] * u.L[t][b]; g.push(2 * v); }
      return { f: e.f, g: g };
    }
    function factor(S, lift) {      // lower factor of a PSD matrix; a zero pivot becomes `lift`
      var L = zeros(K, K), a, b, t, v;
      for (b = 0; b < K; b++) {
        v = S[b][b]; for (t = 0; t < b; t++) v -= L[b][t] * L[b][t];
        L[b][b] = v > 1e-14 * Math.max(1, Math.abs(S[b][b])) ? Math.sqrt(v) : lift;
        for (a = b + 1; a < K; a++) {
          if (!(L[b][b] > 0)) { L[a][b] = 0; continue; }
          v = S[a][b]; for (t = 0; t < b; t++) v -= L[a][t] * L[b][t];
          L[a][b] = v / L[b][b];
        }
      }
      var th = []; for (a = 0; a < K; a++) for (b = 0; b <= a; b++) th.push(L[a][b]);
      return th;
    }
    function norm(g) { var s = 0; for (var i = 0; i < g.length; i++) s += g[i] * g[i]; return Math.sqrt(s); }
    function bfgs(x) {
      var cur = fg(x), i, j;
      if (!cur) return null;
      var H = identity(n), g0 = Math.max(norm(cur.g), 1e-8);
      for (i = 0; i < n; i++) H[i][i] = 1 / g0;
      for (var it = 0; it < 2000; it++) {
        var gn = norm(cur.g);
        if (gn < 1e-10) break;
        var dir = matVec(H, cur.g).map(function (v) { return -v; }), slope = 0;
        for (i = 0; i < n; i++) slope += dir[i] * cur.g[i];
        if (!(slope < 0)) { H = identity(n); for (i = 0; i < n; i++) H[i][i] = 1 / gn; dir = cur.g.map(function (v) { return -v / gn; }); slope = -gn; }
        var step = 1, nx = null, nxt = null;
        for (var ls = 0; ls < 60; ls++, step *= 0.5) {
          nx = x.map(function (v, q) { return v + step * dir[q]; });
          nxt = fg(nx);
          if (nxt && nxt.f <= cur.f + 1e-4 * step * slope) break;
          nxt = null;
        }
        if (!nxt) break;
        var sv = nx.map(function (v, q) { return v - x[q]; }), yv = nxt.g.map(function (v, q) { return v - cur.g[q]; }), sy = 0, smax = 0;
        for (i = 0; i < n; i++) { sy += sv[i] * yv[i]; smax = Math.max(smax, Math.abs(sv[i])); }
        if (sy > 1e-14) {
          var Hy = matVec(H, yv), yHy = 0;
          for (i = 0; i < n; i++) yHy += yv[i] * Hy[i];
          for (i = 0; i < n; i++) for (j = 0; j < n; j++)
            H[i][j] += (1 + yHy / sy) * sv[i] * sv[j] / sy - (Hy[i] * sv[j] + sv[i] * Hy[j]) / sy;
        }
        x = nx; cur = nxt;
        if (smax < 1e-14) break;
      }
      return { x: x, f: cur.f };
    }
    var top = 0; for (var q = 0; q < K; q++) top = Math.max(top, Sigma0[q][q]);
    [0, 1e-3 * Math.sqrt(Math.max(top, 1))].forEach(function (lift) {
      var r = bfgs(factor(Sigma0, lift));
      if (r) { var r2 = bfgs(r.x); if (r2 && r2.f < r.f) r = r2; }
      if (r && isFinite(r.f) && (!best || r.f < best.f)) best = r;
    });
    return best ? { Sigma: toSigma(best.x).S, f: best.f } : null;
  }
  // Use the polished solution only when it is clearly better (more than 1e-9 on -2logL_R), so a fit that was already
  // at its optimum keeps exactly the numbers it had.
  var POLISH_GAIN = 1e-9;

  // ---- Public: bivariate REML (K=2, fast Riley iteration) --------------

  function _twoCompleteFit(rows, sc) {
    // With two complete studies the sole residual contrast is d = y2-y1,
    // covariance D+2*Sigma. Whiten by D: the REML optimum is rank one,
    // Sigma = max(0, 1-1/(d'D^-1 d)) dd'/2. No ill-conditioned V_i+Sigma
    // inversion or cancellation between REML log determinants is needed.
    var d = rows[1].y.map(function (v, i) { return v - rows[0].y[i]; });
    var D = rows[0].V.map(function (r, i) { return r.map(function (v, j) { return v + rows[1].V[i][j]; }); });
    var di = inverseAndDet(D);
    if (!di.inv || !(di.det > 0)) throw new RangeError("Two-study covariance is not positive definite");
    var z = matVec(di.inv, d), s = d.reduce(function (v, x, i) { return v + x * z[i]; }, 0);
    var f = s > 1 ? (1 - 1 / s) / 2 : 0;
    var S = d.map(function (x) { return d.map(function (y) { return f * x * y; }); });
    var A = rows[0].V.map(function (r, i) { return r.map(function (v, j) { return v + S[i][j]; }); });
    var B = rows[1].V.map(function (r, i) { return r.map(function (v, j) { return v + S[i][j]; }); });
    var T = D.map(function (r, i) { return r.map(function (v, j) { return v + 2 * S[i][j]; }); });
    var ti = inverseAndDet(T), gain = matMul(A, ti.inv), delta = matVec(gain, d);
    var mu = rows[0].y.map(function (v, i) { return (v + delta[i]) * sc[i]; });
    // Joseph form of GLS covariance: positive sums avoid subtracting nearly
    // equal matrices when one study dominates.
    var rem = gain.map(function (r, i) { return r.map(function (v, j) { return (i === j ? 1 : 0) - v; }); });
    var c1 = matMul(matMul(rem, A), transpose(rem)), c2 = matMul(matMul(gain, B), transpose(gain));
    var cov = _scaleCov(c1.map(function (r, i) { return r.map(function (v, j) { return v + c2[i][j]; }); }), sc);
    var se = cov.map(function (r, i) { return Math.sqrt(r[i]); }), Sigma = _scaleCov(S, sc);
    var tau = Sigma.map(function (r, i) { return Math.sqrt(r[i]); }), identified = tau.every(function (v) { return v > 0; });
    var td = matVec(ti.inv, d);
    return { ok: true, K: 2, mu: mu, cov: cov, se: se,
      ci_lo: mu.map(function (v, i) { return v - 1.959963984540054 * se[i]; }),
      ci_hi: mu.map(function (v, i) { return v + 1.959963984540054 * se[i]; }),
      Sigma_RE: Sigma, tau: tau, rho_between: identified ? Math.sign(d[0] * d[1]) : null,
      rho_between_identified: identified,
      neg2LogLikR: Math.log(ti.det) + 2 * Math.log(sc[0]) + 2 * Math.log(sc[1]) + d.reduce(function (v, x, i) { return v + x * td[i]; }, 0),
      k_studies: 2, k_complete: 2 };
  }

  function fitBivariate(studies, opts) {
    opts = opts || {};
    var K = 2;
    // Build V_i from supplied within-study correlation rho_within (constant
    // across studies if scalar; else per-study array in studies[i].rho_within).
    var rhoWithinDefault = isFinite(opts.rhoWithin) ? opts.rhoWithin : 0;
    var rows = studies.map(function (s) {
      var rho_w = isFinite(s.rho_within) ? s.rho_within : rhoWithinDefault;
      var W = [[1, rho_w], [rho_w, 1]];
      return {
        y: s.y.slice(),
        se: s.se ? s.se.slice() : [Math.sqrt(s.V[0][0]), Math.sqrt(s.V[1][1])],
        V: s.V || buildV(s.se, W),
        rho_within: rho_w,
        label: s.label || "",
      };
    });
    var rowsOrig = rows;
    var sc = _outcomeScales(rowsOrig, K);
    rows = _standardize(rowsOrig, sc);
    if (rows.length === 2 && rows.every(function (r) { return _observedIndices(r.y).length === 2; }))
      return _twoCompleteFit(rows, sc);
    // Initial guesses: τ from per-outcome DL, ρ_between from sample
    // correlation of residuals.
    var seedTau = [0.1, 0.1], seedRho = 0;
    try {
      // Univariate DL per outcome to seed τ.
      for (var k = 0; k < K; k++) {
        var yi = rows.map(function (r) { return r.y[k]; }).filter(isFinite);
        var vi = rows.map(function (r) { return r.V[k][k]; }).filter(function (_, j) { return isFinite(rows[j].y[k]); });
        if (yi.length < 2) continue;
        var w = vi.map(function (v) { return 1 / v; });
        var sw = w.reduce(function (a, b) { return a + b; }, 0);
        var swy = 0;
        for (var j2 = 0; j2 < yi.length; j2++) swy += w[j2] * yi[j2];
        var muFE = swy / sw;
        var Q = 0;
        for (var j3 = 0; j3 < yi.length; j3++) Q += w[j3] * (yi[j3] - muFE) * (yi[j3] - muFE);
        var sw2 = w.reduce(function (a, b) { return a + b * b; }, 0);
        var denom = /* dl-scale:cf0502d272 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sw);
        seedTau[k] = Math.sqrt(Math.max(0, (Q - (yi.length - 1)) / Math.max(denom, 1e-12)));
      }
    } catch (_) { /* fall through */ }

    // Profiled REML over (tau_1, tau_2, rho_between) on the standardized rows (tau in
    // units of the median within-study SE): coarse grid anchor, then a pattern
    // (coordinate) search. Search state u = [tau_1/sc_1, tau_2/sc_2, rho].
    function packSigma(p) { return sigmaFromParams(2, p); }
    function objective(u) {
      var Sg = packSigma(u);
      var m0 = _muGivenSigma(rows, Sg, K).mu;
      return _replLogLik(rows, Sg, m0);
    }

    // seedTau was computed on the standardized rows, so it is already in SE units.
    var bestU = [seedTau[0], seedTau[1], seedRho];
    var bestNll = isFinite(bestU[0]) && isFinite(bestU[1]) ? objective(bestU) : Infinity;
    if (!isFinite(bestNll)) { bestU = [0, 0, 0]; bestNll = objective(bestU); }

    // Coarse grid (multiples of the typical within-study SE).
    var tauGrid = [0, 0.03, 0.1, 0.25, 0.5, 1, 1.5, 2.5, 4, 6, 10, 15];
    var rhoGrid = [-1, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1];
    for (var i = 0; i < tauGrid.length; i++)
      for (var j = 0; j < tauGrid.length; j++)
        for (var l = 0; l < rhoGrid.length; l++) {
          var u = [tauGrid[i], tauGrid[j], rhoGrid[l]];
          var nll = objective(u);
          if (nll < bestNll) { bestNll = nll; bestU = u; }
        }

    // Pattern search: tau steps in SE units, rho steps 0.2x as large; halve the step
    // whenever no coordinate move improves; stop at a step of 1e-10 (relative).
    var dimScale = [1, 1, 0.2];
    function patternSearch(u0, f0, step) {
      var bu = u0, bf = f0;
      for (var iter = 0; iter < 20000 && step >= 1e-10; iter++) {
        var improved = false;
        for (var d = 0; d < 3; d++) {
          for (var sgn of [-1, 1]) {
            var u2 = bu.slice();
            u2[d] += sgn * step * dimScale[d];
            if (d < 2 && u2[d] < 0) u2[d] = 0;
            // rho_between may reach the +/-1 boundary (metafor's REML optimum can sit there;
            // Sigma_RE is then singular but V_i + Sigma_RE stays positive definite). Clamp,
            // like tau at 0, rather than skip the move (was: skip beyond +/-0.99).
            if (d === 2) u2[d] = Math.max(-1, Math.min(1, u2[d]));
            if (u2[d] === bu[d]) continue;
            var nll2 = objective(u2);
            if (nll2 < bf) { bf = nll2; bu = u2; improved = true; }
          }
        }
        if (!improved) step *= 0.5;
      }
      return { u: bu, f: bf };
    }
    var ps = patternSearch(bestU, bestNll, 0.25);
    bestU = ps.u; bestNll = ps.f;

    // Boundary escape. At tau_d = 0 the likelihood is flat in rho, so a coordinate search
    // cannot leave that corner when the better point needs tau_d > 0 AND a different rho
    // at once (e.g. a small tau_d with rho near +/-1): every single-coordinate move is
    // worse. Probe small tau_d jointly with rho, restart the search from the best probe,
    // and keep it only if it lowers -2logL_R. (agy review round 2 on PR #600: 12 of 40
    // simulated data sets stalled at tau_d = 0, -2logL_R up to 0.21 above metafor.)
    // "At" the boundary means within 1e-6 SE of it: the step-limited search can stop just
    // above 0, and the snap below would then move it onto 0 without this escape ever running.
    for (var esc = 0; esc < 5 && (bestU[0] < 1e-6 || bestU[1] < 1e-6); esc++) {
      var probeBest = null, probeF = Infinity, probeStep = 0.05;
      var tauProbe = [1e-4, 3e-4, 1e-3, 3e-3, 0.01, 0.03, 0.1, 0.3];
      var rhoProbe = [-1, -0.95, -0.8, -0.5, 0, 0.5, 0.8, 0.95, 1];
      for (var dd = 0; dd < 2; dd++) {
        if (!(bestU[dd] < 1e-6)) continue;
        for (var a1 = 0; a1 < tauProbe.length; a1++)
          for (var a2 = 0; a2 < rhoProbe.length; a2++) {
            var up = bestU.slice(); up[dd] = tauProbe[a1]; up[2] = rhoProbe[a2];
            var fp = objective(up);
            if (fp < probeF) { probeF = fp; probeBest = up; probeStep = tauProbe[a1]; }
          }
      }
      if (!probeBest) break;
      // first step on the scale of the probe, so the search does not jump straight back to 0
      var ps2 = patternSearch(probeBest, probeF, probeStep);
      if (ps2.f < bestNll - 1e-12) { bestU = ps2.u; bestNll = ps2.f; } else break;
    }
    // Exact-gradient polish (see _polishSigma): the coordinate search above stops short on a narrow ridge.
    var pol = _polishSigma(rows, K, packSigma(bestU));
    if (pol && pol.f < bestNll - POLISH_GAIN) {
      var pt = [Math.sqrt(Math.max(pol.Sigma[0][0], 0)), Math.sqrt(Math.max(pol.Sigma[1][1], 0))];
      var pu = [pt[0], pt[1], pt[0] > 0 && pt[1] > 0 ? Math.max(-1, Math.min(1, pol.Sigma[0][1] / (pt[0] * pt[1]))) : 0];
      var pf = objective(pu);
      if (pf < bestNll - POLISH_GAIN) { bestU = pu; bestNll = pf; }
    }
    // Back to the caller's units.
    // Snap a between-study SD that the step-limited search left within 1e-6 SE of the
    // tau = 0 boundary onto it, when that raises -2logL_R by at most 1e-12 (REML optimum on the
    // boundary). Relative (SE units), so it is unit-free.
    for (var dz = 0; dz < 2; dz++) {
      if (bestU[dz] > 0 && bestU[dz] < 1e-6) {
        var uz = bestU.slice(); uz[dz] = 0;
        var fz = objective(uz);
        if (fz <= bestNll + 1e-12) { bestU = uz; bestNll = fz; }
      }
    }

    // rho_between is not identified when either between-study SD is 0 (Sigma_RE has no
    // off-diagonal to estimate; every rho gives the same likelihood). Report it as null,
    // by rule, rather than whichever grid/seed value happened to be visited first.
    // It is not identified either when no study reports both outcomes: Sigma_RE's off-diagonal then enters no
    // V_i + Sigma_RE block, so -2logL_R is the same for every rho. The search above keeps whichever rho it tried
    // first (0, from the seed), and that used to be shown as "rho_between 0.000" with a covariance of 0.0000.
    var kBoth = rows.filter(function (r) { return _observedIndices(r.y).length === 2; }).length;
    var rhoReason = !(bestU[0] > 0 && bestU[1] > 0) ? "a between-study SD is 0"
      : kBoth === 0 ? "no study reports both outcomes" : null;
    var rhoIdentified = rhoReason === null;
    if (!rhoIdentified) bestU = [bestU[0], bestU[1], 0];
    var bestParams = [bestU[0] * sc[0], bestU[1] * sc[1], bestU[2]];
    var fitStd = _muGivenSigma(rows, packSigma(bestU), K);
    var fit = { mu: fitStd.mu.map(function (m, k) { return m * sc[k]; }), cov: _scaleCov(fitStd.cov, sc) };
    var Sigma_RE = packSigma(bestParams);
    rows = rowsOrig;
    bestNll = _replLogLik(rows, Sigma_RE, fit.mu);
    var Z975 = 1.959963984540054;
    return {
      ok: true, K: 2,
      mu: fit.mu, cov: fit.cov,
      se: [Math.sqrt(fit.cov[0][0]), Math.sqrt(fit.cov[1][1])],
      ci_lo: [fit.mu[0] - Z975 * Math.sqrt(fit.cov[0][0]),
              fit.mu[1] - Z975 * Math.sqrt(fit.cov[1][1])],
      ci_hi: [fit.mu[0] + Z975 * Math.sqrt(fit.cov[0][0]),
              fit.mu[1] + Z975 * Math.sqrt(fit.cov[1][1])],
      Sigma_RE: Sigma_RE,
      tau: [bestParams[0], bestParams[1]],
      rho_between: rhoIdentified ? bestParams[2] : null,
      rho_between_identified: rhoIdentified,
      rho_between_reason: rhoReason,
      notIdentifiedPairs: kBoth === 0 ? [[0, 1]] : [],
      neg2LogLikR: bestNll,
      k_studies: rows.length,
      k_complete: rows.filter(function (r) { return _observedIndices(r.y).length === 2; }).length,
    };
  }

  // ---- K-variate REML (K ≥ 3) -----------------------------------------
  //
  // Parameterise Σ_RE by its Cholesky factor, Σ_RE = L L', with
  //   - theta[0..K-1]          = log L_kk          (diagonal, kept > 0)
  //   - theta[K..]             = L_ij, i > j       (row-wise, unconstrained)
  // which is positive semi-definite for EVERY theta. (Until 2026-11-15 each correlation
  // was mapped separately through tanh; that keeps |rho_ij| < 1 but not the K x K
  // correlation matrix PSD for K >= 3, and the optimiser went outside the parameter space:
  // rho = (-0.68, 1.00, -0.28) with -2logL_R 4.0 BELOW metafor's admissible optimum.)
  //
  // For K=2 the bivariate path (fitBivariate) is the one the app uses.

  function _unpackParams(K, theta, directCholesky) {
    var L = zeros(K, K);
    for (var k = 0; k < K; k++) L[k][k] = directCholesky ? theta[k] : Math.exp(theta[k]);
    var idx = K;
    for (var i2 = 1; i2 < K; i2++) for (var j2 = 0; j2 < i2; j2++) L[i2][j2] = theta[idx++];
    var Sigma = zeros(K, K);
    for (var a = 0; a < K; a++) for (var b = 0; b < K; b++) {
      var sv = 0;
      for (var t = 0; t < K; t++) sv += L[a][t] * L[b][t];
      Sigma[a][b] = sv;
    }
    var taus = new Array(K);
    for (var k2 = 0; k2 < K; k2++) taus[k2] = Math.sqrt(Sigma[k2][k2]);
    return { Sigma: Sigma, taus: taus };
  }

  function _replObjective(studies, K, theta, directCholesky) {
    var u = _unpackParams(K, theta, directCholesky);
    var mu = _muGivenSigma(studies, u.Sigma, K).mu;
    return _replLogLik(studies, u.Sigma, mu);
  }

  // Numerical gradient + Hessian via central differences. Cheap when
  // K*(K+1)/2 is small (≤ 21 for K=6).
  function _grad(f, theta, h) {
    h = h || 1e-5;
    var n = theta.length;
    var g = new Array(n);
    for (var i = 0; i < n; i++) {
      var tp = theta.slice(), tm = theta.slice();
      tp[i] += h; tm[i] -= h;
      g[i] = (f(tp) - f(tm)) / (2 * h);
    }
    return g;
  }
  function _hessian(f, theta, h) {
    h = h || 1e-4;
    var n = theta.length;
    var H = zeros(n, n);
    var f0 = f(theta);
    for (var i = 0; i < n; i++) {
      var tpp = theta.slice(); tpp[i] += h;
      var tmm = theta.slice(); tmm[i] -= h;
      H[i][i] = (f(tpp) - 2 * f0 + f(tmm)) / (h * h);
      for (var j = i + 1; j < n; j++) {
        var tpa = theta.slice(); tpa[i] += h; tpa[j] += h;
        var tpb = theta.slice(); tpb[i] += h; tpb[j] -= h;
        var tma = theta.slice(); tma[i] -= h; tma[j] += h;
        var tmb = theta.slice(); tmb[i] -= h; tmb[j] -= h;
        var hij = (f(tpa) - f(tpb) - f(tma) + f(tmb)) / (4 * h * h);
        H[i][j] = hij; H[j][i] = hij;
      }
    }
    return H;
  }

  function fitKvariate(studies, K, opts) {
    opts = opts || {};
    var maxIter = opts.maxIter || 200;
    var nParams = K + K * (K - 1) / 2;

    // Seed from per-outcome REML τ (log-scale) and zero partial corrs.
    // The Newton search runs on standardized rows (each outcome in units of its median
    // within-study SE), so its seed floors, finite-difference steps and convergence
    // tests are relative; until 2026-11-15 they were absolute and the path depended on
    // the units of the effects.
    var studiesOrig = studies;
    var sc = _outcomeScales(studiesOrig, K);
    studies = _standardize(studiesOrig, sc);
    var seedTaus = [];
    var uni = fitUnivariatePerOutcome(studies, K);
    for (var k = 0; k < K; k++) {
      var t = uni[k] ? Math.sqrt(Math.max(uni[k].tau2, 1e-6)) : 0.1;
      seedTaus.push(Math.log(Math.max(t, 1e-3)));
    }
    var nOff = K * (K - 1) / 2;
    var directCholesky = false;
    var f = function (t) {
      // Extreme trial steps can overflow or make the precision numerically singular.
      // Reject those steps without losing a finite solution from this or another start.
      try {
        var value = _replObjective(studies, K, t, directCholesky);
        return isFinite(value) ? value : Infinity;
      } catch (e) {
        if (e.message !== "singular") throw e;
        return Infinity;
      }
    };

    // Levenberg-Marquardt-damped Newton with backtracking line search. A step is taken
    // only if it LOWERS -2logL_R. When the Hessian is indefinite (e.g. at the zero-
    // correlation start, a saddle for K >= 3) the damping is raised until the direction
    // is a descent direction (large damping -> scaled steepest descent). Until 2026-11-15
    // an ascent direction was accepted whenever the line search failed, so the iteration
    // walked uphill and stopped at a non-optimum (K = 3: -2logL_R 18.5 above metafor's).
    function newton(theta, iters) {
      var fCur = f(theta);
      if (!isFinite(fCur)) return { theta: theta, f: Infinity };
      var damp = 1e-3, flat = 0;
      for (var iter = 0; iter < iters; iter++) {
        var g = _grad(f, theta);
        var H = _hessian(f, theta);
        if (!g.every(Number.isFinite) || !H.every(function (row) { return row.every(Number.isFinite); })) break;
        var accepted = false, thetaNew = theta, fNew = fCur, stepMax = 0;
        while (damp < 1e12) {
          var Hd = H.map(function (row, a) { return row.map(function (v, b) { return a === b ? v + damp : v; }); });
          var step = null;
          try { step = matVec(inverse(Hd), g).map(function (x) { return -x; }); } catch (e) { step = null; }
          var gd = 0;
          if (step) for (var q = 0; q < nParams; q++) gd += g[q] * step[q];
          if (!step || !(gd < 0)) { damp *= 10; continue; }
          var alpha = 1;
          for (var ls = 0; ls < 40; ls++, alpha *= 0.5) {
            var cand = theta.map(function (t, i) { return t + alpha * step[i]; });
            var fc = f(cand);
            if (fc < fCur) { thetaNew = cand; fNew = fc; accepted = true; break; }
          }
          if (accepted) {
            for (var q2 = 0; q2 < nParams; q2++) stepMax = Math.max(stepMax, Math.abs(alpha * step[q2]));
            break;
          }
          damp *= 10;
        }
        if (!accepted) break;                       // no descent possible: stationary point
        var dF = fCur - fNew;
        theta = thetaNew; fCur = fNew;
        damp = Math.max(damp * 0.3, 1e-8);
        if (dF < 1e-12 && stepMax < 1e-8) break;
        // A tau heading to the 0 boundary moves log(L_kk) by large steps for no gain; stop
        // once -2logL_R has improved by < 1e-11 on 3 successive steps.
        flat = dF < 1e-11 ? flat + 1 : 0;
        if (flat >= 3) break;
      }
      return { theta: theta, f: fCur };
    }

    // Multi-start. One start from the per-outcome REML taus stopped at a worse REML optimum
    // on 4 of 30 random K = 3/4 sets (archived check against metafor::rma.mv struct = "UN";
    // -2logL_R up to 3.1 above metafor's, pooled mu off by up to 0.047): with the log-
    // Cholesky diagonal, a tau that drifts toward 0 has a vanishing gradient and the search
    // sticks there. Starts: the REML seed, the seed with every tau raised to at least 0.5
    // within-study SEs, unit taus, and unit taus with +/-0.5 off-diagonal Cholesky entries.
    // Keep the lowest finite objective after each full search, including the original seed.
    var starts = [seedTaus.concat(new Array(nOff).fill(0)),
      seedTaus.map(function (t) { return Math.max(t, Math.log(0.5)); }).concat(new Array(nOff).fill(0)),
      new Array(K).fill(0).concat(new Array(nOff).fill(0)),
      new Array(K).fill(0).concat(new Array(nOff).fill(0.5)),
      new Array(K).fill(0).concat(new Array(nOff).fill(-0.5))];
    // Early rankings can reverse: do not discard a start after a short warm-up.
    var best = null;
    starts.forEach(function (t0) {
      var r = newton(t0.slice(), maxIter);
      if (isFinite(r.f) && (!best || r.f < best.f)) best = r;
    });
    if (!best) throw new Error("K-variate REML could not find a finite solution");
    // A vanishing log-diagonal gradient need not mean a covariance optimum: even all
    // five starts can stick at tau = 0. Refine in direct Cholesky coordinates, where
    // joint diagonal/off-diagonal moves can escape that corner. Signed diagonals are
    // allowed: L L' remains PSD, including at zero. Keep the old fit unless improved.
    directCholesky = true;
    var direct = best.theta.map(function (t, i) { return i < K ? Math.exp(t) : t; });
    var refined = newton(direct, maxIter);
    if (isFinite(refined.f) && refined.f < best.f) best = refined;
    else directCholesky = false;
    var theta = best.theta, fCur = best.f;

    var unpackedStd = _unpackParams(K, theta, directCholesky);
    // Exact-gradient polish (see _polishSigma): the finite-difference Newton search stops short on a narrow ridge.
    var polK = _polishSigma(studies, K, unpackedStd.Sigma);
    if (polK && polK.f < fCur - POLISH_GAIN) {
      unpackedStd = { Sigma: polK.Sigma, taus: polK.Sigma.map(function (row, k) { return Math.sqrt(Math.max(row[k], 0)); }) };
    }
    var muStd = _muGivenSigma(studies, unpackedStd.Sigma, K);
    studies = studiesOrig;
    var unpacked = { Sigma: _scaleCov(unpackedStd.Sigma, sc), taus: unpackedStd.taus.map(function (t, k) { return t * sc[k]; }) };
    var muRes = { mu: muStd.mu.map(function (m, k) { return m * sc[k]; }), cov: _scaleCov(muStd.cov, sc) };
    fCur = _replLogLik(studies, unpacked.Sigma, muRes.mu);
    var Z975 = 1.959963984540054;
    return {
      ok: true, K: K,
      mu: muRes.mu, cov: muRes.cov,
      se: muRes.cov.map(function (row, i) { return Math.sqrt(Math.max(0, row[i])); }),
      ci_lo: muRes.mu.map(function (m, i) { return m - Z975 * Math.sqrt(muRes.cov[i][i]); }),
      ci_hi: muRes.mu.map(function (m, i) { return m + Z975 * Math.sqrt(muRes.cov[i][i]); }),
      Sigma_RE: unpacked.Sigma,
      // Pairs of outcomes that no study reports together. Their between-study covariance enters no V_i + Sigma_RE
      // block, so the data say nothing about it: the entry in Sigma_RE is only where the search stopped inside the
      // positive semi-definite cone, not an estimate. The pooled effects and their SEs do not depend on it.
      notIdentifiedPairs: _unreportedPairs(studies, K),
      taus: unpacked.taus,
      neg2LogLikR: fCur,
      k_studies: studies.length,
    };
  }

  // ---- Univariate REML per outcome (for comparison / borrowing display; tau2 from shared/ma-core.js) -

  function _core() {
    var c = global.AlmMaCore || (typeof require === "function" ? require("./ma-core.js") : null);
    if (!c || typeof c.tau2REML !== "function") throw new Error("shared/ma-core.js (AlmMaCore) must be loaded before multi-outcome-ma.js");
    return c;
  }

  function fitUnivariatePerOutcome(studies, K) {
    var Z975 = 1.959963984540054;
    var out = [];
    for (var k = 0; k < K; k++) {
      var yi = [], vi = [];
      for (var i = 0; i < studies.length; i++) {
        if (isFinite(studies[i].y[k])) {
          yi.push(studies[i].y[k]);
          vi.push(studies[i].V[k][k]);
        }
      }
      if (yi.length < 2) { out.push(null); continue; }
      // REML, as the page describes and as the bivariate fit uses (until 2026-11-12 this was
      // DerSimonian-Laird, so the "borrowing" comparison mixed two estimators).
      var tau2 = _core().tau2REML(yi, vi);
      if (!(tau2 >= 0) || !isFinite(tau2)) throw new Error("univariate REML tau2 could not be computed for outcome " + (k + 1));
      var w_re = vi.map(function (v) { return 1 / (v + tau2); });
      var sw_re = w_re.reduce(function (a, b) { return a + b; }, 0);
      var swy_re = 0;
      for (var jj = 0; jj < yi.length; jj++) swy_re += w_re[jj] * yi[jj];
      var mu = swy_re / sw_re;
      var se = Math.sqrt(1 / sw_re);
      out.push({
        mu: mu, se: se,
        ci_lo: mu - Z975 * se, ci_hi: mu + Z975 * se,
        tau2: tau2, k: yi.length,
      });
    }
    return out;
  }

  var api = {
    buildV: buildV,
    fitBivariate: fitBivariate,
    fitKvariate: fitKvariate,
    fitUnivariatePerOutcome: fitUnivariatePerOutcome,
    _muGivenSigma: _muGivenSigma,
    _replLogLik: _replLogLik,
    _inverseAndDet: inverseAndDet,
    _unpackParams: _unpackParams,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMultiOutcome = api;
})(typeof window !== "undefined" ? window : globalThis);
