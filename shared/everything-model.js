/* shared/everything-model.js — joint outcome × time × RoB hierarchical
 * meta-analysis. The "everything model".
 *
 * Decomposes the observed effect y_{i,t,o} (study i, snapshot time t,
 * outcome o) into the additive components:
 *
 *   y_{i,t,o} = μ_o            (outcome-specific overall mean)
 *             + δ_i             (study random effect; shared across t, o)
 *             + γ_t             (time-period fixed effect; baseline 0)
 *             + bias(rob_{i,t}) (RoB-driven shift at snapshot time t)
 *             + ε_{i,t,o}       (residual, variance v_{i,t,o})
 *   δ_i ~ N(0, τ²_δ)
 *
 * Estimation: variational EM (closed-form) — analytic posterior at fixed
 * variance components, then iterative update of τ²_δ + period γ_t means
 * + outcome shifts μ_o. Converges in 50-200 iterations for moderate-size
 * datasets. Browser-tractable; no MCMC needed.
 *
 * Output: per-outcome μ̂_o + posterior SE, per-period γ̂_t, study-level
 * shrinkage estimates δ̂_i (posterior mean), and a credible interval
 * for the OVERALL effect at any chosen (time, RoB-mix).
 *
 * Reference: Higgins, Whitehead 1996 (Stat Med 15:2733-2749) on
 * hierarchical bayes for meta-analysis; Welton, Cooper, Ades 2009 on
 * combined evidence; this is a unifying frame, not a single paper.
 *
 * Input: rows of
 *   { study, time, outcome, yi, vi, rob? }
 *
 * Output:
 *   { mu: { [outcome]: { estimate, se } },
 *     gamma: { [time]: { estimate, se } },
 *     delta: { [study]: { estimate, se } },
 *     tau2_delta, n_iter, converged }
 */
(function (global) {
  "use strict";

  // ---- RoB → bias map (reuse pattern) -----------------------------------

  var DEFAULT_BIAS_MAP = {
    low: 0, "some": 0.0, "some-concerns": 0.0,
    high: 0.0, critical: 0.0,
    unclear: 0.0, "no-info": 0.0,
  };
  // NOTE: the RoB shift bias() is NOT a downweight here — it's a
  // systematic shift on the effect scale (e.g. high-RoB studies tend
  // to overestimate by X log-OR units). Default 0 so the user must
  // opt in to a prior.

  function _biasShift(rob, biasMap, biasScale) {
    if (typeof rob !== "string") return 0;
    var m = biasMap || DEFAULT_BIAS_MAP;
    var b = m[rob.toLowerCase().trim()];
    if (!isFinite(b)) b = 0;
    return b * (isFinite(biasScale) ? biasScale : 1);
  }

  // A study, time or outcome label is any value except null, undefined, NaN and "": the code 0 is a level
  // (a truthiness test dropped period 0, and with it the reference period, without a word).
  function _hasLabel(v) { return v !== null && v !== undefined && v !== "" && !(typeof v === "number" && isNaN(v)); }

  // ---- Marginal (ML) likelihood and GLS covariance ----------------------
  // Integrating delta_i out, study s has y_s ~ N(X_s beta, V_s), V_s = diag(v) + tau2 * J
  // (rows of one study share delta_i). V_s^-1 by Sherman-Morrison. Returns the ML
  // log-likelihood (= metafor::rma.mv(method = "ML") logLik at the same parameters) and,
  // when wanted, (X' V^-1 X)^-1 for beta = (mu_1..mu_O, gamma_t for t != ref).
  function _marginal(rows, rowBias, bySt, col, nPar, beta, tau2, wantCov) {
    // Written about each study's precision-weighted means (x-bar, y-bar, e-bar), with
    //   tau2 / (1 + tau2 S) = 1/S - 1 / (S (1 + tau2 S)),   S = sum 1/v:
    //   e' V^-1 e = sum w (e - e-bar)^2 + S e-bar^2 / (1 + tau2 S)
    //   X' V^-1 X = sum w (x - x-bar)(x - x-bar)' + S x-bar x-bar' / (1 + tau2 S)
    // The textbook Sherman-Morrison form X'D^-1 X - c u u' subtracts two nearly equal numbers when
    // tau2 S is large (very precise studies): at tau2 S = 1e9 it cost 4 digits of tau2 and of the SEs.
    var ll = 0, A = null, B = null, i, a, b;
    if (wantCov) { A = []; B = new Array(nPar).fill(0); for (a = 0; a < nPar; a++) { A.push(new Array(nPar).fill(0)); } }
    var xbar = wantCov ? new Array(nPar) : null, xc = wantCov ? new Array(nPar) : null;
    var tauIn = tau2;   // a number (one variance for every group) or an array (one variance per group)
    for (var s = 0; s < bySt.length; s++) {
      var tau2 = Array.isArray(tauIn) ? tauIn[s] : tauIn;
      var idx = bySt[s], sInv = 0, logDet = 0, se = 0, n = idx.length, eArr = new Array(n);
      for (i = 0; i < n; i++) {
        var r = rows[idx[i]], e = r.yi - rowBias[idx[i]];
        for (b = 0; b < col[idx[i]].length; b++) e -= beta[col[idx[i]][b]];
        eArr[i] = e; sInv += 1 / r.vi; logDet += Math.log(r.vi); se += e / r.vi;
      }
      var d = 1 + tau2 * sInv, eBar = se / sInv, q = 0;
      logDet += Math.log1p(tau2 * sInv);
      for (i = 0; i < n; i++) { var de = eArr[i] - eBar; q += de * de / rows[idx[i]].vi; }
      q += sInv * eBar * eBar / d;
      ll += -0.5 * (n * Math.log(2 * Math.PI) + logDet + q);
      if (wantCov) {
        var yBar = 0, g = sInv / d;
        for (a = 0; a < nPar; a++) xbar[a] = 0;
        for (i = 0; i < n; i++) {
          var ci = col[idx[i]], wi = 1 / rows[idx[i]].vi;
          yBar += wi * (rows[idx[i]].yi - rowBias[idx[i]]);
          for (a = 0; a < ci.length; a++) xbar[ci[a]] += wi;
        }
        yBar /= sInv; for (a = 0; a < nPar; a++) xbar[a] /= sInv;
        for (i = 0; i < n; i++) {
          var cj = col[idx[i]], wj = 1 / rows[idx[i]].vi, yc = rows[idx[i]].yi - rowBias[idx[i]] - yBar;
          for (a = 0; a < nPar; a++) xc[a] = -xbar[a];
          for (a = 0; a < cj.length; a++) xc[cj[a]] += 1;
          for (a = 0; a < nPar; a++) { if (xc[a] === 0) continue; B[a] += wj * xc[a] * yc; for (b = 0; b < nPar; b++) A[a][b] += wj * xc[a] * xc[b]; }
        }
        for (a = 0; a < nPar; a++) { B[a] += g * xbar[a] * yBar; for (b = 0; b < nPar; b++) A[a][b] += g * xbar[a] * xbar[b]; }
      }
    }
    var cov = wantCov ? _inv(A) : null, gls = null;
    if (cov) { gls = cov.map(function (r) { var t = 0; for (var q2 = 0; q2 < nPar; q2++) t += r[q2] * B[q2]; return t; }); }
    return { ll: ll, cov: cov, gls: gls };
  }

  // Profile ML: at fixed tau2 the ML beta is the GLS estimate; returns { ll, beta, cov }.
  function _profile(rows, rowBias, bySt, col, nPar, tau2) {
    var m = _marginal(rows, rowBias, bySt, col, nPar, new Array(nPar).fill(0), tau2, true);
    if (!m.gls) return null;
    return { ll: _marginal(rows, rowBias, bySt, col, nPar, m.gls, tau2, false).ll, beta: m.gls, cov: m.cov, tau2: tau2 };
  }

  // Exact profile score d logLik / d tau2 at the GLS beta of that tau2:
  //   -1/2 sum_s [ S_s / (1 + tau2 S_s) - (r_s / (1 + tau2 S_s))^2 ],  S_s = sum 1/v, r_s = sum e/v.
  // Its root is the ML tau2; a golden-section search on the log-likelihood alone cannot place the
  // optimum better than about sqrt(machine epsilon) (1e-7 relative), the score root can.
  function _score(rows, rowBias, bySt, col, beta, tau2) {
    var sc = 0;
    for (var s = 0; s < bySt.length; s++) {
      var idx = bySt[s], S = 0, r = 0;
      for (var i = 0; i < idx.length; i++) {
        var e = rows[idx[i]].yi - rowBias[idx[i]];
        for (var b = 0; b < col[idx[i]].length; b++) e -= beta[col[idx[i]][b]];
        S += 1 / rows[idx[i]].vi; r += e / rows[idx[i]].vi;
      }
      var d = 1 + tau2 * S;
      sc += S / d - (r / d) * (r / d);
    }
    return -0.5 * sc;
  }

  // Gauss-Jordan inverse with partial pivoting; null if singular (a pivot below 1e-12 of the
  // largest diagonal entry: rounding leaves an exactly collinear design slightly above 0).
  function _inv(M) {
    var n = M.length, tiny = 1e-12 * Math.max.apply(null, M.map(function (r, i) { return Math.abs(r[i]); })), A = M.map(function (r, i) { var e = new Array(n).fill(0); e[i] = 1; return r.slice().concat(e); });
    for (var c = 0; c < n; c++) {
      var piv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (!(Math.abs(A[piv][c]) > tiny)) return null;
      var t = A[c]; A[c] = A[piv]; A[piv] = t;
      var d = A[c][c];
      for (var k = 0; k < 2 * n; k++) A[c][k] /= d;
      for (r = 0; r < n; r++) if (r !== c && A[r][c] !== 0) { var f = A[r][c]; for (k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map(function (r) { return r.slice(n); });
  }

  // ---- The variational EM loop ------------------------------------------

  // True when every study's indicator column lies in the column space of the outcome and time design (for example each
  // study reports its own outcome, or each study has its own time). The study effects are then matched exactly by fixed
  // effects: the profiled residual quadratic form is the same for every tau2 (V -> V + X B X' leaves it unchanged), so
  // the maximum-likelihood tau2 is 0 whatever the data. One study, and as many means as rows, are special cases.
  function _studyEffectsAbsorbed(n, col, nPar, bySt) {
    var Q = [], a, i, q, k;
    for (a = 0; a < nPar; a++) {                       // modified Gram-Schmidt on the 0/1 design columns
      var v = new Array(n).fill(0);
      for (i = 0; i < n; i++) if (col[i].indexOf(a) >= 0) v[i] = 1;
      for (q = 0; q < Q.length; q++) { var d = 0; for (i = 0; i < n; i++) d += Q[q][i] * v[i]; for (i = 0; i < n; i++) v[i] -= d * Q[q][i]; }
      var nn = 0; for (i = 0; i < n; i++) nn += v[i] * v[i];
      if (nn > 1e-10) { nn = Math.sqrt(nn); for (i = 0; i < n; i++) v[i] /= nn; Q.push(v); }
    }
    for (var s = 0; s < bySt.length; s++) {
      var z = new Array(n).fill(0);
      for (k = 0; k < bySt[s].length; k++) z[bySt[s][k]] = 1;
      for (q = 0; q < Q.length; q++) { var dz = 0; for (i = 0; i < n; i++) dz += Q[q][i] * z[i]; for (i = 0; i < n; i++) z[i] -= dz * Q[q][i]; }
      var rz = 0; for (i = 0; i < n; i++) rz += z[i] * z[i];
      if (rz > 1e-8) return false;
    }
    return true;
  }

  function fit(rowsIn, opts) {
    opts = opts || {};
    var maxIter = opts.maxIter || 200;
    var tol = opts.tol || 1e-7;
    var biasMap = opts.biasMap || DEFAULT_BIAS_MAP;
    var biasScale = isFinite(opts.biasScale) ? opts.biasScale : 0;
    var refTime = opts.refTime;   // identifiability anchor for γ; defaults to first observed time

    var rows = rowsIn.filter(function (r) {
      return r && isFinite(r.yi) && isFinite(r.vi) && r.vi > 0
          && _hasLabel(r.study) && _hasLabel(r.outcome) && _hasLabel(r.time);
    });
    if (rows.length < 2) return { ok: false, error: "need ≥ 2 valid rows" };

    // Index dictionaries.
    var studies = [], times = [], outcomes = [];
    var sIdx = Object.create(null), tIdx = Object.create(null), oIdx = Object.create(null);
    rows.forEach(function (r) {
      if (sIdx[r.study] == null) { sIdx[r.study] = studies.length; studies.push(r.study); }
      if (tIdx[r.time] == null)  { tIdx[r.time] = times.length;     times.push(r.time); }
      if (oIdx[r.outcome] == null) { oIdx[r.outcome] = outcomes.length; outcomes.push(r.outcome); }
    });
    if (refTime == null) refTime = times[0];

    // Pre-compute the RoB bias shift per row.
    var rowBias = rows.map(function (r) { return _biasShift(r.rob, biasMap, biasScale); });

    // Design for the marginal likelihood / GLS covariance: columns 0..O-1 = mu_o,
    // then one column per non-reference time.
    var refIdx0 = tIdx[refTime], gCol = [], nPar = outcomes.length;
    for (var tq = 0; tq < times.length; tq++) gCol.push(tq === refIdx0 ? -1 : nPar++);
    var col = rows.map(function (r) {
      var c = [oIdx[r.outcome]], g = gCol[tIdx[r.time]];
      if (g >= 0) c.push(g);
      return c;
    });
    var bySt = studies.map(function () { return []; });
    rows.forEach(function (r, i) { bySt[sIdx[r.study]].push(i); });
    function betaVec() {
      var bv = mu.slice();
      for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];
      return bv;
    }

    // Initial estimates: τ²_δ small, γ_t = 0, μ_o = naive per-outcome mean.
    var tau2 = 0.05;
    var mu = new Array(outcomes.length).fill(0);
    var gamma = new Array(times.length).fill(0);
    var delta = new Array(studies.length).fill(0);
    var Vpost = new Array(studies.length).fill(0);

    // Seed μ with per-outcome inverse-variance pool ignoring everything else.
    for (var k = 0; k < outcomes.length; k++) {
      var swM = 0, swyM = 0;
      for (var i = 0; i < rows.length; i++) {
        if (oIdx[rows[i].outcome] === k) {
          var w = 1 / rows[i].vi;
          swM += w; swyM += w * (rows[i].yi - rowBias[i]);
        }
      }
      mu[k] = swM > 0 ? swyM / swM : 0;
    }

    var prevLL = -Infinity;
    var converged = false;
    var iter = 0;
    for (iter = 0; iter < maxIter; iter++) {
      // E-step: posterior mean of δ_i given (μ, γ, τ²).
      for (var s = 0; s < studies.length; s++) {
        var num = 0, denom = 1 / tau2;
        for (var i2 = 0; i2 < rows.length; i2++) {
          if (sIdx[rows[i2].study] !== s) continue;
          var r2 = rows[i2];
          var resid = r2.yi - mu[oIdx[r2.outcome]] - gamma[tIdx[r2.time]] - rowBias[i2];
          num += resid / r2.vi;
          denom += 1 / r2.vi;
        }
        delta[s] = num / denom;
        Vpost[s] = 1 / denom;
      }
      // M-step:
      //   (a) τ² = mean of δ² + posterior variance correction
      var sumD2 = 0;
      for (var s2 = 0; s2 < studies.length; s2++) sumD2 += delta[s2] * delta[s2] + Vpost[s2];
      tau2 = Math.max(1e-8, sumD2 / studies.length);

      //   (b) γ_t for t ≠ refTime: solve the per-time equations holding
      //       μ + δ fixed. γ_refTime ≡ 0 (identifiability).
      var refIdx = tIdx[refTime];
      for (var t = 0; t < times.length; t++) {
        if (t === refIdx) { gamma[t] = 0; continue; }
        var swG = 0, swyG = 0;
        for (var i3 = 0; i3 < rows.length; i3++) {
          if (tIdx[rows[i3].time] !== t) continue;
          var r3 = rows[i3];
          var w3 = 1 / r3.vi;
          var resid3 = r3.yi - mu[oIdx[r3.outcome]] - delta[sIdx[r3.study]] - rowBias[i3];
          swG += w3; swyG += w3 * resid3;
        }
        gamma[t] = swG > 0 ? swyG / swG : 0;
      }

      //   (c) μ_o for each outcome.
      for (var o = 0; o < outcomes.length; o++) {
        var swO = 0, swyO = 0;
        for (var i4 = 0; i4 < rows.length; i4++) {
          if (oIdx[rows[i4].outcome] !== o) continue;
          var r4 = rows[i4];
          var w4 = 1 / r4.vi;
          var rr = r4.yi - gamma[tIdx[r4.time]] - delta[sIdx[r4.study]] - rowBias[i4];
          swO += w4; swyO += w4 * rr;
        }
        mu[o] = swO > 0 ? swyO / swO : 0;
      }

      // Convergence on the marginal (ML) log-likelihood. (The joint density of y and the
      // delta posterior means used before diverges as tau2 -> 0 and never settled.)
      var ll = _marginal(rows, rowBias, bySt, col, nPar, betaVec(), tau2, false).ll;
      if (iter > 0 && Math.abs(ll - prevLL) < tol) {
        converged = true;
        prevLL = ll;
        iter += 1;
        break;
      }
      prevLL = ll;
    }

    // SEs from the GLS covariance (X' V^-1 X)^-1 at the ML tau2 - equal to
    // metafor::rma.mv(method = "ML") SEs. (The former sqrt(1 / sum 1/(v+tau2)) per outcome
    // ignored gamma_t estimation and the delta_i shared by a study's outcomes.)
    // The EM moves tau2 very slowly when the ML optimum is near 0, and also when the sampling
    // variances are large (it starts at 0.05: effects in metres stayed near there). So maximise the
    // profile ML log-likelihood over tau2 itself: scan [0, U] on a log grid, then golden-section
    // between the neighbours of the best grid point. U = the squared range of the effects (plus the
    // EM value) exceeds any plausible optimum, and grid and bound scale with the units of the effects.
    var Z975 = 1.959963984540054;
    var best = _profile(rows, rowBias, bySt, col, nPar, tau2);
    if (!best) return { ok: false, error: "The outcome and time effects cannot be separated (for example, an outcome reported in only one time period that has no other outcome). Merge time periods or drop the outcome." };
    var yLo = Infinity, yHi = -Infinity;
    rows.forEach(function (r, i) { var yb = r.yi - rowBias[i]; yLo = Math.min(yLo, yb); yHi = Math.max(yHi, yb); });
    var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;
    var grid = [0], gBest = 0, gLL = -Infinity;
    for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));
    for (var gg = 0; gg < grid.length; gg++) {
      var fg = _profile(rows, rowBias, bySt, col, nPar, grid[gg]);
      if (fg && fg.ll > gLL) { gLL = fg.ll; gBest = gg; }
    }
    var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];
    var x1 = hi - gr * (hi - lo), x2 = lo + gr * (hi - lo);
    var f1 = _profile(rows, rowBias, bySt, col, nPar, x1), f2 = _profile(rows, rowBias, bySt, col, nPar, x2);
    for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {
      if (f1.ll >= f2.ll) { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = _profile(rows, rowBias, bySt, col, nPar, x1); }
      else { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = _profile(rows, rowBias, bySt, col, nPar, x2); }
    }
    [f1, f2, _profile(rows, rowBias, bySt, col, nPar, 0)].forEach(function (f) { if (f && (!best || f.ll > best.ll)) best = f; });
    // Polish: root of the exact score between the grid neighbours of the best grid point (bisection to
    // adjacent doubles). Kept only if it does not lower the log-likelihood.
    var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];
    var pLo = _profile(rows, rowBias, bySt, col, nPar, bLo), pHi = _profile(rows, rowBias, bySt, col, nPar, bHi);
    if (pLo && pHi && _score(rows, rowBias, bySt, col, pLo.beta, bLo) > 0 && _score(rows, rowBias, bySt, col, pHi.beta, bHi) < 0) {
      for (var bi = 0; bi < 200; bi++) {
        var bm = bLo + (bHi - bLo) / 2;
        if (!(bm > bLo && bm < bHi)) break;
        var pm = _profile(rows, rowBias, bySt, col, nPar, bm);
        if (!pm) break;
        if (_score(rows, rowBias, bySt, col, pm.beta, bm) > 0) bLo = bm; else bHi = bm;
      }
      var pRoot = _profile(rows, rowBias, bySt, col, nPar, bLo);
      if (pRoot && best && pRoot.ll >= best.ll - 1e-9 * (1 + Math.abs(best.ll))) best = pRoot;
    } else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0) <= 0
               && pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {
      // Boundary: the score at tau2 = 0 is not positive and nothing beats tau2 = 0, so the optimum is 0 itself.
      // (The golden section stopped at a positive number of rounding size, such as 6e-54, with the same log-likelihood.)
      best = pLo;
    }
    var polished = false;
    if (best) {
      polished = true;
      tau2 = best.tau2;
      for (var ob = 0; ob < outcomes.length; ob++) mu[ob] = best.beta[ob];
      for (var tb2 = 0; tb2 < times.length; tb2++) gamma[tb2] = gCol[tb2] >= 0 ? best.beta[gCol[tb2]] : 0;
      // delta_i = BLUP at the final parameters
      for (var sb = 0; sb < studies.length; sb++) {
        var sInvB = 0, seB = 0;
        bySt[sb].forEach(function (ri) {
          var rr0 = rows[ri];
          sInvB += 1 / rr0.vi;
          seB += (rr0.yi - rowBias[ri] - mu[oIdx[rr0.outcome]] - gamma[tIdx[rr0.time]]) / rr0.vi;
        });
        delta[sb] = tau2 * seB / (1 + tau2 * sInvB);
      }
    }
    var fin = best || _marginal(rows, rowBias, bySt, col, nPar, betaVec(), tau2, true);
    prevLL = fin.ll;
    var covB = fin.cov;
    function seOf(c) { return covB && covB[c][c] > 0 ? Math.sqrt(covB[c][c]) : NaN; }
    var muSummary = Object.create(null);
    for (var oo = 0; oo < outcomes.length; oo++) {
      var se = seOf(oo);
      muSummary[outcomes[oo]] = {
        estimate: mu[oo], se: se,
        ci_lo: mu[oo] - Z975 * se, ci_hi: mu[oo] + Z975 * se,
      };
    }
    var gammaSummary = Object.create(null);
    for (var tt = 0; tt < times.length; tt++) {
      gammaSummary[times[tt]] = { estimate: gamma[tt], se: gCol[tt] >= 0 ? seOf(gCol[tt]) : 0, is_reference: (tt === tIdx[refTime]) };
    }
    var deltaSummary = Object.create(null);
    for (var ss = 0; ss < studies.length; ss++) {
      deltaSummary[studies[ss]] = { estimate: delta[ss] };
    }

    return {
      ok: true,
      mu: muSummary, gamma: gammaSummary, delta: deltaSummary,
      tau2_delta: tau2, n_iter: iter, converged: converged, polished: polished,
      log_likelihood: prevLL,
      studies: studies, times: times, outcomes: outcomes,
      ref_time: refTime,
      bias_scale: biasScale,
      // Nothing in the data bears on the between-study variance when there is one study, or when there are as
      // many fitted means as rows (the means reproduce the rows exactly). The maximum-likelihood value is then
      // 0 whatever the truth, so say so instead of showing 0 as if it were an estimate of homogeneity.
      warning: studies.length < 2
        ? "One study: the between-study variance cannot be estimated. The τ² of 0 shown is not evidence that studies agree, and the standard errors are those of a fixed-effect fit."
        : (rows.length <= nPar
          ? "There are as many outcome and time effects (" + nPar + ") as rows (" + rows.length + "), so the fitted means reproduce the data exactly and the between-study variance cannot be estimated. The τ² of 0 shown is not evidence that studies agree."
          : (_studyEffectsAbsorbed(rows.length, col, nPar, bySt)
            ? "The outcome and time effects can reproduce every study's own level exactly (for example each study has its own outcome, or its own time), so the between-study variance cannot be estimated. The τ² of 0 shown is not evidence that studies agree."
            : null)),
    };
  }


  // ---- Outcome-specific between-study variances ---------------------------
  //
  // fit() assumes one between-study variance for every outcome. fitOutcomeVar() gives each outcome o its own tau2_o:
  //   delta_{i,o} ~ N(0, tau2_o), independent across outcomes within a study, shared by the study's rows of that
  //   outcome (its time periods); everything else as in fit(). This is
  //   metafor::rma.mv(yi, vi, mods = X, intercept = FALSE, random = ~ outcome | study, struct = "DIAG", method = "ML")
  //   (the study's rows of one outcome share one effect). Integrating the effects out, each (study, outcome) block has
  //   V = diag(v) + tau2_o J, so the likelihood is a sum over blocks and the GLS beta is accumulated over blocks.
  //   Maximised by alternating (ECM): the GLS beta at the current variances, then for each outcome the tau2_o that
  //   maximises its part of the likelihood at that beta (root of the exact score, grid + bisection), until the
  //   log-likelihood and the variances stop changing (1e-14); repeated from several starts, highest likelihood kept. The independence across outcomes is the assumption
  //   that is given up in exchange for separate variances: a study that is high on one outcome is not taken to be
  //   high on the others (the shared-effect model of fit() does take that).
  function fitOutcomeVar(rowsIn, opts) {
    opts = opts || {};
    var biasMap = opts.biasMap || DEFAULT_BIAS_MAP;
    var biasScale = isFinite(opts.biasScale) ? opts.biasScale : 0;
    var rows = rowsIn.filter(function (r) {
      return r && isFinite(r.yi) && isFinite(r.vi) && r.vi > 0 && _hasLabel(r.study) && _hasLabel(r.outcome) && _hasLabel(r.time);
    });
    if (rows.length < 2) return { ok: false, error: "need ≥ 2 valid rows" };
    var studies = [], times = [], outcomes = [], sIdx = Object.create(null), tIdx = Object.create(null), oIdx = Object.create(null);
    rows.forEach(function (r) {
      if (sIdx[r.study] == null) { sIdx[r.study] = studies.length; studies.push(r.study); }
      if (tIdx[r.time] == null) { tIdx[r.time] = times.length; times.push(r.time); }
      if (oIdx[r.outcome] == null) { oIdx[r.outcome] = outcomes.length; outcomes.push(r.outcome); }
    });
    var refTime = opts.refTime != null ? opts.refTime : times[0];
    var rowBias = rows.map(function (r) { return _biasShift(r.rob, biasMap, biasScale); });
    var nPar = outcomes.length, gCol = [];
    for (var tq = 0; tq < times.length; tq++) gCol.push(times[tq] === refTime ? -1 : nPar++);
    var col = rows.map(function (r) { var c = [oIdx[r.outcome]], g = gCol[tIdx[r.time]]; if (g >= 0) c.push(g); return c; });
    // blocks = (study, outcome)
    var blkOf = Object.create(null), blocks = [], blockOutcome = [];
    rows.forEach(function (r, i) {
      var key = sIdx[r.study] + "|" + oIdx[r.outcome];
      if (blkOf[key] == null) { blkOf[key] = blocks.length; blocks.push([]); blockOutcome.push(oIdx[r.outcome]); }
      blocks[blkOf[key]].push(i);
    });
    var O = outcomes.length;
    function tauVec(t) { return blockOutcome.map(function (o) { return t[o]; }); }
    function prof(t) {
      var tv = tauVec(t), m = _marginal(rows, rowBias, blocks, col, nPar, new Array(nPar).fill(0), tv, true);
      if (!m.gls) return null;
      return { ll: _marginal(rows, rowBias, blocks, col, nPar, m.gls, tv, false).ll, beta: m.gls, cov: m.cov, tau2: t.slice() };
    }
    // per-block S = sum 1/v and r = sum e/v at beta, for the one-dimensional score of outcome o
    function blockStats(beta) {
      return blocks.map(function (idx) {
        var S = 0, r = 0;
        idx.forEach(function (ri) {
          var e = rows[ri].yi - rowBias[ri]; for (var b = 0; b < col[ri].length; b++) e -= beta[col[ri][b]];
          S += 1 / rows[ri].vi; r += e / rows[ri].vi;
        });
        return { S: S, r: r };
      });
    }
    function bestTau(o, st, U) {
      var mine = []; for (var b = 0; b < blocks.length; b++) if (blockOutcome[b] === o) mine.push(st[b]);
      if (!mine.length) return 0;
      function ll(t) { var a = 0; mine.forEach(function (q) { a += Math.log1p(t * q.S) + q.r * q.r / (q.S * (1 + t * q.S)); }); return -0.5 * a; }
      function sc(t) { var a = 0; mine.forEach(function (q) { var d = 1 + t * q.S; a += q.S / d - (q.r / d) * (q.r / d); }); return -0.5 * a; }
      var grid = [0], gi, bestI = 0, bestL = ll(0);
      for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));
      for (gi = 1; gi < grid.length; gi++) { var l = ll(grid[gi]); if (l > bestL) { bestL = l; bestI = gi; } }
      var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];
      if (bestI === 0 && !(sc(0) > 0)) return 0;
      if (sc(lo) > 0 && sc(hi) < 0) {
        for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break; if (sc(mid) > 0) lo = mid; else hi = mid; }
        return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];
      }
      return grid[bestI];
    }
    var yLo = Infinity, yHi = -Infinity;
    rows.forEach(function (r, i) { var yb = r.yi - rowBias[i]; yLo = Math.min(yLo, yb); yHi = Math.max(yHi, yb); });
    var U = 100 * ((yHi - yLo) * (yHi - yLo) + Math.max.apply(null, rows.map(function (r) { return r.vi; })));
    // The alternating search climbs to the nearest maximum, and with few studies or very unequal variances the
    // likelihood can have more than one. So it is run from several starts (all variances moderate, all 0, one outcome
    // 0 or one outcome large) and the highest likelihood is kept; on a tie the first start stands.
    // metafor::rma.mv climbs from one start and can stop at the lower maximum on the same data.
    var R2 = (yHi - yLo) * (yHi - yLo), mid0 = 0.05 * R2 + 1e-12;
    var starts = [new Array(O).fill(mid0), new Array(O).fill(0), new Array(O).fill(3 * R2)];
    if (O > 1) for (var so = 0; so < O; so++) [[0, mid0], [mid0, 0], [3 * R2, 0]].forEach(function (pair) {
      starts.push(outcomes.map(function (_, q) { return q === so ? pair[0] : pair[1]; }));
    });
    function climb(t) {
      var cur = prof(t), iter = 0, conv = false;
      if (!cur) return null;
      for (iter = 0; iter < 20000; iter++) {
        var st = blockStats(cur.beta), tn = t.map(function (_, o) { return bestTau(o, st, U); }), nxt = prof(tn);
        if (!nxt) break;
        var dpar = 0; for (var o2 = 0; o2 < O; o2++) dpar = Math.max(dpar, Math.abs(tn[o2] - t[o2]) / (Math.abs(tn[o2]) + Math.abs(t[o2]) + 1e-300));
        var dll = Math.abs(nxt.ll - cur.ll);
        t = tn; var prevll = cur.ll; cur = nxt;
        if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }
      }
      return { t: t, cur: cur, iter: iter, conv: conv };
    }
    var run = null;
    starts.forEach(function (s0) { var c = climb(s0); if (c && (!run || c.cur.ll > run.cur.ll + 1e-9 * (1 + Math.abs(run.cur.ll)))) run = c; });
    if (!run) return { ok: false, error: "The outcome and time effects cannot be separated (for example, an outcome reported in only one time period that has no other outcome). Merge time periods or drop the outcome." };
    var t = run.t, cur = run.cur, iter = run.iter, conv = run.conv;
    var Z975 = 1.959963984540054, covB = cur.cov;
    function seOf(c) { return covB && covB[c][c] > 0 ? Math.sqrt(covB[c][c]) : NaN; }
    var mu = Object.create(null), gamma = Object.create(null), tauO = Object.create(null);
    outcomes.forEach(function (name, o) {
      var se = seOf(o); mu[name] = { estimate: cur.beta[o], se: se, ci_lo: cur.beta[o] - Z975 * se, ci_hi: cur.beta[o] + Z975 * se };
      tauO[name] = { tau2: t[o], n_studies: blocks.filter(function (_, b) { return blockOutcome[b] === o; }).length };
    });
    times.forEach(function (name, ti) { gamma[name] = { estimate: gCol[ti] >= 0 ? cur.beta[gCol[ti]] : 0, se: gCol[ti] >= 0 ? seOf(gCol[ti]) : 0, is_reference: name === refTime }; });
    var weak = outcomes.filter(function (name) { return tauO[name].n_studies < 5; });
    return {
      ok: true, mu: mu, gamma: gamma, tau2_by_outcome: tauO, log_likelihood: cur.ll, n_iter: iter, converged: conv,
      studies: studies, times: times, outcomes: outcomes, ref_time: refTime, bias_scale: biasScale,
      n_params: O + (nPar - O) + O,
      warning: weak.length ? "Outcome-specific variances rest on few studies for: " + weak.join(", ") + " (fewer than 5 each); a variance near 0 there is weak evidence of homogeneity." : null,
    };
  }

  var api = {
    fit: fit,
    fitOutcomeVar: fitOutcomeVar,
    DEFAULT_BIAS_MAP: DEFAULT_BIAS_MAP,
    _biasShift: _biasShift,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmEverythingModel = api;
})(typeof window !== "undefined" ? window : globalThis);
