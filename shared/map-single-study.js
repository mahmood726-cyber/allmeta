// shared/map-single-study.js -- meta-analytic-predictive (MAP) prior from ONE historical study, closed form, no MCMC (B6, beyond R).
// Method: "Meta-analytic-predictive priors based on a single study" (Weber/Roychoudhury-style normal-normal model; arXiv 2505.15502,
// read in full: section on the NNHM with k = 1, uniform prior on mu, informative prior on tau, appendix Table A1).
//   y1 ~ N(theta1, s1^2); theta1, theta2 ~ N(mu, tau^2); p(mu) flat  =>  theta2 | y1, tau ~ N(y1, s1^2 + 2 tau^2).
//   One study carries no information on tau, so p(tau | y1) = p(tau): the MAP prior is the scale mixture
//   f(theta) = integral N(theta; y1, s1^2 + 2 tau^2) p(tau) dtau.  Mean y1; variance s1^2 + 2 E[tau^2].
// Computed here by midpoint quadrature over the prior quantile of tau (N points, deterministic). ESS (ELIR, Neuenschwander et al. 2020)
// = sigma^2 * integral (f')^2 / f dtheta  (location Fisher information of the prior; sigma = unit-information SD).
// Power-prior equivalence for FIXED tau: a0 = 1 / (1 + 2 tau^2 / s1^2).
(function (root) {
  "use strict";
  var SQ2 = Math.SQRT2, LN2PI = Math.log(2 * Math.PI);
  function erf(x) { // W. J. Cody-style rational via erfc complementary; use high-accuracy series/continued fraction
    var s = x < 0 ? -1 : 1; x = Math.abs(x);
    if (x < 3) { var t = x, sum = x, k = 0; for (k = 1; k < 120; k++) { t *= -x * x / k; var term = t / (2 * k + 1); sum += term; if (Math.abs(term) < 1e-17 * Math.abs(sum)) break; } return s * 2 / Math.sqrt(Math.PI) * sum; }
    return s * (1 - erfcLarge(x));
  }
  function erfcLarge(x) { // continued fraction, x >= 3
    var f = 0; for (var k = 60; k >= 1; k--) f = k / 2 / (x + f);
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
  }
  function pnormFix(z) { if (z < -3) return 0.5 * erfcLarge(-z / SQ2); if (z > 3) return 1 - 0.5 * erfcLarge(z / SQ2); return 0.5 * (1 + erf(z / SQ2)); }
  // quantile of tau under the prior; p in (0,1)
  function qnormStd(p) { // Acklam + 1 Halley step
    var a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
      b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], x, q, r;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - 0.02425) { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    var e = pnormFix(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2); return x - u / (1 + x * u / 2);
  }
  // Prior on tau >= 0. types: halfnormal(scale), halfcauchy(scale), exponential(scale = mean), halft(scale, df > 2), lognormal(mu, sigma) given as scale=exp(mu)
  function tauQuantile(prior, u) {
    var s = prior.scale;
    switch (prior.type) {
      case "halfnormal": return s * qnormStd(0.5 + u / 2);
      case "halfcauchy": return s * Math.tan(Math.PI * u / 2);
      case "exponential": return -s * Math.log1p(-u);
      default: throw new Error("tau prior must be halfnormal, halfcauchy or exponential");
    }
  }
  function tauSecondMoment(prior) {
    var s = prior.scale;
    if (prior.type === "halfnormal") return s * s;
    if (prior.type === "exponential") return 2 * s * s;
    return Infinity; // half-Cauchy
  }
  function check(o) {
    if (!(typeof o.y1 === "number" && isFinite(o.y1))) throw new Error("y1 must be a finite number");
    if (!(o.s1 > 0 && isFinite(o.s1))) throw new Error("s1 must be positive");
    var p = o.tau; if (!p || !(p.scale > 0 && isFinite(p.scale))) throw new Error("an informative tau prior with a positive scale is required: one study carries no information on tau");
  }
  function components(o, N) { // N equal-weight components: variance v_i = s1^2 + 2 tau_i^2, tau_i = prior quantile at (i+.5)/N
    var v = new Array(N);
    for (var i = 0; i < N; i++) { var t = tauQuantile(o.tau, (i + 0.5) / N); v[i] = o.s1 * o.s1 + 2 * t * t; }
    return v;
  }
  function cdf(o, x, comps) { var s = 0; for (var i = 0; i < comps.length; i++) s += pnormFix((x - o.y1) / Math.sqrt(comps[i])); return s / comps.length; }
  function quantile(o, p, N) {
    check(o); N = N || 4000; var comps = components(o, N), sd0 = Math.sqrt(o.s1 * o.s1 + 2 * tauSecondMoment(o.tau)), lo = o.y1 - 1e3 * Math.max(o.s1, o.tau.scale), hi = o.y1 + 1e3 * Math.max(o.s1, o.tau.scale);
    for (var it = 0; it < 200; it++) { var mid = (lo + hi) / 2; if (cdf(o, mid, comps) < p) lo = mid; else hi = mid; if (hi - lo < 1e-12 * Math.max(1, Math.abs(mid))) break; }
    return (lo + hi) / 2;
  }
  function summary(o, opt) {
    check(o); opt = opt || {}; var N = opt.N || 4000, level = opt.level || 0.95, a = (1 - level) / 2;
    var m2 = tauSecondMoment(o.tau), variance = o.s1 * o.s1 + 2 * m2;
    var r = { mean: o.y1, variance: variance, sd: Math.sqrt(variance), lower: quantile(o, a, N), upper: quantile(o, 1 - a, N), median: o.y1 };
    var comps = components(o, N);
    r.pBelow = function (x) { return cdf(o, x, comps); };
    var w = comps.map(function (v) { return 1 / (1 + (v - o.s1 * o.s1) / (o.s1 * o.s1)); });
    r.meanPowerPriorWeight = w.reduce(function (s, x) { return s + x; }, 0) / w.length;       // E[a0] over the tau prior
    r.medianPowerPriorWeight = (function () { var c = w.slice().sort(function (p, q) { return p - q; }); return c[Math.floor(c.length / 2)]; })();
    if (o.sigma > 0) r.essElir = essElir(o, opt.Nteta || 4001, Math.min(N, 1500));
    return r;
  }
  // ELIR ESS = sigma^2 * integral f'^2 / f. f = mean_i N(theta; y1, v_i). Trapezoid on theta = y1 + s1 sinh(w), uniform w, out to the
  // 0.99999 predictive quantile (fine near the peak, long reach for heavy tails).
  function essElir(o, G, N) {
    var comps = components(o, N), half = Math.abs(quantile(o, 0.99999, Math.min(N, 1500)) - o.y1), W = Math.asinh(half / o.s1), h = 2 * W / (G - 1), tot = 0;
    for (var g = 0; g < G; g++) {
      var w = -W + g * h, d = o.s1 * Math.sinh(w), jac = o.s1 * Math.cosh(w), f = 0, fp = 0;
      for (var i = 0; i < N; i++) { var v = comps[i], k = Math.exp(-0.5 * d * d / v - 0.5 * (LN2PI + Math.log(v))); f += k; fp -= k * d / v; }
      f /= N; fp /= N; var val = f > 0 ? fp * fp / f * jac : 0; tot += (g === 0 || g === G - 1 ? 0.5 : 1) * val;
    }
    return o.sigma * o.sigma * tot * h;
  }
  var api = { summary: summary, quantile: quantile, essElir: function (o, G, N) { check(o); return essElir(o, G || 4001, N || 1500); }, pnorm: pnormFix, qnorm: qnormStd, tauSecondMoment: tauSecondMoment, powerPriorWeight: function (s1, tau) { return 1 / (1 + 2 * tau * tau / (s1 * s1)); } };
  if (typeof module === "object" && module.exports) module.exports = api; else root.AlmMapSingle = api;
})(typeof window !== "undefined" ? window : this);
