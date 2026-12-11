# Base-R reference for two edge cases of the "Full Bayesian (integrate over
# tau)" engine (bayesian-ma/bayes-full.js):
#
# 1. Bayes factors far from 1. log p(y | H) is integrated in u = log(tau) on
#    the LOG scale: the log integrand is shifted by its maximum before exp(),
#    so BFs of 1e-300 or below (and log BFs of -10000) are exact, not 0.
#      log BF(tau = 0) = log p(y | tau = 0) - log p(y)
#      log BF(mu = 0)  = log p(y | mu = 0) - log p(y)     (normal mu prior)
# 2. Posterior moments that do not exist. Analytic tail argument: with
#    p(tau) ~ tau^-a, p(tau | y) ~ tau^-b, b = a + k - 1 (flat mu prior) or
#    a + k (normal mu prior). E[tau] needs b > 2, SD(tau) b > 3. Under a flat
#    mu prior, sd(mu | tau, y) ~ tau / sqrt(k), so E[mu] needs b > 2 and
#    SD(mu) b > 3; the predictive (sd >= tau) likewise. The tail exponent b is
#    also MEASURED here from log p(tau | y) at tau = 1e6 and 1e8, and for the
#    k = 2 Jeffreys / flat case the truncated integral of |mu| p(mu | y) over
#    tau < T is shown to grow without bound (like log T).
#
# Run from bayesian-ma/tests:   Rscript bayes-full-edge-reference.R
# (cloud: NODE_PATH=~/rh/stub node ~/rh/run.js bayes-full-edge-reference.R)
# Writes fixtures/bayes-full-edge-reference.json. Base R only.

lse_integrate <- function(lg, lo, hi) {   # log of integral of exp(lg(u)) du on [lo, hi]
  grid <- seq(lo, hi, length.out = 6001)
  lv <- lg(grid); M <- max(lv[is.finite(lv)]); um <- grid[which.max(lv)]
  br <- sort(unique(c(lo, um + c(-8, -4, -2, -1, -0.5, 0, 0.5, 1, 2, 4, 8), hi)))
  br <- br[br >= lo & br <= hi]
  s <- 0
  for (j in seq_len(length(br) - 1))
    s <- s + integrate(function(u) { r <- exp(lg(u) - M); r[!is.finite(r)] <- 0; r },
                       br[j], br[j + 1], rel.tol = 1e-12, abs.tol = 0, subdivisions = 2000L)$value
  M + log(s)
}
logd_prior <- function(p) switch(p$type,
  halfnormal = function(t) log(2) + dnorm(t, 0, p$scale, log = TRUE),
  halfcauchy = function(t) log(2) + dcauchy(t, 0, p$scale, log = TRUE),
  exponential = function(t) dexp(t, p$rate, log = TRUE),
  uniform = function(t) ifelse(t <= p$upper, -log(p$upper), -Inf))
# log p(y | tau) with mu ~ N(m0, sd0^2) integrated out (closed form)
loglik_n <- function(t, y, v, m0, sd0) sapply(t, function(x) {
  V <- v + x^2; A <- sum(1 / V) + 1 / sd0^2; B <- sum(y / V) + m0 / sd0^2
  -0.5 * sum(log(2 * pi * V)) - 0.5 * sum(y^2 / V) - 0.5 * log(2 * pi * sd0^2) - 0.5 * m0^2 / sd0^2 +
    0.5 * B^2 / A + 0.5 * log(2 * pi / A)
})
loglik_0 <- function(t, y, v) sapply(t, function(x) sum(dnorm(y, 0, sqrt(v + x^2), log = TRUE)))

bf_cases <- list(
  list(id = "tau0 underflow (log BF ~ -788)", y = c(4, 4.4, 3.6, 4), se = rep(0.05, 4), tauPrior = list(type = "halfnormal", scale = 0.5), mu = c(0, 0.1)),
  list(id = "tau0 tight mu prior (log BF ~ -11000)", y = c(4, 4.4, 3.6, 4), se = rep(0.05, 4), tauPrior = list(type = "halfnormal", scale = 0.5), mu = c(0, 0.01)),
  list(id = "mu0 far tail, half-normal(0.1)", y = c(5, 5.1, 4.9), se = rep(0.05, 3), tauPrior = list(type = "halfnormal", scale = 0.1), mu = c(0, 4)),
  list(id = "mu0 far tail, tighter mu prior", y = c(5, 5.1, 4.9), se = rep(0.05, 3), tauPrior = list(type = "halfnormal", scale = 0.1), mu = c(0, 1)),
  list(id = "mu0 ~ 1e-22", y = c(3, 3.06, 2.94), se = rep(0.1, 3), tauPrior = list(type = "halfnormal", scale = 0.1), mu = c(0, 1)),
  list(id = "moderate, half-Cauchy", y = c(1, 1.1, 0.9, 1), se = rep(0.2, 4), tauPrior = list(type = "halfcauchy", scale = 0.5), mu = c(0, 0.1)),
  list(id = "uniform prior", y = c(-1.6, -0.2, 0.9, 2.1, 0.3), se = c(0.2, 0.25, 0.3, 0.22, 0.4), tauPrior = list(type = "uniform", upper = 4), mu = c(0, 4)),
  list(id = "exponential prior, tight mu", y = c(2, 2.2, 1.9), se = rep(0.1, 3), tauPrior = list(type = "exponential", rate = 2), mu = c(0, 0.05)))

num <- function(x) if (is.null(x) || is.na(x)) "null" else formatC(x, digits = 17, format = "g")
out_bf <- character(0)
for (cs in bf_cases) {
  v <- cs$se^2; lp <- logd_prior(cs$tauPrior)
  sc <- sqrt(mean(v)); lo <- log(sc) - 40
  hi <- if (cs$tauPrior$type == "uniform") log(cs$tauPrior$upper) else log(sc) + 80
  l1 <- lse_integrate(function(u) u + lp(exp(u)) + loglik_n(exp(u), cs$y, v, cs$mu[1], cs$mu[2]), lo, hi)
  l0 <- lse_integrate(function(u) u + lp(exp(u)) + loglik_0(exp(u), cs$y, v), lo, hi)
  lbt <- loglik_n(0, cs$y, v, cs$mu[1], cs$mu[2]) - l1
  lbm <- l0 - l1
  cat(sprintf("%-40s logml %.10g  log BF tau0 %.10g  log BF mu0 %.10g\n", cs$id, l1, lbt, lbm))
  pr <- paste0("{", paste0("\"", names(cs$tauPrior), "\":", sapply(cs$tauPrior, function(z) if (is.character(z)) paste0("\"", z, "\"") else num(z)), collapse = ","), "}")
  out_bf <- c(out_bf, sprintf("{\"id\":\"%s\",\"y\":[%s],\"se\":[%s],\"tauPrior\":%s,\"muPrior\":{\"type\":\"normal\",\"mean\":%s,\"sd\":%s},\"logml\":%s,\"log_bf_tau0\":%s,\"log_bf_mu0\":%s}",
    cs$id, paste(sapply(cs$y, num), collapse = ","), paste(sapply(cs$se, num), collapse = ","), pr,
    num(cs$mu[1]), num(cs$mu[2]), num(l1), num(lbt), num(lbm)))
}

# ---- moments: analytic tail exponent, checked by the measured log-log slope
jeff <- function(s2) function(t) 0.5 * log(sum((t / (t^2 + s2))^2))
mom_cases <- list(
  list(id = "k2 Jeffreys flat", y = c(-0.6, 0.1), se = c(0.3, 0.45), prior = "jeffreys", a = 1, flat = TRUE),
  list(id = "k2 Jeffreys normal", y = c(-0.6, 0.1), se = c(0.3, 0.45), prior = "jeffreys", a = 1, flat = FALSE),
  list(id = "k3 Jeffreys flat", y = c(0.2, -0.3, 0.7), se = c(0.1, 0.2, 0.4), prior = "jeffreys", a = 1, flat = TRUE),
  list(id = "k2 half-Cauchy flat", y = c(-0.6, 0.1), se = c(0.3, 0.45), prior = "halfcauchy", a = 2, flat = TRUE),
  list(id = "k2 DuMouchel flat", y = c(-0.6, 0.1), se = c(0.3, 0.45), prior = "dumouchel", a = 2, flat = TRUE),
  list(id = "k3 half-Cauchy flat", y = c(0.2, -0.3, 0.7), se = c(0.1, 0.2, 0.4), prior = "halfcauchy", a = 2, flat = TRUE),
  list(id = "k2 half-normal flat", y = c(-0.6, 0.1), se = c(0.3, 0.45), prior = "halfnormal", a = Inf, flat = TRUE))
out_m <- character(0)
for (cs in mom_cases) {
  v <- cs$se^2; k <- length(cs$y)
  lp <- switch(cs$prior, jeffreys = jeff(v), halfcauchy = function(t) log(2) + dcauchy(t, 0, 0.5, log = TRUE),
               halfnormal = function(t) log(2) + dnorm(t, 0, 0.5, log = TRUE),
               dumouchel = { s0 <- sqrt(k / sum(1 / v)); function(t) log(s0) - 2 * log(s0 + t) })
  ll <- function(t) {   # log p(y | tau) up to a constant
    V <- v + t^2; A <- sum(1 / V); B <- sum(cs$y / V)
    if (!cs$flat) { A <- A + 1 / 4; }
    -0.5 * sum(log(V)) - 0.5 * sum(cs$y^2 / V) + 0.5 * B^2 / A - 0.5 * log(A)
  }
  b <- cs$a + k - 1 + (if (cs$flat) 0 else 1)
  slope <- if (is.finite(b)) -(lp(1e8) + ll(1e8) - lp(1e6) - ll(1e6)) / log(100) else Inf
  ex <- c(tau_mean = b > 2, tau_sd = b > 3, mu_mean = !cs$flat || b > 2, mu_sd = !cs$flat || b > 3,
          pred_mean = b > 2, pred_sd = b > 3)
  # truncated E|mu| over tau < T (flat prior: |mu| ~ sd(mu | tau) ~ tau / sqrt(k)):
  # grows without bound exactly when the mean does not exist
  part <- numeric(0)
  if (cs$id == "k2 Jeffreys flat") {
    f <- function(u) sapply(exp(u), function(t) {
      V <- v + t^2; A <- sum(1 / V); m <- sum(cs$y / V) / A; s <- sqrt(1 / A)
      eabs <- s * sqrt(2 / pi) * exp(-m^2 / (2 * s^2)) + m * (1 - 2 * pnorm(-m / s))
      exp(lp(t) + ll(t)) * t * eabs })
    Z <- integrate(function(u) sapply(exp(u), function(t) exp(lp(t) + ll(t)) * t), log(1e-8), log(1e8), rel.tol = 1e-10)$value
    part <- sapply(c(1e2, 1e4, 1e6, 1e8), function(T) integrate(f, log(1e-8), log(T), rel.tol = 1e-10, subdivisions = 2000L)$value / Z)
    cat("  truncated E|mu| for T = 1e2, 1e4, 1e6, 1e8:", format(part, digits = 6), "\n")
  }
  cat(sprintf("%-24s b = %s (measured slope %.6f)  %s\n", cs$id, format(b), slope, paste(names(ex), ex, collapse = " ")))
  out_m <- c(out_m, sprintf("{\"id\":\"%s\",\"y\":[%s],\"se\":[%s],\"tauPrior\":%s,\"muPrior\":%s,\"b\":%s,\"measured_slope\":%s,\"exists\":{%s},\"truncated_abs_mu_mean\":[%s]}",
    cs$id, paste(sapply(cs$y, num), collapse = ","), paste(sapply(cs$se, num), collapse = ","),
    switch(cs$prior, jeffreys = "{\"type\":\"jeffreys\"}", dumouchel = "{\"type\":\"dumouchel\"}",
           halfcauchy = "{\"type\":\"halfcauchy\",\"scale\":0.5}", halfnormal = "{\"type\":\"halfnormal\",\"scale\":0.5}"),
    if (cs$flat) "{\"type\":\"flat\"}" else "{\"type\":\"normal\",\"mean\":0,\"sd\":2}",
    if (is.finite(b)) num(b) else "\"Infinity\"", if (is.finite(slope)) num(slope) else "\"Infinity\"",
    paste0("\"", names(ex), "\":", ifelse(ex, "true", "false"), collapse = ","),
    paste(sapply(part, num), collapse = ",")))
}
writeLines(paste0("{\"generator\":\"bayesian-ma/tests/bayes-full-edge-reference.R\",\"R\":\"", R.version.string,
  "\",\"bf\":[", paste(out_bf, collapse = ","), "],\"moments\":[", paste(out_m, collapse = ","), "]}"),
  "fixtures/bayes-full-edge-reference.json")
cat("wrote fixtures/bayes-full-edge-reference.json\n")
