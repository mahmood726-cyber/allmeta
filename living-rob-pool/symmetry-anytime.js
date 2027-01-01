/* Anytime-valid check of a growing meta-analysis from symmetry alone.
 *
 * Null for a value theta: given the earlier studies, y_i - theta is symmetric about 0. That holds for any between-study
 * SD, provided symmetry also holds conditional on the supplied variance (or that variance is fixed in advance).
 * Study order and tuning must be fixed without using observed effects. For a symmetric null the
 * log-optimal e-value against density q is 2 q(z) / (q(z) + q(-z)) (Larsson, Ramdas and Ruf, arXiv 2402.18810v4, section
 * 5.4). With q normal, mean m, variance s_i^2 = v_i + workingTau^2, that is 2 / (1 + exp(-2 m z / s_i^2)). The running
 * product, averaged over 40 fixed m of both signs, is a nonnegative martingale: it ever reaches 1 / alpha with
 * probability at most alpha. workingTau and scale tune power only. The product after k studies is at most 2^(k - 1), so
 * no finding at 5% is possible before the 6th study. This concerns the mixture, not each individual product.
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
    return (cache[scale] = Object.freeze(out));
  }
  function settings(o) {
    o = o || {};
    var s = { scale: o.scale == null ? 0.4 : o.scale, workingTau: o.workingTau == null ? 0.3 : o.workingTau, alpha: o.alpha == null ? 0.05 : o.alpha, nullValue: o.nullValue == null ? 0 : o.nullValue };
    if (!(Number.isFinite(s.scale) && s.scale > 0)) throw new Error("The expected effect size must be a number above 0.");
    if (!(Number.isFinite(s.workingTau) && s.workingTau >= 0 && Number.isFinite(s.workingTau * s.workingTau))) throw new Error("The working between-study SD must be a number, 0 or more.");
    if (!(Number.isFinite(s.alpha) && s.alpha > 0 && s.alpha < 1)) throw new Error("alpha must lie between 0 and 1.");
    if (!Number.isFinite(s.nullValue)) throw new Error("The null effect must be finite.");
    return s;
  }
  function check(rows) { rows.forEach(function (r, i) { if (!r || !Number.isFinite(r.yi) || !(r.vi > 0) || !Number.isFinite(r.vi)) throw new Error("Study " + (i + 1) + " needs an effect and a variance above 0."); }); }
  // log(2 / (1 + exp(-x))) without overflow
  function term(x) { return Math.LN2 - (x > 0 ? Math.log1p(Math.exp(-x)) : -x + Math.log1p(Math.exp(x))); }
  function logMean(a) { var m = Math.max.apply(null, a), s = 0; if (m === -Infinity) return m; for (var i = 0; i < a.length; i++) s += Math.exp(a[i] - m); return m + Math.log(s / a.length); }

  function logProducts(rows, theta, s) {
    var ms = means(s.scale), acc = new Array(ms.length).fill(0), t2 = s.workingTau * s.workingTau;
    for (var i = 0; i < rows.length; i++) { var u = 2 * (rows[i].yi - theta) / (rows[i].vi + t2); for (var j = 0; j < ms.length; j++) acc[j] += term(ms[j] * u); }
    return acc;
  }
  function logEAt(rows, theta, s) { return logMean(logProducts(rows, theta, s)); }
  function logE(rows, theta, opts) { check(rows); if (!Number.isFinite(theta)) throw new Error("The null effect must be finite."); return logEAt(rows, theta, settings(opts)); }

  // Hull of the values not rejected. Outside the range of the data the e-value rises steadily, so each limit is one root
  // there. Inside the range, discard a region only if a lower bound on every component proves rejection
  // throughout it. A finite grid can miss narrow accepted regions and would invalidate coverage.
  function limits(rows, s) {
    var target = Math.log(1 / s.alpha);
    if ((rows.length - 1) * Math.LN2 <= target) return [-Infinity, Infinity];
    var ys = rows.map(function (r) { return r.yi; }), a = Math.min.apply(null, ys), b = Math.max.apply(null, ys), f = function (x) { return logEAt(rows, x, s) - target; };
    function side(edge, other, dir) {
      var out = edge, inn = edge, i;
      if (f(edge) < 0) {
        var step = Math.max(b - a, 0.1);
        do { out += dir * step; step *= 2; if (!Number.isFinite(out)) return dir * Infinity; } while (f(out) < 0);
      } else {
        var budget = 10000;
        function search(x, y, px, py) {
          // Each product is monotone in theta. Their componentwise minima give a lower bound on the mixture.
          if (logMean(px.map(function (v, j) { return Math.min(v, py[j]); })) > target + 1e-12) return NaN;
          if (--budget <= 0 || Math.abs(y - x) <= 1e-12 * Math.max(1, Math.abs(x), Math.abs(y))) return x;
          var mid = x / 2 + y / 2, pm = logProducts(rows, mid, s);
          var near = search(x, mid, px, pm);
          return Number.isNaN(near) ? search(mid, y, pm, py) : near;
        }
        return search(edge, other, logProducts(rows, edge, s), logProducts(rows, other, s));
      }
      for (i = 0; i < 100 && Math.abs(out - inn) > 1e-13 * Math.max(1, Math.abs(out)); i++) { var m = (out + inn) / 2; if (f(m) < 0) inn = m; else out = m; }
      return out; // Round outwards so the numerical hull is conservative.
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
    check(rows);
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
    check(rows);
    var s = settings(opts), c = function (a) { return "c(" + a.join(", ") + ")"; };
    return [
      "# Anytime-valid check from symmetry alone (allmeta). Base R, no packages. Studies in date order.",
      "yi <- " + c(rows.map(function (r) { return r.yi; })), "vi <- " + c(rows.map(function (r) { return r.vi; })),
      "alpha <- " + s.alpha + "; null_value <- " + s.nullValue + "; scale <- " + s.scale + "; working_tau <- " + s.workingTau,
      "m <- scale * qnorm(0.5 + ((1:" + HALF + ") - 0.5) / " + (2 * HALF) + "); m <- c(m, -m)",
      "products <- function(theta, k) vapply(m, function(b) sum(log(2) + plogis(2 * b * (yi[seq_len(k)] - theta) / (vi[seq_len(k)] + working_tau^2), log.p = TRUE)), 0)",
      "log_mean <- function(p) { a <- max(p); if (a == -Inf) return(a); a + log(mean(exp(p - a))) }",
      "log_e <- function(theta, k) log_mean(products(theta, k))",
      "interval <- function(k) {",
      "  target <- log(1 / alpha); if ((k - 1) * log(2) <= target) return(c(-Inf, Inf))",
      "  r <- range(yi[seq_len(k)]); f <- function(x) log_e(x, k) - target",
      "  side <- function(edge, other, direction) {",
      "    if (f(edge) < 0) {",
      "      out <- edge; step <- max(diff(r), 0.1)",
      "      repeat { out <- out + direction * step; step <- step * 2; if (!is.finite(out)) return(out); if (f(out) >= 0) break }",
      "      return(uniroot(f, sort(c(out, edge)), tol = 1e-12)$root)",
      "    }",
      "    budget <- 10000L",
      "    search <- function(x, y, px, py) {",
      "      if (log_mean(pmin(px, py)) > target + 1e-12) return(NA_real_)",
      "      budget <<- budget - 1L; if (budget <= 0L || abs(y - x) <= 1e-12 * max(1, abs(x), abs(y))) return(x)",
      "      mid <- x / 2 + y / 2; pm <- products(mid, k); near <- search(x, mid, px, pm)",
      "      if (is.na(near)) search(mid, y, pm, py) else near",
      "    }",
      "    search(edge, other, products(edge, k), products(other, k))",
      "  }",
      "  c(side(r[1], r[2], -1), side(r[2], r[1], 1))",
      "}",
      "le <- vapply(seq_along(yi), function(k) log_e(null_value, k), 0)",
      "ci <- t(vapply(seq_along(yi), interval, c(0, 0)))",
      "result <- data.frame(studies = seq_along(yi), e_value = exp(le), anytime_p = pmin(1, exp(-cummax(le))), lo = ci[,1], hi = ci[,2], crossed = le >= log(1 / alpha))",
      "print(result, digits = 12)", ""
    ].join("\n");
  }
  var api = { means: means, logE: logE, sequence: sequence, firstAlert: firstAlert, rng: rng, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSymmetryAnytime = api;
})(typeof window !== "undefined" ? window : globalThis);
