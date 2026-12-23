/* Anytime-valid check of a growing meta-analysis from symmetry alone.
 *
 * Null for a value theta: given the earlier studies, y_i - theta is symmetric about 0. That holds for any between-study
 * SD and any standard errors, as long as effects vary symmetrically around their mean. For a symmetric null the
 * log-optimal e-value against density q is 2 q(z) / (q(z) + q(-z)) (Larsson, Ramdas and Ruf, arXiv 2402.18810v4, section
 * 5.4). With q normal, mean m, variance s_i^2 = v_i + workingTau^2, that is 2 / (1 + exp(-2 m z / s_i^2)). The running
 * product, averaged over 40 fixed m of both signs, is a nonnegative martingale: it ever reaches 1 / alpha with
 * probability at most alpha. workingTau and scale tune power only. The product after k studies is at most 2^(k - 1), so
 * no finding at 5% is possible before the 6th study. Benchmark: benchmark/beyond-r/symmetry-anytime/.
 */
(function (global) {
  "use strict";
  var HALF = 20, cache = {};

  // P(|Z| <= x) by its series; good to about 1e-14 for the x < 3 used here.
  function central(x) { var t = x, s = x; for (var n = 1; n < 200; n++) { t *= x * x / (2 * n + 1); s += t; if (t < 1e-17 * s) break; } return 2 * s * Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); }
  function means(scale) {
    if (cache[scale]) return cache[scale];
    var out = [];
    for (var j = 0; j < HALF; j++) {
      var p = (j + 0.5) / HALF, lo = 0, hi = 4;
      for (var i = 0; i < 60; i++) { var m = (lo + hi) / 2; if (central(m) < p) lo = m; else hi = m; }
      out.push(scale * lo, -scale * lo);
    }
    return (cache[scale] = out);
  }
  function settings(o) {
    o = o || {};
    var s = { scale: o.scale == null ? 0.4 : o.scale, workingTau: o.workingTau == null ? 0.3 : o.workingTau, alpha: o.alpha == null ? 0.05 : o.alpha, nullValue: o.nullValue == null ? 0 : o.nullValue };
    if (!(isFinite(s.scale) && s.scale > 0)) throw new Error("The expected effect size must be a number above 0.");
    if (!(isFinite(s.workingTau) && s.workingTau >= 0)) throw new Error("The working between-study SD must be a number, 0 or more.");
    if (!(s.alpha > 0 && s.alpha < 1)) throw new Error("alpha must lie between 0 and 1.");
    return s;
  }
  function check(rows) { rows.forEach(function (r, i) { if (!isFinite(r.yi) || !(r.vi > 0) || !isFinite(r.vi)) throw new Error("Study " + (i + 1) + " needs an effect and a variance above 0."); }); }
  // log(2 / (1 + exp(-x))) without overflow
  function term(x) { return Math.LN2 - (x > 0 ? Math.log1p(Math.exp(-x)) : -x + Math.log1p(Math.exp(x))); }
  function logMean(a) { var m = Math.max.apply(null, a), s = 0; for (var i = 0; i < a.length; i++) s += Math.exp(a[i] - m); return m + Math.log(s / a.length); }

  function logEAt(rows, theta, s) {
    var ms = means(s.scale), acc = new Array(ms.length).fill(0), t2 = s.workingTau * s.workingTau;
    for (var i = 0; i < rows.length; i++) { var u = 2 * (rows[i].yi - theta) / (rows[i].vi + t2); for (var j = 0; j < ms.length; j++) acc[j] += term(ms[j] * u); }
    return logMean(acc);
  }
  function logE(rows, theta, opts) { check(rows); return logEAt(rows, theta, settings(opts)); }

  // Hull of the values not rejected. Outside the range of the data the e-value rises steadily, so each limit is one root
  // there; if the end of that range is already rejected, the range is searched inwards on a grid.
  function limits(rows, s) {
    var target = Math.log(1 / s.alpha);
    if ((rows.length - 1) * Math.LN2 <= target) return [-Infinity, Infinity];
    var ys = rows.map(function (r) { return r.yi; }), a = Math.min.apply(null, ys), b = Math.max.apply(null, ys), f = function (x) { return logEAt(rows, x, s) - target; };
    function side(edge, other, dir) {
      var out = edge, inn = edge, i;
      if (f(edge) < 0) { var step = Math.max(b - a, 0.1); do { out += dir * step; step *= 2; } while (f(out) < 0); }
      else { for (i = 1; i <= 400; i++) { inn = edge + (other - edge) * i / 400; if (f(inn) < 0) break; out = inn; } if (i > 400) return NaN; }
      for (i = 0; i < 100 && Math.abs(out - inn) > 1e-13 * Math.max(1, Math.abs(out)); i++) { var m = (out + inn) / 2; if (f(m) < 0) inn = m; else out = m; }
      return (out + inn) / 2;
    }
    return [side(a, b, -1), side(b, a, 1)];
  }
  function sequence(rows, opts) {
    check(rows); var s = settings(opts), target = Math.log(1 / s.alpha), max = -Infinity;
    return rows.map(function (_, i) {
      var part = rows.slice(0, i + 1), l = logEAt(part, s.nullValue, s), c = limits(part, s); max = Math.max(max, l);
      return { k: i + 1, logE: l, e: Math.exp(l), p: Math.min(1, Math.exp(-max)), lo: c[0], hi: c[1], crossed: l >= target };
    });
  }
  // Number of the study at which the null value is first rejected, or null.
  function firstAlert(rows, opts) {
    var s = settings(opts), ms = means(s.scale), acc = new Array(ms.length).fill(0), t2 = s.workingTau * s.workingTau, target = Math.log(1 / s.alpha);
    for (var i = 0; i < rows.length; i++) { var u = 2 * (rows[i].yi - s.nullValue) / (rows[i].vi + t2); for (var j = 0; j < ms.length; j++) acc[j] += term(ms[j] * u); if (logMean(acc) >= target) return i + 1; }
    return null;
  }
  function rng(seed) {
    var a = seed >>> 0, spare = null;
    function u() { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    return { uniform: u, normal: function () { if (spare !== null) { var s = spare; spare = null; return s; } var r = Math.sqrt(-2 * Math.log(1 - u())), th = 2 * Math.PI * u(); spare = r * Math.sin(th); return r * Math.cos(th); } };
  }
  function rScript(rows, opts) {
    var s = settings(opts), c = function (a) { return "c(" + a.join(", ") + ")"; };
    return [
      "# Anytime-valid check from symmetry alone (allmeta). Base R, no packages. Studies in date order.",
      "yi <- " + c(rows.map(function (r) { return r.yi; })), "vi <- " + c(rows.map(function (r) { return r.vi; })),
      "alpha <- " + s.alpha + "; null_value <- " + s.nullValue + "; scale <- " + s.scale + "; working_tau <- " + s.workingTau,
      "m <- scale * qnorm(0.5 + ((1:" + HALF + ") - 0.5) / " + (2 * HALF) + "); m <- c(m, -m)",
      "e_value <- function(theta, k) mean(vapply(m, function(b) exp(sum(log(2) + plogis(2 * b * (yi[1:k] - theta) / (vi[1:k] + working_tau^2), log.p = TRUE))), 0))",
      "e <- vapply(seq_along(yi), function(k) e_value(null_value, k), 0)",
      "print(data.frame(studies = seq_along(yi), e_value = e, anytime_p = pmin(1, 1 / cummax(e)), crossed = e >= 1 / alpha))",
      "k <- length(yi); r <- range(yi); f <- function(x) e_value(x, k) - 1 / alpha",
      "if (2^(k - 1) > 1 / alpha && f(r[1]) < 0 && f(r[2]) < 0) {",
      "  w <- max(diff(r), 0.1); lo <- r[1] - w; while (f(lo) < 0) lo <- lo - w; hi <- r[2] + w; while (f(hi) < 0) hi <- hi + w",
      "  cat(sprintf(\"interval now: %.8f to %.8f\\n\", uniroot(f, c(lo, r[1]), tol = 1e-12)$root, uniroot(f, c(r[2], hi), tol = 1e-12)$root))",
      "} else cat(\"interval now: unbounded, or inside the range of the study effects (see the page)\\n\")", ""
    ].join("\n");
  }
  var api = { means: means, logE: logE, sequence: sequence, firstAlert: firstAlert, rng: rng, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSymmetryAnytime = api;
})(typeof window !== "undefined" ? window : globalThis);
