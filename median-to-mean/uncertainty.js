// median-to-mean/uncertainty.js -- how uncertain is a converted mean? (B8)
// The converters (Wan, Luo, Shi, estmeansd) return a point estimate. Pooling often treats SD/sqrt(n) as that mean's
// standard error, as if the study had reported its sample mean and SD. It did not: the mean was estimated from a few
// order statistics under an assumed shape. propagate() adds that uncertainty by a parametric bootstrap.
// This is not new: R's estmeansd (>= 1.0.0) has get_SE(), a parametric-bootstrap standard error for its bc, qe and mln means
// (McGrath et al.). This file was not compared with get_SE(). Steps:
//   1. fit the Box-Cox power-normal model (estmeansd's bc, McGrath et al. 2020) to the reported quantiles;
//   2. draw B samples of size n from the fitted model, take the same summary (min/median/max or Q1/median/Q3, R type-7
//      sample quantiles) and apply Luo (mean) and Wan (SD) to each;
//   3. report the standard deviation of the B converted means as the standard error of the converted mean.
// Also returns the bootstrap bias of Luo's mean under the fitted model and the bias-corrected mean (mean - bias), with its interval.
// The result is conditional on the fitted shape: it captures sampling and conversion noise, not a wrong shape.
// Seeded (mulberry32), so the same inputs always give the same answer.
(function (root) {
  "use strict";
  var E = function () { return (typeof module === "object" && module.exports) ? require("./fivenum-estmeansd.js") : root.M2MEstmeansd; };
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function normal(u) { var spare = null; return function () { if (spare !== null) { var s = spare; spare = null; return s; } var a = u() || 1e-300, b = u(), r = Math.sqrt(-2 * Math.log(a)); spare = r * Math.sin(2 * Math.PI * b); return r * Math.cos(2 * Math.PI * b); }; }
  function q7(sorted, p) { var h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]); }
  function summarise(xs, sc) { var s = xs.slice().sort(function (a, b) { return a - b; }), mx = s[s.length - 1]; return sc === "S1" ? { min: s[0], median: q7(s, 0.5), max: mx } : sc === "S3" ? { min: s[0], q1: q7(s, 0.25), median: q7(s, 0.5), q3: q7(s, 0.75), max: mx } : { q1: q7(s, 0.25), median: q7(s, 0.5), q3: q7(s, 0.75) }; }
  function sd(v) { var n = v.length, m = 0, i; for (i = 0; i < n; i++) m += v[i]; m /= n; var s = 0; for (i = 0; i < n; i++) s += (v[i] - m) * (v[i] - m); return Math.sqrt(s / (n - 1)); }
  // Monte Carlo error of the bootstrap SD: se * sqrt((kurtosis - 1) / (4 B)); heavy-tailed converters (a sample maximum) make it large
  function mcError(v) { var n = v.length, m = 0, i; for (i = 0; i < n; i++) m += v[i]; m /= n; var s2 = 0, s4 = 0; for (i = 0; i < n; i++) { var d = v[i] - m; s2 += d * d; s4 += d * d * d * d; } s2 /= n; s4 /= n; var kurt = s4 / (s2 * s2); return Math.sqrt(s2 * n / (n - 1)) * Math.sqrt(Math.max(kurt - 1, 0) / (4 * n)); }
  function mean(v) { var m = 0; for (var i = 0; i < v.length; i++) m += v[i]; return m / v.length; }
  function point(s, n, sc) {
    var X = sc === "S1" ? [s.min, s.median, s.max] : sc === "S3" ? [s.min, s.q1, s.median, s.q3, s.max] : [s.q1, s.median, s.q3], K = E();
    return { mean: K.luoMean(X, n, sc), sd: K.wanSD(X, n, sc) };
  }
  // s: { n, min, median, max } or { n, q1, median, q3 } (positive values); opts: { B (default 400), seed (default 1) }
  function propagate(s, opts) {
    opts = opts || {}; var B = opts.B || 400, K = E(), fit = K.bc(s), sc = fit.scenario;
    var n = s.n, z = normal(rng(opts.seed === undefined ? 1 : opts.seed)), l = fit.shape, means = [], sds = [], b, i, tries = 0;
    var back = function (y) { if (l === 0) return Math.exp(y); var t = l * y + 1; return t > 0 ? Math.pow(t, 1 / l) : NaN; };
    for (b = 0; b < B; b++) {
      var xs = new Array(n);
      for (i = 0; i < n; i++) { var x = NaN; while (!(x === x)) { x = back(fit.location + fit.scale * z()); if (++tries > 1e8) throw new Error("fitted model cannot be sampled"); } xs[i] = x; }
      var p = point(summarise(xs, sc), n, sc); means.push(p.mean); sds.push(p.sd);
    }
    var pt = point(s, n, sc), se = sd(means), naive = pt.sd / Math.sqrt(n), z975 = 1.959963984540054;
    if (opts.estimator === "bc") return propagateBC(s, fit, n, sc, opts, B, z, back);
    return { n: n, scenario: sc, mean: pt.mean, sd: pt.sd, seNaive: naive, seConverted: se, seMCError: mcError(means), ratio: se / naive, B: B,
      modelMean: fit.mean, modelSD: fit.sd, lambda: l, bootBias: mean(means) - fit.mean, meanCorrected: pt.mean - (mean(means) - fit.mean),
      ciCorrected: [pt.mean - (mean(means) - fit.mean) - z975 * se, pt.mean - (mean(means) - fit.mean) + z975 * se],
      ci: [pt.mean - z975 * se, pt.mean + z975 * se], ciNaive: [pt.mean - z975 * naive, pt.mean + z975 * naive],
      audit: "n=" + n + " " + (sc === "S1" ? "min/median/max" : sc === "S3" ? "min/Q1/median/Q3/max" : "Q1/median/Q3") + ": Luo mean " + pt.mean.toPrecision(6) + ", Wan SD " + pt.sd.toPrecision(6) +
        "; bootstrap bias of Luo mean " + (mean(means) - fit.mean).toPrecision(3) + "; Box-Cox power-normal fit (lambda " + l.toPrecision(4) + "), " + B + " seeded parametric-bootstrap summaries; SE of converted mean " + se.toPrecision(5) +
        " (Monte Carlo error +/-" + mcError(means).toPrecision(2) + ") versus SD/sqrt(n) " + naive.toPrecision(5) + " (x" + (se / naive).toPrecision(4) + ")." };
  }
  // Same bootstrap, but the converted mean is estmeansd's Box-Cox estimate (avoid.mc), refitted on every bootstrap summary.
  function propagateBC(s, fit, n, sc, opts, B, z, back) {
    var K = E(), est = [], fails = 0, b, i, z975 = 1.959963984540054;
    for (b = 0; b < B; b++) {
      var xs = new Array(n); for (i = 0; i < n; i++) { var x = NaN; while (!(x === x)) x = back(fit.location + fit.scale * z()); xs[i] = x; }
      try { var m = K.bc(Object.assign({ n: n }, summarise(xs, sc))).mean; if (isFinite(m)) est.push(m); else fails++; } catch (e) { fails++; }
    }
    if (est.length < B * 0.8) throw new Error("Box-Cox refit failed in " + fails + " of " + B + " bootstrap summaries");
    var se = sd(est), bias = mean(est) - fit.mean, bcMean = fit.mean;
    return { n: n, scenario: sc, estimator: "bc", mean: bcMean, seConverted: se, seMCError: mcError(est), bootBias: bias, meanCorrected: bcMean - bias, B: B, failedRefits: fails,
      ci: [bcMean - z975 * se, bcMean + z975 * se], ciCorrected: [bcMean - bias - z975 * se, bcMean - bias + z975 * se],
      audit: "n=" + n + " " + (sc === "S1" ? "min/median/max" : sc === "S3" ? "min/Q1/median/Q3/max" : "Q1/median/Q3") + ": Box-Cox mean " + bcMean.toPrecision(6) + ", " + B + " seeded bootstrap refits, SE " + se.toPrecision(5) + " (Monte Carlo error +/-" + mcError(est).toPrecision(2) + "), bootstrap bias " + bias.toPrecision(3) + (fails ? ", " + fails + " refits failed" : "") + "." };
  }
  var api = { propagate: propagate, _rng: rng, _normal: normal, _summarise: summarise, _q7: q7 };
  if (typeof module === "object" && module.exports) module.exports = api; else root.M2MUncertainty = api;
})(typeof window !== "undefined" ? window : this);
