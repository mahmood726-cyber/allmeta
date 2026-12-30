/* shared/multiplicative-nma.js — multiplicative-heterogeneity network
 * meta-analysis (the network generalisation of UWLS).
 *
 * Standard random-effects NMA ADDS a between-study variance τ² to every
 * contrast's sampling variance. The multiplicative model instead INFLATES all
 * sampling variances by a single overdispersion factor φ. As in the pairwise
 * case (shared/uwls.js, Stanley & Doucouliagos 2015):
 *
 *   • the relative-effect point estimates EQUAL the fixed-effect (common-effect)
 *     NMA estimates — φ does not move them;
 *   • the covariance matrix is the fixed-effect covariance × φ, so every SE is
 *     the fixed-effect SE × √φ;
 *   • φ = Q / (n − p), the residual-deviance / df ratio (UNFLOORED — like
 *     lm(); under-dispersion φ<1 is allowed and simply narrows the CIs);
 *   • confidence intervals use t_{n−p}.
 *
 * Why ship it (advanced-stats.md "NMA multiplicative fallback"): if a funnel /
 * Egger check suggests small-study effects, or the network has ≥1 small-study
 * outlier, the additive RE model can over-shrink and mis-state precision. Fit
 * the multiplicative model ALONGSIDE additive RE and prefer it when AIC favours
 * it by ≥2 (Doi et al.; the multiplicative-vs-additive selection of
 * arXiv:2601.11735). For OBSERVATIONAL networks, inverse-variance RE weights
 * amplify SE-manipulation by primary modellers (Stanley 2025) — the
 * multiplicative / UWLS estimator is the recommended primary there.
 *
 * SCOPE / BOUNDARY: contrast-based core for networks of TWO-ARM trials, where
 * the supplied contrasts are independent. Multi-arm trials induce within-trial
 * correlation between contrasts (shared-arm covariance) that this core does NOT
 * model; feed multi-arm trials as a single chosen contrast each, or use a
 * full multi-arm engine. With two-arm contrasts the fixed-effect fit and Q are
 * bit-identical to netmeta's common-effect model (see tests/test_multiplicative_nma.py).
 *
 * Verified vs R netmeta::netmeta (common-effect TE, Q) + the √φ inflation:
 *   SE_mult[i] = netmeta$seTE.common[i] * sqrt(netmeta$Q / netmeta$df.Q).
 *
 * Reference: Stanley TD, Doucouliagos H. Stat Med 2015;34(13):2116-2127
 * doi:10.1002/sim.6481 (multiplicative model). Network selection per
 * arXiv:2601.11735. Contrast-based NMA: Dias et al. 2018 (NICE DSU TSD 2/3).
 */
(function (global) {
  "use strict";

  // ---- mini matrix utilities (same conventions as nma-meta-regression.js) ----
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
  // Gauss-Jordan inverse with partial pivoting, origin/main's absolute 1e-14 pivot cutoff. It is only ever applied to
  // a RESCALED problem (see _rescaleExp below), which is what makes the page unit-invariant.
  // Test: hub/shared/tests/unit/b4-multiplicative-nma-pivot.test.mjs.
  function inverse(A) {
    var n = A.length, M = new Array(n), i, tol = 1e-14;
    for (i = 0; i < n; i++) M[i] = A[i].slice().concat(identity(n)[i]);
    for (var c = 0; c < n; c++) {
      var pivRow = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pivRow][c])) pivRow = r;
      if (Math.abs(M[pivRow][c]) < tol) throw new Error("singular network design (is the network connected?)");
      if (pivRow !== c) { var tmp = M[c]; M[c] = M[pivRow]; M[pivRow] = tmp; }
      var piv = M[c][c];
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
    return inv;
  }
  // Unit invariance (PR #827). origin/main's arithmetic -- the 1e-14 pivot cutoff above in particular -- is in the units
  // of the data: the same network was fitted at x1 and refused as "singular" at x1e8. The page now computes every fit
  // of a dataset on the dataset RESCALED by the power of two that brings its smallest sampling weight 1/max(v) into
  // [0.5, 2): sampling variances (and tau2) x 2^e2, effects x 2^(e2/2), with e2 even. That is exactly main's arithmetic
  // when the smallest weight is already in [0.5, 2) (e2 = 0: every product is by 1), and every result is scaled back by
  // an exact power of two, so effects and SEs x 2^k give exactly the x1 results scaled (up to the last bits of values
  // that land in the subnormal range). Rescaling also keeps X'WX, the log-likelihood and the tau2 search inside the
  // double range at extreme units (weights near 1e308 whose sum overflowed). Ill-conditioning beyond main's behaviour
  // on the rescaled input is out of scope. Returns e2 (0 when the variances are not usable).
  function _rescaleExp(v) {
    var vmax = 0;
    for (var i = 0; i < v.length; i++) if (v[i] > vmax) vmax = v[i];
    var wmin = 1 / vmax;
    if (!(wmin > 0 && wmin < Infinity)) return 0;
    var e = Math.floor(Math.log2(wmin));
    if (Math.pow(2, e) > wmin) e--;
    if (Math.pow(2, e + 1) <= wmin) e++;
    var k = Math.floor((e + 1) / 2);                       // wmin in [2^(2k-1), 2^(2k+1))
    return 2 * k;                                           // v x 2^(2k) puts wmin in [0.5, 2)
  }
  // x * 2^e in two exact steps, so neither factor overflows or underflows on its own.
  function _mul2(x, e) {
    var h = Math.trunc(e / 2);
    return x * Math.pow(2, h) * Math.pow(2, e - h);
  }
  function matVec(A, v) {
    var n = A.length, m = v.length, out = new Array(n);
    for (var i = 0; i < n; i++) { var s = 0; for (var j = 0; j < m; j++) s += A[i][j] * v[j]; out[i] = s; }
    return out;
  }

  // Build the contrast incidence design and fit weighted least squares at a
  // given between-study variance tau2 (tau2=0 => fixed/common effect).
  // rows: [{ trtA, trtB, yi, sei }]; treatments[0] is the reference.
  // Every basic parameter must be linked to the reference through contrasts. A disconnected design is singular
  // EXACTLY, so it is refused structurally (main's absolute pivot accepted some disconnected networks at ordinary
  // scale through a rounding-error pivot). Every row reaching here has a finite, positive weight (_fitWLS refuses others).
  function _connected(X) {
    var p = X[0].length, parent = new Array(p + 1), i, j;
    for (i = 0; i <= p; i++) parent[i] = i;                 // node p = the reference treatment
    function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
    for (i = 0; i < X.length; i++) {
      var nz = [];
      for (j = 0; j < p; j++) if (X[i][j] !== 0) nz.push(j);
      if (nz.length === 1) nz.push(p);                        // a contrast against the reference
      for (j = 1; j < nz.length; j++) parent[find(nz[j])] = find(nz[0]);
    }
    for (i = 0; i < p; i++) if (find(i) !== find(p)) return false;
    return true;
  }

  // The fit is computed on the problem rescaled by the sampling variances (the unit-invariance contract above), exactly
  // as before. A random-effects fit (tau2 > 0) whose rescaled weights 1 / (v + tau2) fall below the pivot cutoff only
  // because tau2 >> v (Codex/agy review of #827: three A-B contrasts with SE 1e-8 and tau2 ~ 1 were refused as
  // "singular") is computed again on the problem rescaled by its own variances, max(v_i, tau2) within a factor 2 of
  // v_i + tau2. That refit only happens when tau2 is above every sampling variance (otherwise the two rescalings are
  // the same one), and then every weight 1 / (v_i + tau2) lies in (1 / (2 tau2), 1 / tau2): the matrix solved is as
  // well conditioned as the unweighted design, whatever the common-effect weights are. So the refit itself is never
  // refused for the conditioning of the COMMON-effect matrix (#827 did that, and so refused a chain with SEs 1e-8 and
  // 1e-15, tau2 0.5, that main fits). What an ill-conditioned common-effect matrix does spoil is everything computed
  // from it by the normal equations -- the common-effect fit and Q(tau2) at small tau2 -- and that is handled where
  // the whole analysis is put together (_reFit below). info.refit records that a refit was needed.
  // Sums that overflow: every weight is finite, but with the smallest one in [0.5, 2) the others can lie near the top
  // of the double range (SE near 1e-154 beside SE 1), where their SUM in X'WX is Infinity. The page (and main) then
  // returned ok with estimate 0, SE 0 for that arm. A fit whose weights span 2^1000 or more (largest diagonal of X'WX
  // over smallest weight) is made by the spanning-tree solver (_fitTreeMain), which forms its sums on scaled weights
  // and does not depend on the spread of the weights; info.overflow records it.
  function _fitWLSi(X, y, v, tau2, info) {
    var e2 = _rescaleExp(v);
    try {
      return _fitAt(X, y, v, tau2, e2, _fitWLSmain);
    } catch (err) {
      if (err && err.almOverflow) {
        if (info) info.overflow = true;
        return _fitTree(X, y, v, tau2);
      }
      if (!(tau2 > 0) || !/singular/.test(err && err.message)) throw err;
      var e3 = _rescaleExp(v.concat([tau2]));
      if (e3 === e2) throw err;
      if (info) info.refit = true;
      return _fitAt(X, y, v, tau2, e3, _fitWLSmain);
    }
  }
  function _fitWLS(X, y, v, tau2) { return _fitWLSi(X, y, v, tau2, null); }
  // The same fit in the spanning-tree basis (_fitTreeMain): accurate where these normal equations are not.
  // It is rescaled by the variances it works with, max(v_i, tau2) (as the refit above): rescaled by v alone, a
  // tau2 >> v left its weights subnormal and its covariance overflowed (agy review of #982).
  function _fitTree(X, y, v, tau2) { return _fitAt(X, y, v, tau2, _rescaleExp(tau2 > 0 ? v.concat([tau2]) : v), _fitTreeMain); }
  // 1-norm condition number of the common-effect normal matrix X'WX, scaled to a unit diagonal, on the problem rescaled by 2^e2 (Infinity when
  // it cannot be inverted).
  function _condFE(X, v, e2) {
    var n = X.length, p = X[0].length, A = zeros(p, p), i, j, k;
    for (i = 0; i < n; i++) {
      var w = 1 / _mul2(v[i], e2);
      for (j = 0; j < p; j++) for (k = 0; k < p; k++) A[j][k] += X[i][j] * w * X[i][k];
    }
    var d = A.map(function (row, r) { return Math.sqrt(row[r]); });
    for (j = 0; j < p; j++) for (k = 0; k < p; k++) A[j][k] = A[j][k] / d[j] / d[k];
    var Ai;
    try { Ai = inverse(A); } catch (e) { return Infinity; }
    var n1 = function (M) { var m = 0; for (var c = 0; c < p; c++) { var s = 0; for (var r = 0; r < p; r++) s += Math.abs(M[r][c]); if (s > m) m = s; } return m; };
    return n1(A) * n1(Ai);
  }
  function _fitAt(X, y, v, tau2, e2, solve) {
    var h = e2 / 2, r, g;
    if (e2 === 0) r = solve(X, y, v, tau2);
    else r = solve(X, y.map(function (x) { return _mul2(x, h); }), v.map(function (x) { return _mul2(x, e2); }), _mul2(tau2, e2));
    g = r.g || 0; delete r.g;                               // the tree solver returns its covariance x 2^g
    if (e2 === 0 && g === 0) return r;
    return {
      beta: r.beta.map(function (x) { return _mul2(x, -h); }),
      cov: r.cov.map(function (row) { return row.map(function (x) { return _mul2(x, -e2 - g); }); }),
      Q: r.Q, w: r.w.map(function (x) { return _mul2(x, e2); }), n: r.n, p: r.p,
    };
  }

  // origin/main's weighted least squares, applied to the rescaled problem.
  function _fitWLSmain(X, y, v, tau2) {
    var n = y.length, p = X[0].length, i, j, k;
    var w = new Array(n);
    for (i = 0; i < n; i++) {
      w[i] = 1 / (v[i] + tau2);
      // A weight of 0 or Infinity in the rescaled problem: the SEs span more than the double-precision range (or a
      // variance over/underflowed). Refuse it by name rather than let it count as a link or drop it silently.
      if (!(w[i] > 0 && w[i] < Infinity))
        throw new Error("contrast " + (i + 1) + ": its sampling variance is outside the double-precision range beside the others" +
          " (the SEs span more than ~1e154); check the SEs");
    }
    if (!_connected(X)) throw new Error("singular network design (is the network connected?)");
    var XtWX = zeros(p, p), XtWy = new Array(p).fill(0);
    for (i = 0; i < n; i++) for (j = 0; j < p; j++) {
      XtWy[j] += X[i][j] * w[i] * y[i];
      for (k = 0; k < p; k++) XtWX[j][k] += X[i][j] * w[i] * X[i][k];
    }
    // Finite weights whose sum is not finite, or is within 2^24 of it: not a fit these sums can give (see _fitWLSi).
    // The test is on a ratio, largest diagonal of X'WX over smallest weight, so it does not depend on the units (the
    // rescaling leaves the smallest weight anywhere in [0.5, 2)).
    var wmin = Infinity, dmax = 0, over = false;
    for (i = 0; i < n; i++) if (w[i] < wmin) wmin = w[i];
    for (j = 0; j < p; j++) {
      if (!(XtWX[j][j] <= dmax)) dmax = XtWX[j][j];
      if (!Number.isFinite(XtWy[j])) over = true;
    }
    if (over || !(dmax / wmin < SPAN_MAX)) { var eo = new Error(RANGE_MSG); eo.almOverflow = true; throw eo; }
    var cov = inverse(XtWX);
    var beta = matVec(cov, XtWy);
    var Q = 0;
    for (i = 0; i < n; i++) {
      var fit = 0; for (j = 0; j < p; j++) fit += X[i][j] * beta[j];
      Q += w[i] * (y[i] - fit) * (y[i] - fit);
    }
    return { beta: beta, cov: cov, Q: Q, w: w, n: n, p: p };
  }
  var SPAN_MAX = Math.pow(2, 1000);
  var RANGE_MSG = "the weighted sums of the effects are outside the double-precision range (an effect is too many of its SEs away" +
    " from 0 beside the other contrasts' SEs); check the effects and SEs";

  // The same weighted least squares in a basis the weights cannot spoil. X'WX in treatment-vs-reference parameters
  // is ill conditioned whenever the weights differ widely along a path (a chain with SEs 1e-8 and 1e-15: 1e14), and
  // then the normal equations lose that many digits. Here the parameters are the contrasts theta_e along the edges
  // of the maximum-weight spanning tree of the network (Kruskal: heaviest contrasts first). A contrast that is not in
  // the tree is never heavier than any tree edge on its path, so each theta_e is determined by rows of its own weight
  // or lighter: scaled to a unit diagonal, the normal matrix in this basis has a condition number that depends on the
  // shape of the network and not on the spread of the weights. beta (treatment vs reference) is the sum of theta
  // along the tree path, the covariance T cov(theta) T', and Q is summed from residuals y - x'theta formed in the
  // tree basis. Every sum is formed with the weights x 2^-g (it cannot overflow); the covariance is returned x 2^g.
  // Used where the plain normal equations cannot be: sums that overflow (_fitWLSi) and the case described at _reTau2.
  function _fitTreeMain(X, y, v, tau2) {
    var n = y.length, p = X[0].length, i, j, k, e, w = new Array(n);
    for (i = 0; i < n; i++) {
      w[i] = 1 / (v[i] + tau2);
      if (!(w[i] > 0 && w[i] < Infinity))
        throw new Error("contrast " + (i + 1) + ": its sampling variance is outside the double-precision range beside the others" +
          " (the SEs span more than ~1e154); check the SEs");
    }
    if (!_connected(X)) throw new Error("singular network design (is the network connected?)");
    // maximum-weight spanning tree over nodes 0..p (node p = the reference; node j = parameter j)
    var ord = [], comp = new Array(p + 1), adj = [], tree = 0;
    for (i = 0; i < n; i++) ord.push(i);
    ord.sort(function (a, b) { return w[b] - w[a] || a - b; });
    for (i = 0; i <= p; i++) { comp[i] = i; adj.push([]); }
    function find(a) { while (comp[a] !== a) { comp[a] = comp[comp[a]]; a = comp[a]; } return a; }
    for (k = 0; k < n && tree < p; k++) {
      var nz = [];
      for (j = 0; j < p; j++) if (X[ord[k]][j] !== 0) nz.push(j);
      if (nz.length === 1) nz.push(p);
      if (nz.length !== 2 || find(nz[0]) === find(nz[1])) continue;
      comp[find(nz[0])] = find(nz[1]);
      adj[nz[0]].push(nz[1]); adj[nz[1]].push(nz[0]);
      tree++;
    }
    if (tree !== p) throw new Error("singular network design (is the network connected?)");
    // T[j][e] = 1 when tree edge e (named by its child node, 0..p-1) lies on the path reference -> node j
    var T = zeros(p, p), stack = [p], seen = new Array(p + 1).fill(false);
    seen[p] = true;
    while (stack.length) {
      var a = stack.pop();
      for (k = 0; k < adj[a].length; k++) {
        var c = adj[a][k];
        if (seen[c]) continue;
        seen[c] = true;
        if (a !== p) for (e = 0; e < p; e++) T[c][e] = T[a][e];
        T[c][c] = 1;
        stack.push(c);
      }
    }
    var Z = zeros(n, p), g = 2 + Math.ceil(Math.log2(n)), A = zeros(p, p), b = new Array(p).fill(0), d = new Array(p);
    for (i = 0; i < n; i++) for (e = 0; e < p; e++) { var s = 0; for (j = 0; j < p; j++) s += X[i][j] * T[j][e]; Z[i][e] = s; }
    for (i = 0; i < n; i++) {
      var wi = _mul2(w[i], -g);
      for (j = 0; j < p; j++) {
        if (Z[i][j] === 0) continue;
        b[j] += Z[i][j] * wi * y[i];
        for (k = 0; k < p; k++) A[j][k] += Z[i][j] * wi * Z[i][k];
      }
    }
    for (j = 0; j < p; j++) { d[j] = Math.sqrt(A[j][j]); if (!(d[j] > 0 && d[j] < Infinity) || !Number.isFinite(b[j])) throw new Error(RANGE_MSG); }
    for (j = 0; j < p; j++) { b[j] /= d[j]; for (k = 0; k < p; k++) A[j][k] = A[j][k] / d[j] / d[k]; }
    var Ai = inverse(A), th = matVec(Ai, b), covT = zeros(p, p), beta = new Array(p), cov = zeros(p, p), Q = 0;
    for (j = 0; j < p; j++) { th[j] /= d[j]; for (k = 0; k < p; k++) covT[j][k] = Ai[j][k] / d[j] / d[k]; }
    for (j = 0; j < p; j++) {
      var bj = 0;
      for (e = 0; e < p; e++) bj += T[j][e] * th[e];
      if (!Number.isFinite(bj)) throw new Error(RANGE_MSG);
      beta[j] = bj;
      for (k = 0; k < p; k++) {
        var cjk = 0, f;
        for (e = 0; e < p; e++) if (T[j][e] !== 0) for (f = 0; f < p; f++) cjk += T[j][e] * covT[e][f] * T[k][f];
        cov[j][k] = cjk;
      }
    }
    for (i = 0; i < n; i++) {
      var fit = 0; for (e = 0; e < p; e++) fit += Z[i][e] * th[e];
      Q += w[i] * (y[i] - fit) * (y[i] - fit);
    }
    return { beta: beta, cov: cov, Q: Q, w: w, n: n, p: p, g: g };
  }

  // Paule–Mandel τ² for the additive RE comparison: solve Q(τ²) = df.
  // τ² is in effect units squared, so every constant is relative to the data: the bracket starts at the
  // mean sampling variance times the unitless Q/df, grows by doubling, and bisection stops on a width
  // relative to the bracket. (The former hi = max(0.01, Q/df) and absolute hi - lo < 1e-12 stop returned
  // τ²/s² = 3008 instead of 0.124 when effects and SEs were multiplied by 1e-8, and a bracket that never
  // closed after 60 doublings was returned as if it were the root.)
  // Test: hub/shared/tests/unit/b4-transported-nma-pm.test.mjs.
  function _tau2_PM(X, y, v) { return _reTau2(X, y, v).tau2; }
  // Returns { tau2, acc }. The search runs on the rescaled problem (see _rescaleExp) with main's arithmetic, as before.
  // acc: the weighted sums overflow (see _fitWLSi), or the search needed a tau2 >> v refit AND the common-effect normal
  // matrix (unit diagonal) has a 1-norm condition number of 1e12 or more. #827 refused the latter as "singular": the refit itself is sound, but the normal equations
  // are not accurate for the common-effect fit and for Q(tau2) at small tau2 (agy review of #827: heavy pairs C-D, E-F
  // hung off B gave Q 4e18 where Q is 0.084). Main fits some of these networks (chain with SEs 1e-8 and 1e-15), so the
  // page now fits them too, and does it accurately: the search is run again with every Q(tau2) from the tree-basis solver.
  // Every case #827 fitted is computed exactly as before.
  function _reTau2(X, y, v) {
    var e2 = _rescaleExp(v), h = e2 / 2, yN = y, vN = v, info = { refit: false, overflow: false }, t, err = null;
    if (e2 !== 0) { yN = y.map(function (x) { return _mul2(x, h); }); vN = v.map(function (x) { return _mul2(x, e2); }); }
    try { t = _tau2_PMmain(X, yN, vN, function (t2) { return _fitWLSi(X, yN, vN, t2, info).Q; }); } catch (e) { err = e; }
    var acc = info.overflow || (info.refit && !(_condFE(X, vN, 0) < 1e12));
    if (acc) t = _tau2_PMmain(X, yN, vN, function (t2) { return _fitTree(X, yN, vN, t2).Q; });
    else if (err) throw err;
    return { tau2: e2 === 0 ? t : _mul2(t, -e2), acc: acc };
  }
  // The additive random-effects analysis as one piece: Paule-Mandel tau2 and the fit at that tau2, by the tree-basis solver
  // when _reTau2 says so (accurate: true; the caller then takes its common-effect fit from _fitTree as well).
  function _reFit(X, y, v) {
    var r = _reTau2(X, y, v);
    return { tau2: r.tau2, fit: r.acc ? _fitTree(X, y, v, r.tau2) : _fitWLS(X, y, v, r.tau2), accurate: r.acc };
  }
  // Maximum-likelihood tau2 of the additive model, used for its AIC only. AIC compares maximised likelihoods: with the
  // Paule-Mandel tau2 in the additive likelihood (as before) that model was scored below its maximum while the multiplicative
  // one was scored at its maximum (phiML = Q/n), so the verdict leaned to "multiplicative" (validation/multiplicative-nma-choice).
  // The profile likelihood can have several maxima, so it is searched on tau2 = 0, the PM value and a grid of doublings
  // from 2^-30 mean variances up to a bound no maximum can pass, then refined by bisection on the score
  // sum(w^2 r^2) - sum(w) (the envelope theorem removes beta). Works on the rescaled problem, like _reTau2.
  function _tau2_ML(X, y, v, tau2PM, accurate) {
    var e2 = _rescaleExp(v), h = e2 / 2, yN = y, vN = v, n = y.length, i;
    if (e2 !== 0) { yN = y.map(function (x) { return _mul2(x, h); }); vN = v.map(function (x) { return _mul2(x, e2); }); }
    function at(t) {                                   // { ll, score } of the profile likelihood at t, or null
      var f, w = new Array(n), ll = 0, s = 0, j;
      try { f = accurate ? _fitTree(X, yN, vN, t) : _fitWLSi(X, yN, vN, t, {}); } catch (e) { return null; }
      for (i = 0; i < n; i++) {
        var r = yN[i]; for (j = 0; j < f.beta.length; j++) r -= X[i][j] * f.beta[j];
        w[i] = 1 / (vN[i] + t);
        var z = r * Math.sqrt(w[i]);
        ll += 0.5 * (Math.log(w[i]) - z * z); s += w[i] * (z * z - 1);
      }
      return Number.isFinite(ll) ? { t: t, ll: ll, s: s } : null;
    }
    var meanV = 0; for (i = 0; i < n; i++) meanV += vN[i] / n;
    var pm = e2 === 0 ? tau2PM : _mul2(tau2PM, e2), best = at(pm), c = at(0);
    if (c && (!best || c.ll >= best.ll)) best = c;
    if (!best) return tau2PM;
    // for t above every squared residual the score is negative; at() shows it, so stop after the score has stayed negative
    // well beyond the PM value
    var top = Math.max(meanV, pm) * 1024;
    for (var g = meanV * Math.pow(2, -30); g <= top && g < Infinity; g *= 2) { c = at(g); if (c && c.ll > best.ll) best = c; }
    if (best.t > 0) {
      var lo = at(best.t / 2), hi = at(best.t * 2);
      if (lo && hi && lo.s > 0 && hi.s < 0) {
        var a = lo.t, b = hi.t;
        for (var it = 0; it < 200 && b - a > 4 * Number.EPSILON * b; it++) {
          var m = 0.5 * (a + b); c = at(m);
          if (!c) break;
          if (c.s > 0) a = m; else b = m;
        }
        c = at(0.5 * (a + b));
        if (c && c.ll >= best.ll - 1e-12 * Math.max(1, Math.abs(best.ll))) best = c;
      }
    }
    return e2 === 0 ? best.t : _mul2(best.t, -e2);
  }
  function _tau2_PMmain(X, y, v, Qat) {
    var n = y.length, p = X[0].length, df = Math.max(1, n - p);
    var q0 = Qat(0);
    if (q0 <= df) return 0;
    var meanV = 0, i;
    for (i = 0; i < n; i++) meanV += v[i];
    meanV /= n;
    var lo = 0, hi = meanV * q0 / df;
    if (!(hi > 0 && isFinite(hi))) throw new Error("Paule-Mandel tau2 has no finite positive starting scale");
    for (var g = 0; Qat(hi) > df; g++) {
      if (g >= 200 || !isFinite(2 * hi))
        throw new Error("Paule-Mandel tau2 could not be bracketed: Q(tau2) stays above its degrees of freedom");
      lo = hi; hi *= 2;
    }
    for (var it = 0; it < 200 && hi - lo > 4 * Number.EPSILON * hi; it++) {
      var mid = 0.5 * (lo + hi);
      if (Qat(mid) > df) lo = mid; else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  // Profile Gaussian log-likelihood at (beta, dispersion) for AIC. For the
  // additive model the per-row variance is v_i + tau2; for the multiplicative
  // model it is phiML * v_i with the ML phiML = Q_FE / n (NB: /n, the ML scale,
  // not the /(n−p) moment φ used for the reported SEs).
  // varOf(i) returns [f, u]: the variance is f * u (additive: [1, v_i + tau2]; multiplicative: [phiML, v_i]). Main's
  // arithmetic is kept bit for bit whenever it is representable; when (y - fit)^2 or f * u would overflow or underflow
  // (data near the ends of the double range: agy review of #827) the row is evaluated in standardized form,
  // z = (y - fit) / (sqrt(f) sqrt(u)) and log v = log f + log u, which has the same value.
  function _logLik(X, y, v, beta, varOf) {
    var n = y.length, p = beta.length, i, j, ll = 0, TWO_PI = 2 * Math.PI, TINY = 2.2250738585072014e-308;
    for (i = 0; i < n; i++) {
      var fit = 0; for (j = 0; j < p; j++) fit += X[i][j] * beta[j];
      var fu = varOf(i), vi = fu[0] * fu[1], r = y[i] - fit, r2 = r * r;
      var safe = vi >= TINY && vi < Infinity && r2 < Infinity && (r === 0 || r2 >= TINY);
      if (safe) {
        // log(2 pi v), split only when the product would overflow (v > MAX_VALUE / 2 pi): bit-identical to main otherwise
        var tpv = TWO_PI * vi, lg = tpv < Infinity ? Math.log(tpv) : Math.log(TWO_PI) + Math.log(vi);
        ll += -0.5 * (lg + r2 / vi);
      } else {
        var sd = Math.sqrt(fu[0]) * Math.sqrt(fu[1]);
        var z = Number.isFinite(r) ? r / sd : y[i] / sd - fit / sd;
        ll += -0.5 * (Math.log(TWO_PI) + Math.log(fu[0]) + Math.log(fu[1]) + z * z);
      }
    }
    return ll;
  }

  function _buildDesign(rows, treatments) {
    var p = treatments.length - 1, idx = Object.create(null), t;
    for (t = 0; t < treatments.length; t++) idx[treatments[t]] = t;
    var X = [], y = [], v = [], used = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!Number.isFinite(r.yi) || !Number.isFinite(r.sei) || r.sei <= 0) continue;
      var iA = idx[r.trtA], iB = idx[r.trtB];
      if (iA == null || iB == null || iA === iB) continue;
      var row = new Array(p).fill(0);
      if (iA > 0) row[iA - 1] = -1;   // standard contrast incidence: −1 ref-side
      if (iB > 0) row[iB - 1] = +1;   //                              +1 active-side
      var vi = r.sei * r.sei;   // a finite SE whose square overflows (>= 1.34e154) or underflows has no usable weight
      if (!(vi > 0 && vi < Infinity))
        throw new Error("contrast " + r.trtA + " vs " + r.trtB + ": SE " + r.sei + " squared is outside the double-precision range; rescale the effects and SEs");
      X.push(row); y.push(r.yi); v.push(vi); used.push(r);
    }
    return { X: X, y: y, v: v, used: used, p: p, idx: idx };
  }

  // Main entry. rows: [{trtA,trtB,yi,sei}], treatments: ordered (ref first).
  // opts.level (0.95). Returns the multiplicative fit + the additive-RE
  // comparison + AIC verdict, or { ok:false, error }.
  function fit(rows, treatments, opts) {
    opts = opts || {};
    try {
      if (!Array.isArray(rows) || !rows.length) throw new Error("no contrast rows");
      if (!Array.isArray(treatments) || treatments.length < 2) throw new Error("need >= 2 treatments");
      var d = _buildDesign(rows, treatments), p = d.p, n = d.y.length;
      if (n < p) throw new Error("under-identified: " + n + " contrasts for " + p + " basic parameters");

      // --- fixed-effect / common-effect fit (shared by both models) ---
      var fe = _fitWLSi(d.X, d.y, d.v, 0, {});
      // --- additive RE comparison (Paule–Mandel τ²). When it had to use the tree-basis solver (see _reTau2), the
      // common-effect fit is taken from that solver too.
      var ar = _reFit(d.X, d.y, d.v), tau2 = ar.tau2, re = ar.fit;
      if (ar.accurate) fe = _fitTree(d.X, d.y, d.v, 0);
      var df = Math.max(0, n - p);
      var phi = df > 0 ? fe.Q / df : 1;          // multiplicative overdispersion (moment, unfloored)
      var level = opts.level || 0.95;
      var tCrit = (global.AlmMaCore && global.AlmMaCore._qt && df > 0)
        ? global.AlmMaCore._qt(1 - (1 - level) / 2, df) : 1.959963984540054;

      // Per-treatment relative effects vs reference (multiplicative SEs).
      var effects = {};
      effects[treatments[0]] = { vs: treatments[0], estimate: 0, seFE: 0, se: 0, ciLo: 0, ciHi: 0 };
      for (var kk = 0; kk < p; kk++) {
        var est = fe.beta[kk];
        var seFE = Math.sqrt(Math.max(0, fe.cov[kk][kk]));
        var se = seFE * Math.sqrt(phi);
        effects[treatments[kk + 1]] = {
          vs: treatments[0], estimate: est, seFE: seFE, se: se,
          ciLo: est - tCrit * se, ciHi: est + tCrit * se,
        };
      }

      // --- AIC: additive vs multiplicative (both ML, +1 dispersion param) ---
      // With df = 0 (n = p: one contrast or a spanning tree) the fit is exact, Q is rounding noise, phiML = Q/n -> 0
      // and the multiplicative log-likelihood diverges: neither dispersion parameter is estimable, so no verdict.
      var llAdd = null, llMult = null, aicAdd = null, aicMult = null, dAIC = null, prefer = "not-estimable";
      var phiML = n > 0 ? fe.Q / n : 1;          // ML overdispersion for the likelihood
      var tau2ML = null;                         // ML tau2 of the additive model, for its likelihood only
      if (df > 0 && phiML > 0 && Number.isFinite(phiML)) {
        tau2ML = _tau2_ML(d.X, d.y, d.v, tau2, ar.accurate);
        var ml = tau2ML === tau2 ? re : ar.accurate ? _fitTree(d.X, d.y, d.v, tau2ML) : _fitWLS(d.X, d.y, d.v, tau2ML);
        llAdd = _logLik(d.X, d.y, d.v, ml.beta, function (i) { return [1, d.v[i] + tau2ML]; });
        llMult = _logLik(d.X, d.y, d.v, fe.beta, function (i) { return [phiML, d.v[i]]; });
        aicAdd = -2 * llAdd + 2 * (p + 1);
        aicMult = -2 * llMult + 2 * (p + 1);
        dAIC = aicAdd - aicMult;                 // >0 => multiplicative preferred
        prefer = dAIC >= 2 ? "multiplicative" : (dAIC <= -2 ? "additive" : "comparable");
      }
      // A zero ML scale has no finite Gaussian likelihood, even with positive residual df.
      if (df > 0 && (!Number.isFinite(dAIC) || dAIC === null)) {
        llAdd = llMult = aicAdd = aicMult = dAIC = null;
        prefer = "degenerate";
      }

      return {
        ok: true,
        model: "multiplicative",
        treatments: treatments, reference: treatments[0],
        effects: effects,
        Q: fe.Q, df: df, phi: phi, I2: df > 0 ? Math.max(0, (fe.Q - df) / fe.Q) : 0,
        n: n, p: p, level: level, tCrit: tCrit,
        additive: { tau2: tau2, tau2ML: tau2ML, aic: aicAdd, logLik: llAdd },
        multiplicative: { phi: phi, phiML: phiML, aic: aicMult, logLik: llMult },
        aicDiff: dAIC, prefer: prefer,
      };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  }

  var api = { fit: fit, _fitWLS: _fitWLS, _tau2_PM: _tau2_PM, _tau2_ML: _tau2_ML, _reFit: _reFit, _fitTree: _fitTree, _buildDesign: _buildDesign };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMultiplicativeNMA = api;
})(typeof window !== "undefined" ? window : globalThis);
