/* rve-meta/cwb.js -- cluster wild bootstrap for the correlated-effects (CORR) working model.
 * Joshi, Pustejovsky & Beretvas (2022), Research Synthesis Methods, doi:10.1002/jrsm.1554; the test is that of
 * wildmeta::Wald_test_cwb(adjust = "CR0", type = "CR0", test = "Naive-F", auxiliary_dist = "Rademacher"):
 *   1. fit the null model (tested coefficients fixed) and take its residuals e_j for each cluster j;
 *   2. draw signs s_j = +1/-1, form s_j e_j, refit the full model (tau^2 re-estimated) and compute the CR0 Wald F;
 *   3. p = share of draws whose F is at least as large as the observed F.
 * Differences from wildmeta 0.3.2:
 *   - with few clusters every sign pattern is used, so p is exact: no simulation error and no seed. s and -s give
 *     the same F, so 2^(m-1) patterns suffice. Above the limit, seeded random patterns are drawn;
 *   - ties count (>=) and, for random patterns, the observed one is included: p = (1 + #)/(1 + B). p is never 0;
 *   - a confidence interval for one coefficient, from inverting the test (wildmeta gives p-values only).
 *
 * Every quantity depends on the outcomes only through X_j'e_j and e_j'e_j, so one pattern costs O(m p^2) whatever
 * the number of effects. rows: [{ cluster, yi, vi, X: [1, ...] }] as shared/rve.js. Pure functions, no DOM.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmRveCwb = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  function zeros(p) { var a = []; for (var i = 0; i < p; i++) a.push(new Array(p).fill(0)); return a; }
  // Cholesky solve of a symmetric positive definite system; returns null when it is not positive definite.
  function cholesky(A) {
    var n = A.length, L = zeros(n), i, j, k, s;
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      s = A[i][j];
      for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 1e-13 * A[i][i])) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return L;
  }
  function solve(L, b) {
    var n = b.length, x = b.slice(), i, k;
    for (i = 0; i < n; i++) { for (k = 0; k < i; k++) x[i] -= L[i][k] * x[k]; x[i] /= L[i][i]; }
    for (i = n - 1; i >= 0; i--) { for (k = i + 1; k < n; k++) x[i] -= L[k][i] * x[k]; x[i] /= L[i][i]; }
    return x;
  }
  function inverse(L) {
    var n = L.length, out = zeros(n), j, i, e, c;
    for (j = 0; j < n; j++) { e = new Array(n).fill(0); e[j] = 1; c = solve(L, e); for (i = 0; i < n; i++) out[i][j] = c[i]; }
    return out;
  }

  // Design constants of one model: clusters with S = X'X, u = X'1, mean variance and size (outcome-free).
  function design(clusters, cols, rho) {
    var p = cols.length, m = clusters.length, prelim = zeros(p), num1 = zeros(p), num2 = zeros(p), den = zeros(p), sw = 0;
    var C = clusters.map(function (c) {
      var S = zeros(p), u = new Array(p).fill(0), k = c.y.length, w = 1 / (k * c.vbar);
      c.X.forEach(function (x) { for (var a = 0; a < p; a++) { u[a] += x[cols[a]]; for (var b = 0; b < p; b++) S[a][b] += x[cols[a]] * x[cols[b]]; } });
      for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) {
        prelim[a][b] += w * S[a][b]; num1[a][b] += w / k * S[a][b]; num2[a][b] += w / k * u[a] * u[b]; den[a][b] += w * w * u[a] * u[b];
      }
      sw += k * w;
      return { S: S, k: k, vbar: c.vbar, w: w };
    });
    var L = cholesky(prelim);
    if (!L) return null;
    var M = inverse(L);
    function tr(A) { var s = 0; for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) s += M[a][b] * A[a][b]; return s; }
    return { p: p, m: m, C: C, L: L, minus: m - (1 - rho) * tr(num1) - rho * tr(num2), den: sw - tr(den) };
  }
  // Fit from sufficient statistics: t[j] = X_j'y_j, yy[j] = y_j'y_j. Returns { beta, w, L, tau2 }.
  function fit(D, t, yy) {
    var p = D.p, m = D.m, r = new Array(p).fill(0), q = 0, j, a, b;
    for (j = 0; j < m; j++) { q += D.C[j].w * yy[j]; for (a = 0; a < p; a++) r[a] += D.C[j].w * t[j][a]; }
    var b0 = solve(D.L, r);
    for (a = 0; a < p; a++) q -= b0[a] * r[a];
    var tau2 = Math.max(0, (q - D.minus) / D.den), A = zeros(p), w = [];
    r.fill(0);
    for (j = 0; j < m; j++) {
      w[j] = 1 / (D.C[j].k * (D.C[j].vbar + tau2));
      for (a = 0; a < p; a++) { r[a] += w[j] * t[j][a]; for (b = 0; b <= a; b++) A[a][b] += w[j] * D.C[j].S[a][b]; }
    }
    var L = cholesky(A);
    if (!L) return null;
    return { beta: solve(L, r), w: w, L: L, tau2: tau2 };
  }
  // CR0 Wald F of beta[test] = 0 (test: positions in the full design).
  function waldF(D, t, yy, test) {
    var f = fit(D, t, yy), p = D.p, q = test.length, V = zeros(q), j, a, b, i, u, g;
    if (!f) return NaN;
    var rowsM = test.map(function (c) { var e = new Array(p).fill(0); e[c] = 1; return solve(f.L, e); });
    for (j = 0; j < D.m; j++) {
      u = t[j].slice();
      for (a = 0; a < p; a++) for (b = 0; b < p; b++) u[a] -= D.C[j].S[a][b] * f.beta[b];
      g = rowsM.map(function (row) { var s = 0; for (i = 0; i < p; i++) s += row[i] * u[i]; return s * f.w[j]; });
      for (a = 0; a < q; a++) for (b = 0; b < q; b++) V[a][b] += g[a] * g[b];
    }
    var L = cholesky(V), be = test.map(function (c) { return f.beta[c]; });
    if (!L) return NaN;
    var x = solve(L, be), s = 0;
    for (a = 0; a < q; a++) s += be[a] * x[a];
    return s / q;
  }

  function prepare(rows, rho) {
    var map = new Map(), p = rows[0].X.length;
    rows.forEach(function (r) {
      if (!map.has(r.cluster)) map.set(r.cluster, { y: [], v: [], X: [] });
      var c = map.get(r.cluster); c.y.push(r.yi); c.v.push(r.vi); c.X.push(r.X);
    });
    var clusters = Array.from(map.values());
    clusters.forEach(function (c) { c.vbar = c.v.reduce(function (a, b) { return a + b; }, 0) / c.v.length; });
    if (clusters.length <= p) throw new Error('The bootstrap needs more clusters than coefficients.');
    var all = []; for (var i = 0; i < p; i++) all.push(i);
    var full = design(clusters, all, rho);
    if (!full) throw new Error('The predictors are collinear.');
    return { clusters: clusters, p: p, all: all, rho: rho, full: full };
  }
  function stats(clusters, cols, ys) {
    return {
      t: clusters.map(function (c, j) { return cols.map(function (a) { var s = 0; for (var i = 0; i < ys[j].length; i++) s += c.X[i][a] * ys[j][i]; return s; }); }),
      yy: ys.map(function (y) { return y.reduce(function (s, v) { return s + v * v; }, 0); })
    };
  }
  function rng(seed) {                                                          // mulberry32
    var s = seed | 0;
    return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // test: tested coefficient positions; value: hypothesised values (default 0).
  // opts: { rho = 0.8, maxExact = 14 clusters, draws = 1999, seed = 1, keep }
  function testCoefficients(rows, test, value, opts) {
    opts = opts || {};
    return runTest(prepare(rows, opts.rho === undefined ? 0.8 : opts.rho), test, value, opts);
  }
  function runTest(P, test, value, opts) {
    var keepCols = P.all.filter(function (c) { return test.indexOf(c) < 0; }), m = P.clusters.length;
    var ys = P.clusters.map(function (c) {
      return c.y.map(function (y, i) { return y - test.reduce(function (s, t, k) { return s + (value ? value[k] : 0) * c.X[i][t]; }, 0); });
    });
    var res = ys;
    if (keepCols.length) {
      P.nulls = P.nulls || {};
      var key = keepCols.join(), D0 = P.nulls[key] || (P.nulls[key] = design(P.clusters, keepCols, P.rho));
      if (!D0) throw new Error('The predictors are collinear.');
      var s0 = stats(P.clusters, keepCols, ys), f0 = fit(D0, s0.t, s0.yy);
      res = P.clusters.map(function (c, j) { return ys[j].map(function (y, i) { return y - keepCols.reduce(function (s, a, k) { return s + c.X[i][a] * f0.beta[k]; }, 0); }); });
    }
    var st = stats(P.clusters, P.all, res), obs = waldF(P.full, st.t, st.yy, test), tol = 1e-9 * Math.abs(obs);
    if (!isFinite(obs)) throw new Error('The test statistic cannot be computed (the robust covariance is singular). Test fewer coefficients at once.');
    var exact = m <= (opts.maxExact || 14), B = exact ? Math.pow(2, m - 1) : (opts.draws || 1999), hits = 0, bad = 0, F = opts.keep ? [] : null;
    var rand = rng(opts.seed === undefined ? 1 : opts.seed), t = st.t.map(function (r) { return r.slice(); }), b, j, a, sgn, f;
    for (b = 0; b < B; b++) {
      for (j = 0; j < m; j++) {
        sgn = exact ? (j === m - 1 ? 1 : (b >> j) & 1 ? -1 : 1) : (rand() < 0.5 ? -1 : 1);
        for (a = 0; a < P.p; a++) t[j][a] = sgn * st.t[j][a];
      }
      f = waldF(P.full, t, st.yy, test);
      if (!isFinite(f)) { bad++; continue; }
      if (f >= obs - tol) hits++;
      if (F) F.push(f);
    }
    // Patterns whose robust covariance is singular count as at least as extreme (conservative).
    return { F: obs, q: test.length, m: m, exact: exact, patterns: B, singular: bad,
             p: exact ? (hits + bad) / B : (1 + hits + bad) / (1 + B), distribution: F };
  }

  // Test-inversion interval for one coefficient: the values not rejected at 1 - level, searched outwards from the
  // estimate. An endpoint is null when the test never rejects within 1000 SE (too few clusters for this level).
  // A generator, one test per step, so that a page can stay responsive; interval() runs it to the end.
  function* intervalSteps(rows, coef, level, opts) {
    opts = opts || {};
    var P = prepare(rows, opts.rho === undefined ? 0.8 : opts.rho), alpha = 1 - (level || 0.95);
    var st = stats(P.clusters, P.all, P.clusters.map(function (c) { return c.y; })), f = fit(P.full, st.t, st.yy);
    var est = f.beta[coef], se = Math.abs(est) / Math.sqrt(waldF(P.full, st.t, st.yy, [coef])), ends = [];
    if (!(se > 0) || !isFinite(se)) throw new Error('The standard error of this coefficient cannot be computed.');
    function rejected(b) { return runTest(P, [coef], [b], opts).p <= alpha + 1e-12; }
    for (var dir = -1; dir <= 1; dir += 2) {
      var lo = 0, hi = 2, i, mid, open = false;
      while (!rejected(est + dir * hi * se)) { lo = hi; hi *= 1.7; if (hi > 1000) { open = true; break; } yield; }
      for (i = 0; i < 14 && !open; i++) { mid = (lo + hi) / 2; if (rejected(est + dir * mid * se)) hi = mid; else lo = mid; yield; }
      ends.push(open ? null : est + dir * hi * se);
    }
    return { estimate: est, se0: se, lower: ends[0], upper: ends[1], level: 1 - alpha };
  }
  function interval(rows, coef, level, opts) {
    var g = intervalSteps(rows, coef, level, opts), r;
    do { r = g.next(); } while (!r.done);
    return r.value;
  }
  return { test: testCoefficients, interval: interval, intervalSteps: intervalSteps };
});
