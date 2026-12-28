/* r2-interval.js - confidence interval for R^2, the share of between-study variance that one moderator explains.
 *
 * Model: y_i ~ N(b0 + b x_i + u_i, v_i), u_i ~ N(0, tau^2), v_i known. With s^2 = sum (x_i - mean x)^2 / (k - 1),
 * R^2 = b^2 s^2 / (b^2 s^2 + tau^2): the moderator's part of the between-study variance among studies like these.
 *
 *   tau^2:          confidence distribution from the residual Q statistic, P(tau^2 <= t) = P(chi^2_{k-2} >= Q_E(t)),
 *                   with mass P(chi^2_{k-2} >= Q_E(0)) on tau^2 = 0.
 *   b^2 | tau^2=t:  b_t^2 / V_t is noncentral chi^2_1 with noncentrality b^2 / V_t, so P(b^2 <= B) = P(chi^2_1(B/V_t) >= b_t^2/V_t),
 *                   with the remaining mass on b = 0. (b_t, V_t: weighted least squares slope and variance, weights 1/(v_i + t).)
 *
 * Then P(R^2 <= r) = sum_j w_j P(chi^2_1(r tau_j^2 / ((1 - r) s^2 V_j)) >= b_j^2 / V_j): no random numbers.
 * The limits are its quantiles. The lower limit is 0 when the data are compatible with no effect of the moderator.
 *
 * Browser: window.AlmR2Interval (needs shared/rate-glmm.js). Node: module.exports.
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var D = (isNode ? require("./rate-glmm.js") : root.AlmRateGlmm)._dist, LEVELS = 200;

  function wls(y, x, v, t) {
    var n = y.length, w = 0, mx = 0, my = 0, i, q, dx, dy, sxx = 0, sxy = 0, qe = 0;
    for (i = 0; i < n; i++) { q = 1 / (v[i] + t); w += q; mx += q * (x[i] - x[0]); my += q * (y[i] - y[0]); }
    mx /= w; my /= w;
    for (i = 0; i < n; i++) { q = 1 / (v[i] + t); dx = x[i] - x[0] - mx; dy = y[i] - y[0] - my; sxx += q * dx * dx; sxy += q * dx * dy; }
    var b = sxy / sxx;
    for (i = 0; i < n; i++) { dy = y[i] - y[0] - my - b * (x[i] - x[0] - mx); qe += dy * dy / (v[i] + t); }
    return { tau2: t, b: b, V: 1 / sxx, QE: qe };
  }
  function nodes(y, x, v) {
    var df = y.length - 2, up = function (t) { return D.pchisqUpper(wls(y, x, v, t).QE, df); }, p0 = up(0), out = [], f, j, u, lo, hi, m, n, t = 0;
    var unit = 1 / v.reduce(function (s, q) { return s + 1 / q; }, 0);
    if (p0 > 0) { f = wls(y, x, v, 0); f.w = p0; out.push(f); }
    if (p0 >= 1) return out;
    for (j = 0; j < LEVELS; j++) {
      u = p0 + (1 - p0) * (j + 0.5) / LEVELS; lo = t; hi = Math.max(2 * t, unit);
      while (up(hi) < u) { lo = hi; hi *= 4; }
      for (n = 0; n < 50 && hi - lo > 1e-13 * hi; n++) { m = (lo + hi) / 2; if (up(m) < u) lo = m; else hi = m; }
      t = (lo + hi) / 2; f = wls(y, x, v, t); f.w = (1 - p0) / LEVELS; out.push(f);
    }
    return out;
  }
  // P(chi^2_1(d^2) >= z^2) = P(|Z + d| >= z)
  function tail(d, z) { return D.pnormUpper(z - d) + D.pnormUpper(z + d); }
  // odds = R^2 / (1 - R^2)
  function cdf(ns, s2, odds) { return ns.reduce(function (s, n) { return s + n.w * tail(Math.sqrt(odds * n.tau2 / (s2 * n.V)), Math.abs(n.b) / Math.sqrt(n.V)); }, 0); }
  function limit(ns, s2, p) {
    if (cdf(ns, s2, 0) >= p) return 0;
    var lo = -40, hi = 40, i, m;                                    // log odds
    if (cdf(ns, s2, Math.exp(hi)) < p) return 1;
    for (i = 0; i < 60; i++) { m = (lo + hi) / 2; if (cdf(ns, s2, Math.exp(m)) < p) lo = m; else hi = m; }
    return 1 / (1 + Math.exp(-(lo + hi) / 2));
  }
  /* y: effects, v: variances, x: moderator, level (0.95). Needs 4 studies and a moderator that varies. */
  function interval(y, v, x, level) {
    level = level == null ? 0.95 : level; var k = y.length;
    if (k < 4 || v.length !== k || x.length !== k) throw new Error("at least 4 studies are needed");
    if (!y.every(isFinite) || !x.every(isFinite) || !v.every(function (q) { return q > 0 && isFinite(q); })) throw new Error("effects and moderator must be numbers and variances above 0");
    var m = x.reduce(function (s, q) { return s + (q - x[0]); }, 0) / k, s2 = x.reduce(function (s, q) { return s + (q - x[0] - m) * (q - x[0] - m); }, 0) / (k - 1);
    if (!(s2 > 0)) throw new Error("the moderator does not vary");
    var ns = nodes(y, x, v);
    return { k: k, level: level, lo: limit(ns, s2, (1 - level) / 2), hi: limit(ns, s2, (1 + level) / 2), pTau0: ns[0].tau2 === 0 ? ns[0].w : 0 };
  }

  function rVec(a) { return "c(" + a.join(", ") + ")"; }
  function rScript(y, v, x, r) {
    return ["# Confidence interval for R^2 of a meta-regression with one moderator (allmeta page 'meta-regression').",
      "# Base R only for the page's method; the metafor bootstrap (metafor-project.org, tips:ci_for_r2) runs at the end if installed.",
      "yi <- " + rVec(y), "vi <- " + rVec(v), "xi <- " + rVec(x), "level <- " + r.level, "",
      "r2_interval <- function(y, v, x, level = .95, M = 200) {",
      "  df <- length(y) - 2; s2 <- var(x)",
      "  fit <- function(t) { w <- 1 / (v + t); xc <- x - sum(w * x) / sum(w); yc <- y - sum(w * y) / sum(w); b <- sum(w * xc * yc) / sum(w * xc^2)",
      "    c(b = b, V = 1 / sum(w * xc^2), Q = sum(w * (yc - b * xc)^2)) }",
      "  up <- function(t) pchisq(fit(t)[[\"Q\"]], df, lower.tail = FALSE)   # P(tau2 <= t)",
      "  p0 <- up(0); u <- if (p0 < 1) p0 + (1 - p0) * (seq_len(M) - .5) / M else numeric(0)",
      "  solve1 <- function(q) { hi <- 1 / sum(1 / v); while (up(hi) < q) hi <- hi * 4; uniroot(function(t) up(t) - q, c(0, hi), tol = 1e-13 * hi, maxiter = 1e4)$root }",
      "  t2 <- c(0, vapply(u, solve1, 0)); w <- c(p0, rep((1 - p0) / M, length(u))); f <- vapply(t2, fit, numeric(3)); z <- abs(f[\"b\", ]) / sqrt(f[\"V\", ])",
      "  cdf <- function(odds) { d <- sqrt(odds * t2 / (s2 * f[\"V\", ])); sum(w * (pnorm(d - z) + pnorm(-d - z))) }   # P(R2 <= odds / (1 + odds))",
      "  lim <- function(p) if (cdf(0) >= p) 0 else if (cdf(exp(40)) < p) 1 else plogis(uniroot(function(l) cdf(exp(l)) - p, c(-40, 40), tol = 1e-12)$root)",
      "  c(lo = lim((1 - level) / 2), hi = lim((1 + level) / 2))",
      "}",
      "here <- r2_interval(yi, vi, xi, level); page <- c(lo = " + r.lo + ", hi = " + r.hi + ")",
      "print(rbind(R = here, page = page))",
      "if (max(abs(here - page)) > 1e-6) stop(\"R and the page differ\")",
      "cat(\"MATCH: R and the page agree within 1e-6\\n\")", "",
      "if (requireNamespace(\"metafor\", quietly = TRUE) && requireNamespace(\"boot\", quietly = TRUE)) { set.seed(1234); dat <- data.frame(yi, vi, xi)",
      "  f <- function(d, i) { r <- try(suppressWarnings(metafor::rma(yi, vi, mods = ~ xi, data = d[i, ])), silent = TRUE); if (inherits(r, \"try-error\") || is.null(r$R2)) NA else r$R2 }",
      "  print(try(boot::boot.ci(boot::boot(dat, f, R = 1000), conf = level, type = c(\"perc\", \"bca\")))) }   # percent", ""].join("\n");
  }
  var api = { interval: interval, rScript: rScript, _nodes: nodes };
  if (isNode) module.exports = api; else root.AlmR2Interval = api;
})(typeof window !== "undefined" ? window : this);
