/* validation/multivariate-few-studies/refined.js -- small-sample inference for the two pooled means at the page's fitted between-study matrix G.
 *   refined   Jackson & Riley 2014 (doi:10.1002/sim.5957): covariance times H2, t and F with N - p = 2k - 2 df, where
 *             H2 = sum r_i' (S_i + G)^-1 r_i / (N - p)
 *   study     covariance unchanged, t and F with k - 1 df (one df per study, less one)
 * Point estimates are those of the REML fit. compute(rows, fit, levelPct): rows { y, v, cov }. Pure, no DOM.
 */
(function (root) {
  'use strict';
  function stats() { return root.AlmStats || require('../../shared/stats-qt.js'); }
  // Inverse of a symmetric 2x2 matrix held as [11, 12, 22].
  function inv(a, b, d) { var t = a * d - b * b; return t > 0 && isFinite(t) ? [d / t, -b / t, a / t] : null; }
  // Upper tail of F(2, d): closed form.
  function f2(x, d) { return Math.pow(1 + 2 * x / d, -d / 2); }
  function refuse(reason) { return { status: 'refused', reason: reason }; }
  function compute(rows, fit, levelPct) {
    var k = rows.length, level = Number(levelPct), S = stats();
    if (!(level >= 1 && level <= 99.9)) return refuse('Confidence level must be from 1 to 99.9.');
    if (k < 2) return refuse('at least two studies are needed.');
    var A = [0, 0, 0], h = [0, 0], q = 0, W = [], i;
    for (i = 0; i < k; i++) {
      var r = rows[i], w = inv(r.v[0] + fit.G[0][0], r.cov + fit.G[0][1], r.v[1] + fit.G[1][1]);
      if (!w) return refuse('a study covariance matrix is not positive definite.');
      W.push(w); A[0] += w[0]; A[1] += w[1]; A[2] += w[2];
      h[0] += w[0] * r.y[0] + w[1] * r.y[1]; h[1] += w[1] * r.y[0] + w[2] * r.y[1];
    }
    var V = inv(A[0], A[1], A[2]);
    if (!V) return refuse('the means are not estimable.');
    var mu = [V[0] * h[0] + V[1] * h[1], V[1] * h[0] + V[2] * h[1]];
    for (i = 0; i < k; i++) {
      var a = rows[i].y[0] - mu[0], b = rows[i].y[1] - mu[1];
      q += W[i][0] * a * a + 2 * W[i][1] * a * b + W[i][2] * b * b;
    }
    var H2 = q / (2 * k - 2);
    if (!(H2 > 0) || !isFinite(H2)) return refuse('the studies show no variation, so the scaling factor cannot be used.');
    function block(scale, df) {
      var crit = S.qt(1 - (1 - level / 100) / 2, df), c = [V[0] * scale, V[1] * scale, V[2] * scale], X = inv(c[0], c[1], c[2]);
      function one(est, v) {
        var se = Math.sqrt(v), t = est / se;
        return { est: est, se: se, t: t, p: 2 * (1 - S.pt(Math.abs(t), df)), lower: est - crit * se, upper: est + crit * se };
      }
      var F = X ? (mu[0] * mu[0] * X[0] + 2 * mu[0] * mu[1] * X[1] + mu[1] * mu[1] * X[2]) / 2 : NaN;
      return { df: df, means: [one(mu[0], c[0]), one(mu[1], c[2])], difference: one(mu[0] - mu[1], c[0] + c[2] - 2 * c[1]),
               joint: { F: F, df1: 2, df2: df, p: f2(F, df) } };
    }
    return { status: 'ok', k: k, level: level, H2: H2, refined: block(H2, 2 * k - 2), study: block(1, k - 1) };
  }
  var api = { compute: compute };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmMvRefined = api;
})(typeof window === 'object' ? window : globalThis);
