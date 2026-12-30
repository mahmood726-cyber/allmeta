/* metareg-prediction.js - prediction interval for the true effect of a new study at a chosen moderator value,
 * carrying the uncertainty in tau^2 (random-effects meta-regression with one moderator).
 *
 * Model: y_i ~ N(b0 + b x_i + u_i, v_i), u_i ~ N(0, tau^2), v_i known.
 *
 *   tau^2:            confidence distribution from the residual Q statistic, P(tau^2 <= t) = P(chi^2_{k-2} >= Q_E(t)),
 *                     with mass P(chi^2_{k-2} >= Q_E(0)) on tau^2 = 0.
 *   new effect | t:   N(m(t), t + V(t)), m(t) and V(t) the weighted least squares prediction at x0 and its variance.
 *
 * The interval holds the middle 95% of the mixture sum_j w_j N(m_j, tau_j^2 + V_j): no random numbers. The usual interval
 * (metafor::predict, Higgins et al., Riley et al.) puts one estimate of tau^2 in and treats it as known. The idea is that of
 * Nagashima et al. (2019) and Noma & Schwarzer (arXiv:2608.26527) for a plain mean, extended here to a moderator.
 *
 * Browser: window.AlmMetaregPrediction (needs shared/rate-glmm.js). Node: module.exports.
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var D = (isNode ? require("./rate-glmm.js") : root.AlmRateGlmm)._dist, LEVELS = 200;
  function pnorm(z) { return D.pnormUpper(-z); }

  // weighted fit with weights 1/(v + t), predicted at x0
  function fit(y, x, v, t, x0) {
    var n = y.length, w = 0, mx = 0, my = 0, i, q, dx, dy, sxx = 0, sxy = 0, qe = 0;
    for (i = 0; i < n; i++) { q = 1 / (v[i] + t); w += q; mx += q * (x[i] - x[0]); my += q * (y[i] - y[0]); }
    mx /= w; my /= w;
    for (i = 0; i < n; i++) { q = 1 / (v[i] + t); dx = x[i] - x[0] - mx; dy = y[i] - y[0] - my; sxx += q * dx * dx; sxy += q * dx * dy; }
    var b = sxy / sxx, d0 = x0 - x[0] - mx;
    for (i = 0; i < n; i++) { dy = y[i] - y[0] - my - b * (x[i] - x[0] - mx); qe += dy * dy / (v[i] + t); }
    return { tau2: t, m: y[0] + my + b * d0, V: 1 / w + d0 * d0 / sxx, QE: qe };
  }
  function nodes(y, x, v, x0) {
    var df = y.length - 2, up = function (t) { return D.pchisqUpper(fit(y, x, v, t, x0).QE, df); }, p0 = up(0), out = [], f, j, u, lo, hi, m, n, t = 0;
    var unit = 1 / v.reduce(function (s, q) { return s + 1 / q; }, 0);
    if (p0 > 0) { f = fit(y, x, v, 0, x0); f.w = p0; out.push(f); }
    if (p0 >= 1) return out;
    for (j = 0; j < LEVELS; j++) {
      u = p0 + (1 - p0) * (j + 0.5) / LEVELS; lo = t; hi = Math.max(2 * t, unit);
      while (up(hi) < u) { lo = hi; hi *= 4; }
      for (n = 0; n < 50 && hi - lo > 1e-13 * hi; n++) { m = (lo + hi) / 2; if (up(m) < u) lo = m; else hi = m; }
      t = (lo + hi) / 2; f = fit(y, x, v, t, x0); f.w = (1 - p0) / LEVELS; out.push(f);
    }
    return out;
  }
  // t distribution function with df degrees of freedom (from the two-sided tail)
  function pt(z, df) { var tail = D.ptTwo(Math.abs(z), df) / 2; return z >= 0 ? 1 - tail : tail; }
  function limit(ns, p, df) {
    var cdf = df ? function (z) { return pt(z, df); } : pnorm;
    var F = function (q) { return ns.reduce(function (s, n) { return s + n.w * cdf((q - n.m) / n.s); }, 0); }, c = ns[0].m, h = ns[ns.length - 1].s, lo = c - h, hi = c + h, m, i;
    while (F(lo) > p) { h *= 2; lo = c - h; }
    while (F(hi) < p) { h *= 2; hi = c + h; }
    for (i = 0; i < 200 && hi - lo > 1e-13 * (Math.abs(lo) + Math.abs(hi) + h); i++) { m = (lo + hi) / 2; if (F(m) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  /* y: effects, v: variances, x: moderator, x0: value for the new study, level (0.95). Needs 4 studies. */
  // opts.t = true: each component is a t distribution on k-2 degrees of freedom (as the usual interval, metafor::predict with
  // test = "knha") instead of a normal; never narrower, and the default for the page. Without it the components are normal.
  function interval(y, v, x, x0, level, opts) {
    level = level == null ? 0.95 : level; var k = y.length, df = opts && opts.t ? k - 2 : 0;
    if (k < 4 || v.length !== k || x.length !== k) throw new Error("at least 4 studies are needed");
    if (!y.every(isFinite) || !x.every(isFinite) || !isFinite(x0) || !v.every(function (q) { return q > 0 && isFinite(q); })) throw new Error("effects and moderator must be numbers and variances above 0");
    if (x.every(function (q) { return q === x[0]; })) throw new Error("the moderator does not vary");
    var ns = nodes(y, x, v, x0); ns.forEach(function (n) { n.s = Math.sqrt(n.tau2 + n.V); });
    return { k: k, x0: x0, level: level, lo: limit(ns, (1 - level) / 2, df), hi: limit(ns, (1 + level) / 2, df), t: !!df, pTau0: ns[0].tau2 === 0 ? ns[0].w : 0,
      outside: x0 < Math.min.apply(null, x) || x0 > Math.max.apply(null, x) };
  }

  function rVec(a) { return "c(" + a.join(", ") + ")"; }
  function rScript(y, v, x, r) {
    return ["# Prediction interval for a new study at a moderator value, with the uncertainty in tau^2 (Ahmadmeta page 'meta-regression').",
      "# Base R only for the page's method; metafor's intervals are printed at the end if installed.",
      "yi <- " + rVec(y), "vi <- " + rVec(v), "xi <- " + rVec(x), "x0 <- " + r.x0 + "; level <- " + r.level, "",
      "predict_new <- function(y, v, x, x0, level = .95, M = 200) {",
      "  df <- length(y) - 2",
      "  fit <- function(t) { w <- 1 / (v + t); mx <- sum(w * x) / sum(w); my <- sum(w * y) / sum(w); s <- sum(w * (x - mx)^2); b <- sum(w * (x - mx) * (y - my)) / s",
      "    c(m = my + b * (x0 - mx), V = 1 / sum(w) + (x0 - mx)^2 / s, Q = sum(w * (y - my - b * (x - mx))^2)) }",
      "  up <- function(t) pchisq(fit(t)[[\"Q\"]], df, lower.tail = FALSE)   # P(tau2 <= t)",
      "  p0 <- up(0); u <- if (p0 < 1) p0 + (1 - p0) * (seq_len(M) - .5) / M else numeric(0)",
      "  solve1 <- function(q) { hi <- 1 / sum(1 / v); while (up(hi) < q) hi <- hi * 4; uniroot(function(t) up(t) - q, c(0, hi), tol = 1e-13 * hi, maxiter = 1e4)$root }",
      "  t2 <- c(0, vapply(u, solve1, 0)); w <- c(p0, rep((1 - p0) / M, length(u))); f <- vapply(t2, fit, numeric(3)); s <- sqrt(t2 + f[\"V\", ])",
      "  lim <- function(p) uniroot(function(q) sum(w * " + (r.t ? "pt((q - f[\"m\", ]) / s, df)" : "pnorm((q - f[\"m\", ]) / s)") + ") - p, range(f[\"m\", ]) + c(-1, 1) * 10 * max(s), tol = 1e-12 * max(s), maxiter = 1e4)$root",
      "  c(lo = lim((1 - level) / 2), hi = lim((1 + level) / 2))",
      "}",
      "here <- predict_new(yi, vi, xi, x0, level); page <- c(lo = " + r.lo + ", hi = " + r.hi + ")",
      "print(rbind(R = here, page = page))",
      "if (max(abs(here - page)) > 1e-6 * max(1, abs(page))) stop(\"R and the page differ\")",
      "cat(\"MATCH: R and the page agree within 1e-6\\n\")", "",
      "if (requireNamespace(\"metafor\", quietly = TRUE)) { m <- metafor::rma(yi, vi, mods = ~ xi, test = \"knha\")   # tau^2 treated as known",
      "  print(predict(m, newmods = x0, level = 100 * level)); print(try(predict(m, newmods = x0, level = 100 * level, predtype = \"riley\"))) }", ""].join("\n");
  }
  var api = { interval: interval, rScript: rScript };
  if (isNode) module.exports = api; else root.AlmMetaregPrediction = api;
})(typeof window !== "undefined" ? window : this);
