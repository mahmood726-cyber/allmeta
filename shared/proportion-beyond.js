/* proportion-beyond.js - share of true effects beyond a threshold in a random-effects meta-analysis, with an interval.
 *
 * Model: y_i ~ N(theta_i, s_i^2), theta_i ~ N(mu, tau^2), s_i known. The share of true effects above c is
 * p = Phi((mu - c) / tau). Both mu and tau are uncertain, and so is p.
 *
 *   tau^2:        confidence distribution from the generalised Q statistic, P(tau^2 <= t) = P(chi^2_{k-1} >= Q(t)),
 *                 Q(t) = sum (y_i - mu(t))^2 / (s_i^2 + t). It puts mass P(chi^2_{k-1} >= Q(0)) on tau^2 = 0.
 *                 (The Q-profile interval of Viechtbauer 2007 is its 2.5% and 97.5% points.)
 *   mu | tau^2=t: N(mu(t), V(t)), V(t) = 1 / sum 1 / (s_i^2 + t).
 *
 * Then P(p <= Phi(z)) = sum_j w_j Phi((c + tau_j z - mu_j) / sqrt(V_j)): no random numbers. Limits: quantiles of p.
 * At tau^2 = 0 every true effect equals mu, so p is 0 or 1 there.
 *
 * Browser: window.AlmProportionBeyond (needs shared/rate-glmm.js). Node: module.exports.
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var D = (isNode ? require("./rate-glmm.js") : root.AlmRateGlmm)._dist;
  function pnorm(z) { return D.pnormUpper(-z); }
  var LEVELS = 200;

  function gls(y, v, t) {
    var w = 0, m = 0, q = 0, i, a;
    for (i = 0; i < y.length; i++) { a = 1 / (v[i] + t); w += a; m += a * (y[i] - y[0]); }
    m /= w;
    for (i = 0; i < y.length; i++) { a = y[i] - y[0] - m; q += a * a / (v[i] + t); }
    return { mu: m + y[0], V: 1 / w, Q: q };
  }

  function nodes(y, v) {
    var df = y.length - 1, g0 = gls(y, v, 0), p0 = D.pchisqUpper(g0.Q, df), out = [], j, n, u, lo, hi, mid, g, t;
    var unit = 1 / v.reduce(function (s, x) { return s + 1 / x; }, 0);
    if (p0 > 0) out.push({ w: p0, tau2: 0, mu: g0.mu, V: g0.V });
    if (p0 >= 1) return out;
    t = 0;
    for (j = 0; j < LEVELS; j++) {
      u = p0 + (1 - p0) * (j + 0.5) / LEVELS;
      lo = t; hi = Math.max(2 * t, unit);
      while (D.pchisqUpper(gls(y, v, hi).Q, df) < u) { lo = hi; hi *= 4; }
      for (n = 0; n < 50 && hi - lo > 1e-13 * hi; n++) { mid = (lo + hi) / 2; if (D.pchisqUpper(gls(y, v, mid).Q, df) < u) lo = mid; else hi = mid; }
      t = (lo + hi) / 2; g = gls(y, v, t);
      out.push({ w: (1 - p0) / LEVELS, tau2: t, mu: g.mu, V: g.V });
    }
    return out;
  }

  // P(share above c <= Phi(z))
  function cdf(ns, c, z) {
    var s = 0;
    for (var i = 0; i < ns.length; i++) s += ns[i].w * pnorm((c + (ns[i].tau2 > 0 ? Math.sqrt(ns[i].tau2) * z : 0) - ns[i].mu) / Math.sqrt(ns[i].V));
    return s;
  }
  function limit(ns, c, p) {
    var a = -38, b = 38, m, i;
    if (cdf(ns, c, a) >= p) return 0;
    if (cdf(ns, c, b) < p) return 1;
    for (i = 0; i < 60; i++) { m = (a + b) / 2; if (cdf(ns, c, m) < p) a = m; else b = m; }
    return pnorm((a + b) / 2);
  }

  /* opts: c (threshold, analysis scale), level (0.95), tail "above" | "below".
   * est: P(true effect of a new study beyond c), averaged over the same distribution; lo, hi: limits for the share. */
  function analyse(y, se, opts) {
    var c = opts.c, level = opts.level == null ? 0.95 : opts.level, below = opts.tail === "below", k = y.length;
    if (k < 2 || se.length !== k) throw new Error("at least 2 studies are needed");
    if (!(isFinite(c) && level > 0 && level < 1)) throw new Error("the threshold must be a number and the level between 0 and 1");
    if (!y.every(isFinite) || !se.every(function (s) { return s > 0 && isFinite(s); })) throw new Error("every effect must be a number and every standard error above 0");
    var ns = nodes(y, se.map(function (s) { return s * s; })), a = (1 - level) / 2;
    var est = ns.reduce(function (s, n) { return s + n.w * pnorm((n.mu - c) / Math.sqrt(n.tau2 + n.V)); }, 0);
    var lo = limit(ns, c, a), hi = limit(ns, c, 1 - a);
    return { k: k, c: c, level: level, tail: below ? "below" : "above", est: below ? 1 - est : est, lo: below ? 1 - hi : lo, hi: below ? 1 - lo : hi, pTau0: ns[0].tau2 === 0 ? ns[0].w : 0 };
  }

  function rVec(a) { return "c(" + a.join(", ") + ")"; }
  function rScript(y, se, r) {
    return ["# Share of true effects " + r.tail + " a threshold, with an interval (allmeta page 'Prediction intervals').",
      "# Base R only for the page's method; MetaUtility and meta are called at the end if installed.",
      "y  <- " + rVec(y), "se <- " + rVec(se), "cut <- " + r.c + "; level <- " + r.level + "; tail <- \"" + r.tail + "\"", "",
      "share_interval <- function(y, se, cut, level = .95, tail = \"above\", M = 200) {",
      "  v <- se^2; df <- length(y) - 1",
      "  fit <- function(t) { w <- 1 / (v + t); m <- sum(w * y) / sum(w); c(m = m, V = 1 / sum(w), Q = sum(w * (y - m)^2)) }",
      "  up <- function(t) pchisq(fit(t)[[\"Q\"]], df, lower.tail = FALSE)   # P(tau2 <= t)",
      "  p0 <- up(0); u <- if (p0 < 1) p0 + (1 - p0) * (seq_len(M) - .5) / M else numeric(0)",
      "  solve1 <- function(q) { hi <- 1 / sum(1 / v); while (up(hi) < q) hi <- hi * 4; uniroot(function(t) up(t) - q, c(0, hi), tol = 1e-13 * hi, maxiter = 1e4)$root }",
      "  t2 <- c(0, vapply(u, solve1, 0)); w <- c(p0, rep((1 - p0) / M, length(u)))",
      "  f <- vapply(t2, fit, numeric(3)); m <- f[\"m\", ]; s <- sqrt(f[\"V\", ])",
      "  cdf <- function(z) sum(w * pnorm((cut + sqrt(t2) * z - m) / s))",
      "  lim <- function(p) if (cdf(-38) >= p) 0 else if (cdf(38) < p) 1 else pnorm(uniroot(function(z) cdf(z) - p, c(-38, 38), tol = 1e-12)$root)",
      "  r <- c(est = sum(w * pnorm((m - cut) / sqrt(t2 + s^2))), lo = lim((1 - level) / 2), hi = lim((1 + level) / 2))",
      "  if (tail == \"below\") c(est = 1 - r[[1]], lo = 1 - r[[3]], hi = 1 - r[[2]]) else r",
      "}",
      "here <- share_interval(y, se, cut, level, tail)",
      "page <- c(est = " + r.est + ", lo = " + r.lo + ", hi = " + r.hi + ")",
      "print(rbind(R = here, page = page))",
      "if (max(abs(here - page)) > 1e-6) stop(\"R and the page differ\")",
      "cat(\"MATCH: R and the page agree within 1e-6\\n\")", "",
      "# What R packages report for the same question:",
      "if (requireNamespace(\"MetaUtility\", quietly = TRUE)) { set.seed(1)",
      "  print(try(MetaUtility::prop_stronger(q = cut, tail = tail, dat = data.frame(yi = y, vi = se^2), ci.level = level))) }",
      "if (requireNamespace(\"meta\", quietly = TRUE) && \"cidprop\" %in% getNamespaceExports(\"meta\"))",
      "  print(try(meta::cidprop(meta::metagen(y, se, common = FALSE, prediction = TRUE), cid = cut)))   # no interval", ""].join("\n");
  }

  var api = { analyse: analyse, rScript: rScript, _nodes: nodes };
  if (isNode) module.exports = api; else root.AlmProportionBeyond = api;
})(typeof window !== "undefined" ? window : this);
