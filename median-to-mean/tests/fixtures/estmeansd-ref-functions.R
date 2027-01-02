## SPDX-License-Identifier: GPL-3.0-or-later
## Ported in part or in full from: estmeansd 1.0.1 (GPL (>= 3)).
## Not covered by allmeta's MIT licence. Details: NOTICE.
## Base-R port of estmeansd 1.0.1's qe.mean.sd / bc.mean.sd / mln.mean.sd (and the metaBLUE 1.0.0 Luo/Wan formulas
## they call), written from the estmeansd 1.0.1 source as deparsed on pc2 (R 4.6.0, 9 Dec 2026). Same optimisers,
## starts, bounds and rules as estmeansd: optim(L-BFGS-B) per QE family, nlminb for the Weibull start, optimize()
## for the Box-Cox lambdas, optim(Nelder-Mead) for the MLN location/scale. Sourced by estmeansd-ref.R; base R only.
##
## Where estmeansd draws random numbers (bc.mean.sd default and mln.mean.sd back-transform by rnorm()), this file
## computes the expectation of that Monte Carlo instead, by integrate() over the same truncated normal.
## Reading taken where the deparsed excerpt is silent (flagged in estmeansd-ref.R and in the pc2 script):
##  * a quantile equal to 0 (min(quants) == 0): estmeansd sets no log-normal mu bounds, so optim() gets
##    lower = c(NULL, 1e-3), upper = c(NULL, 10), recycled to both parameters (mu in [1e-3, 10]).
##  * find.lambda's "log-scale symmetry" shortcut: the symmetry criterion at lambda = 0 below 1e-8 (squared terms).
##  * boxcoxtrans(lambda, x) = (x^lambda - 1) / lambda, log(x) at lambda = 0.

jnum <- function(x) ifelse(is.na(x), "null", sprintf("%.17g", x))
jstr <- function(x) ifelse(is.na(x), "null", paste0("\"", gsub("\"", "\\\\\"", x), "\""))

scenario <- function(s) {
  has <- function(k) !is.null(s[[k]]) && !is.na(s[[k]])
  if (has("min") && has("max") && has("q1") && has("q3")) "S3"
  else if (has("min") && has("max") && !has("q1") && !has("q3")) "S1"
  else if (!has("min") && !has("max") && has("q1") && has("q3")) "S2"
  else NA
}
values <- function(s, sc) switch(sc, S1 = c(s$min, s$median, s$max), S2 = c(s$q1, s$median, s$q3),
                                 S3 = c(s$min, s$q1, s$median, s$q3, s$max))
## Input checks. Tied quantiles: estmeansd warns and estimates, so they are reported (field "tied"), not refused.
check <- function(s, sc) {
  if (is.na(sc)) stop("needs min/median/max, q1/median/q3 or all five")
  if (s$n < 3 || s$n > 1e6) stop("n must be between 3 and 1,000,000")
  x <- values(s, sc)
  if (anyNA(x) || is.na(s$n)) stop("a needed value is missing")
  if (is.unsorted(x)) stop("quantiles not in increasing order")
  x
}

## ---------------- metaBLUE 1.0.0
luo.mean <- function(X, n, sc) switch(sc,
  S1 = { w <- 4 / (4 + n^0.75); w * (X[1] + X[3]) / 2 + (1 - w) * X[2] },
  S2 = (0.7 + 0.39 / n) * (X[1] + X[3]) / 2 + (0.3 - 0.39 / n) * X[2],
  S3 = (2.2 / (2.2 + n^0.75)) * (X[1] + X[5]) / 2 + (0.7 - 0.72 / n^0.55) * (X[2] + X[4]) / 2 +
       (0.3 + 0.72 / n^0.55 - 2.2 / (2.2 + n^0.75)) * X[3])
wan.std <- function(X, n, sc) {
  tao <- 2 * qnorm((n - 0.375) / (n + 0.25)); eta <- 2 * qnorm((0.75 * n - 0.125) / (n + 0.25))
  switch(sc, S1 = (X[3] - X[1]) / tao, S2 = (X[3] - X[1]) / eta, S3 = 0.5 * (X[5] - X[1]) / tao + 0.5 * (X[4] - X[2]) / eta)
}

## ---------------- QE (qe.fit with set.qe.fit.control's defaults)
qe.probs <- function(sc, n) switch(sc, S1 = c(1/n, 0.5, 1 - 1/n), S2 = c(0.25, 0.5, 0.75), S3 = c(1/n, 0.25, 0.5, 0.75, 1 - 1/n))
qe.control <- function(quants, n, sc) {
  lo.hi <- if (sc == "S3") quants[c(2, 4)] else quants[c(1, 3)]
  ct <- list(norm.mu.bounds = lo.hi, norm.sigma.bounds = c(0.001, 50), lnorm.mu.bounds = NULL, lnorm.sigma.bounds = c(0.001, 10))
  if (min(quants) > 0) ct$lnorm.mu.bounds <- log(lo.hi)
  mean.hat <- luo.mean(quants, n, sc); sd.hat <- wan.std(quants, n, sc)
  ct$norm.start <- c(mean.hat, sd.hat)
  ct$lnorm.start <- c(log(mean.hat / sqrt(1 + (sd.hat / mean.hat)^2)), sqrt(log(1 + (sd.hat / mean.hat)^2)))
  ct$gamma.start <- c(mean.hat^2 / sd.hat^2, mean.hat / sd.hat^2)
  b1 <- mean.hat * (((mean.hat * (1 - mean.hat)) / (sd.hat^2)) - 1)
  ct$beta.start <- c(b1, b1 * (1 - mean.hat) / mean.hat)
  start.val <- (mean.hat / sd.hat)^1.086
  obj.fun <- function(k, mean.hat, sd.hat) { temp1 <- gamma((k + 2) / k); temp2 <- gamma((k + 1) / k)
    temp3 <- sqrt((temp1 / (temp2^2)) - 1); ((sd.hat / mean.hat) - temp3)^2 }
  ks <- tryCatch(nlminb(start.val, obj.fun, lower = 0.001, mean.hat = mean.hat, sd.hat = sd.hat)$par,
                 error = function(e) start.val, warning = function(w) start.val)
  ct$weibull.start <- c(ks, mean.hat / gamma((ks + 1) / ks))
  ct
}
qe.fit.port <- function(quants, n, sc) {
  probs <- qe.probs(sc, n)
  if (min(quants == 0)) quants[quants == 0] <- 10^(-2)   # sic, as estmeansd
  ct <- qe.control(quants, n, sc)
  fit <- function(qf, start, lower, upper, catch.warning = FALSE) {
    S <- function(theta) sum((qf(probs, theta[1], theta[2]) - quants)^2)
    h <- function(e) NA
    o <- if (catch.warning) tryCatch(optim(start, S, method = "L-BFGS-B", lower = lower, upper = upper), error = h, warning = h)
         else tryCatch(optim(start, S, method = "L-BFGS-B", lower = lower, upper = upper), error = h)
    if (identical(o, NA)) list(par = c(NA, NA), value = NA) else o
  }
  fits <- list(normal = fit(qnorm, ct$norm.start, c(ct$norm.mu.bounds[1], ct$norm.sigma.bounds[1]),
                            c(ct$norm.mu.bounds[2], ct$norm.sigma.bounds[2])))
  if (min(quants) >= 0) {
    fits[["log-normal"]] <- fit(qlnorm, ct$lnorm.start, c(ct$lnorm.mu.bounds[1], ct$lnorm.sigma.bounds[1]),
                                c(ct$lnorm.mu.bounds[2], ct$lnorm.sigma.bounds[2]))
    fits$gamma <- fit(qgamma, ct$gamma.start, c(0.001, 0.001), c(100, 100))
    fits$weibull <- fit(qweibull, ct$weibull.start, c(0.001, 0.001), c(100, 100))
    fits$beta <- fit(qbeta, ct$beta.start, c(1e-3, 1e-3), c(40, 40), catch.warning = TRUE)
  }
  list(fits = fits, values = sapply(fits, function(f) f$value), control = ct)
}
qe <- function(s) {
  sc <- scenario(s); x <- check(s, sc); n <- s$n
  f <- qe.fit.port(x, n, sc)
  if (all(is.na(f$values))) stop("no distribution could be fitted")
  sel <- names(which.min(f$values)); t <- f$fits[[sel]]$par
  m <- switch(sel, normal = c(t[1], t[2]),
    "log-normal" = c(exp(t[1] + t[2]^2 / 2), sqrt((exp(t[2]^2) - 1) * exp(2 * t[1] + t[2]^2))),
    gamma = c(t[1] / t[2], sqrt(t[1] / t[2]^2)),
    weibull = c(t[2] * gamma(1 + 1 / t[1]), sqrt(t[2]^2 * (gamma(1 + 2 / t[1]) - gamma(1 + 1 / t[1])^2))),
    beta = c(t[1] / (t[1] + t[2]), sqrt(t[1] * t[2] / ((t[1] + t[2])^2 * (t[1] + t[2] + 1)))))
  list(mean = m[1], sd = m[2], dist = sel, values = f$values, par = t, tied = any(diff(x) == 0), weibull.start = f$control$weibull.start[1])
}

## ---------------- Box-Cox helpers
boxcoxtrans <- function(lambda, x) if (lambda == 0) log(x) else (x^lambda - 1) / lambda
round_lambda <- function(l) if (abs(l) < 1e-8) 0 else max(0, l)
inv.bc <- function(y, l) if (l == 0) exp(y) else ifelse(l * y + 1 > 0, pmax(l * y + 1, 0)^(1 / l), 0)
## Mean and SD of inv.bc(Y), Y ~ N(mu, s^2) truncated to (lower, upper) = the range estmeansd keeps
## (lambda != 0: -1/lambda .. 2 mu + 1/lambda, symmetric about mu; lambda == 0: untruncated, log-normal moments).
trunc.moments <- function(mu, s, l) {
  if (l == 0) { m <- exp(mu + s^2 / 2); return(c(m, sqrt((exp(s^2) - 1) * exp(2 * mu + s^2)))) }
  b <- min(abs(mu + 1 / l) / s, 40)
  g <- function(z) inv.bc(mu + s * z, l)
  mass <- pnorm(b) - pnorm(-b)
  m <- integrate(function(z) g(z) * dnorm(z), -b, b, rel.tol = 1e-13, subdivisions = 1000)$value / mass
  v <- integrate(function(z) (g(z) - m)^2 * dnorm(z), -b, b, rel.tol = 1e-13, subdivisions = 1000)$value / mass
  c(m, sqrt(v))
}

## ---------------- BC (bc.mean.sd; the avoid.mc = TRUE moments, and the expectation of the default Monte Carlo)
bc <- function(s) {
  sc <- scenario(s); x <- check(s, sc)
  if (any(x < 0)) stop("Box-Cox needs non-negative values")
  pairs <- if (sc == "S3") list(c(1, 5), c(2, 4)) else list(c(1, 3))
  mi <- if (sc == "S3") 3 else 2
  ## a quantile of 0 makes the transform -Inf at lambda <= 0: estmeansd's criterion is NaN there (reproduces the real
  ## package's lambda on pc2 to 1e-12); optimize() replaces it by DBL_MAX (with a warning) and carries on.
  obj <- function(l) { y <- boxcoxtrans(l, x); if (!all(is.finite(y))) return(NaN); sum(sapply(pairs, function(pr) ((y[pr[2]] - y[mi]) / (y[mi] - y[pr[1]]) - 1)^2)) }
  s0 <- obj(0)
  l <- round_lambda(if (is.finite(s0) && s0 < 1e-8) 0 else suppressWarnings(optimize(obj, c(-2, 3)))$minimum)
  y <- boxcoxtrans(l, x); loc <- luo.mean(y, s$n, sc); sc.y <- wan.std(y, s$n, sc)
  if (!is.finite(loc) || !is.finite(sc.y) || sc.y <= 0) stop("transformed location or scale not usable")
  mo <- if (l > 0.01) trunc.moments(loc, sc.y, l) else trunc.moments(loc, sc.y, 0)    # avoid.mc = TRUE
  mc <- if (l >= 1e-8) trunc.moments(loc, sc.y, l) else trunc.moments(loc, sc.y, 0)   # E[default Monte Carlo]
  list(mean = mo[1], sd = mo[2], location = loc, scale = sc.y, shape = l, mc.mean = mc[1], mc.sd = mc[2])
}

## ---------------- MLN (mln.mean.sd)
mln.loglik <- function(mu, sigma, xl, sc, n) {
  h <- floor(0.25 * n + 1); j <- floor(0.5 * n + 1); k <- floor(0.75 * n + 1)
  P <- pnorm(xl, mu, sigma); d <- sum(dnorm(xl, mu, sigma, log = TRUE))
  switch(sc,
    S1 = d + (j - 2) * log(P[2] - P[1]) + (n - j - 1) * log(P[3] - P[2]),
    S2 = d + (h - 1) * log(P[1]) + (j - h - 1) * log(P[2] - P[1]) + (k - j - 1) * log(P[3] - P[2]) + (n - k) * log(1 - P[3]),
    S3 = d + (h - 2) * log(P[2] - P[1]) + (j - h - 1) * log(P[3] - P[2]) + (k - j - 1) * log(P[4] - P[3]) + (n - k - 1) * log(P[5] - P[4]))
}
mln <- function(s) {
  sc <- scenario(s); x <- check(s, sc); n <- s$n
  if (any(x < 0)) stop("MLN needs non-negative values")   # estmeansd estimates with a 0 (lambda in (0, 10))
  logL.lambda <- function(lambda) { xl <- boxcoxtrans(lambda, x)
    mln.loglik(luo.mean(xl, n, sc), wan.std(xl, n, sc), xl, sc, n) }
  opt <- suppressWarnings(optimize(f = logL.lambda, interval = c(0, 10), tol = 0.001, maximum = TRUE))
  l <- round_lambda(opt$maximum)
  xl <- boxcoxtrans(l, x); start <- c(luo.mean(xl, n, sc), wan.std(xl, n, sc))
  nll <- function(t) -mln.loglik(t[1], t[2], xl, sc, n)
  nm <- suppressWarnings(optim(par = start, fn = nll))                  # estmeansd's own fit (Nelder-Mead, reltol 1e-8)
  ## estmeansd back-transforms at Nelder-Mead's stopping point; so does the page (and so does this port). For a
  ## near-degenerate fit (lambda at the top of c(0, 10), tiny scale) the mean depends on the last digits of that point.
  mo <- trunc.moments(nm$par[1], nm$par[2], l)
  list(mean = mo[1], sd = mo[2], location = nm$par[1], scale = nm$par[2], shape = l, nll = nm$value,
       nm.location = nm$par[1], nm.scale = nm$par[2], nm.value = nm$value)
}
