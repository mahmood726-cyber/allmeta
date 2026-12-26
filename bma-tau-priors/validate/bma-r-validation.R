# Bayesian model averaging across tau priors: independent R check of shared/bma-tau.js.
#
# Run (base R plus metadat and metafor for four of the datasets; also runs in the repo's bundled webR):
#   Rscript bma-tau-priors/validate/bma-r-validation.R > bma-tau-priors/validate/bma-r-validation.json
#
# Model (as the page): y_i ~ N(mu, v_i + tau^2), flat prior on mu, a proper prior on tau, six
# priors with equal prior model probability. Everything is computed here by adaptive
# quadrature (stats::integrate on u = log tau, split at the posterior mode) and root finding
# (stats::uniroot), with no code shared with the page:
#   log marginal likelihood per prior, model weights, posterior mean and SD of mu per prior,
#   posterior mode of tau^2 per prior, and for the averaged posterior its mean, SD and the
#   2.5% / 97.5% quantiles.
# The page engine is compared with these values in
# hub/shared/tests/unit/bma-tau-priors-r-validation.test.mjs.
datasets <- list(
  list(id = "page default (5 trials)", y = c(-0.42, -0.25, -0.55, -0.18, -0.38), v = c(0.012, 0.018, 0.025, 0.030, 0.022)),
  list(id = "two studies, agreeing", y = c(-0.30, -0.26), v = c(0.04, 0.09)),
  list(id = "two studies, conflicting", y = c(-0.90, 0.35), v = c(0.02, 0.03)),
  list(id = "three studies, one outlier", y = c(0.10, 0.15, 1.60), v = c(0.01, 0.02, 0.015)),
  list(id = "homogeneous, k = 8", y = c(0.21, 0.19, 0.20, 0.22, 0.18, 0.20, 0.21, 0.19), v = rep(0.01, 8)),
  list(id = "identical effects, k = 8", y = rep(0.20, 8), v = rep(0.01, 8)),
  list(id = "large scale (mmHg)", y = c(-12.1, -4.3, -9.8, -15.2, -1.0, -7.7), v = c(9.0, 16.0, 6.25, 25.0, 12.25, 4.0)),
  list(id = "small variances", y = c(0.012, 0.015, 0.009, 0.020, 0.011, 0.014), v = c(1e-6, 2e-6, 1.5e-6, 4e-6, 1e-6, 3e-6)),
  list(id = "very heterogeneous, k = 4", y = c(-2.1, 0.4, 1.9, -0.6), v = c(0.05, 0.04, 0.06, 0.05))
)
required <- c("metadat", "metafor")
missing <- required[!vapply(required, requireNamespace, logical(1), quietly = TRUE)]
if (length(missing)) stop("Missing required R packages: ", paste(missing, collapse = ", "), call. = FALSE)
suppressMessages({library(metafor); library(metadat)})
add <- function(id, d) datasets[[length(datasets) + 1]] <<- list(id = id, y = as.numeric(d$yi), v = as.numeric(d$vi))
add("dat.bcg (log RR, k = 13)", escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg))
add("dat.hackshaw1998 (log OR, k = 37)", dat.hackshaw1998)
add("dat.normand1999 (SMD-type, k = 9)", escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999))
add("dat.pignon2000 (Peto log HR, k = 65)", data.frame(yi = dat.pignon2000$OmE / dat.pignon2000$V, vi = 1 / dat.pignon2000$V))
# log prior density of tau, as a function of u = log tau
priors <- list(
  list(name = "halfNormal(0.5)", ld = function(u) 0.5*log(2/pi) - log(0.5) - exp(2*u)/(2*0.25), upper = Inf, at0 = TRUE),
  list(name = "halfNormal(1.0)", ld = function(u) 0.5*log(2/pi) - exp(2*u)/2, upper = Inf, at0 = TRUE),
  list(name = "halfCauchy(0.5)", ld = function(u) log(2/pi/0.5) - log1p(exp(2*(u - log(0.5)))), upper = Inf, at0 = TRUE),
  list(name = "halfCauchy(1.0)", ld = function(u) log(2/pi) - log1p(exp(2*u)), upper = Inf, at0 = TRUE),
  # inverse-gamma(0.1, 0.1) on tau^2, as a density of tau: 2 tau * dinvgamma(tau^2)
  list(name = "invGamma(0.1, 0.1)", ld = function(u) log(2) + u + 0.1*log(0.1) - lgamma(0.1) - 2.2*u - 0.1*exp(-2*u), upper = Inf, at0 = FALSE),
  list(name = "uniform(5)", ld = function(u) rep(-log(5), length(u)), upper = 5, at0 = TRUE)
)
# For a vector of u = log tau: log L(tau) (mu integrated out under a flat prior), and the
# conditional mean m and log variance ls2 of mu. Beyond tau = 1e100, v_i + tau^2 equals tau^2 in
# double precision, so the limiting forms are used there (they avoid overflow up to u = 340).
Cond <- function(u, y, v) { k <- length(y); big <- u > log(1e100); t2 <- exp(2 * pmin(u, log(1e100)))
  V <- outer(v, t2, "+"); W <- 1/V; sw <- colSums(W); m <- colSums(W * y)/sw
  ll <- -0.5*colSums(log(2*pi*V)) - 0.5*colSums((outer(y, m, "-"))^2 * W) + 0.5*log(2*pi/sw); ls2 <- -log(sw)
  if (any(big)) { ub <- u[big]; m[big] <- mean(y); ls2[big] <- 2*ub - log(k)
    ll[big] <- -0.5*k*log(2*pi) - k*ub - 0.5*sum((y - mean(y))^2)*exp(-2*ub) + 0.5*(log(2*pi) + 2*ub - log(k)) }
  rbind(ll = ll, m = m, ls2 = ls2) }
# integral over tau of g(u) on u = log tau, split at the mode of the integrand and at +-6, +-20 around it
integ <- function(g, lo, hi, peak) {
  cuts <- sort(unique(pmin(pmax(c(lo, peak + c(-20, -6, -2, -0.5, 0, 0.5, 2, 6, 20), hi), lo), hi)))
  s <- 0
  for (i in seq_len(length(cuts) - 1)) if (cuts[i + 1] > cuts[i])
    s <- s + integrate(g, cuts[i], cuts[i + 1], rel.tol = 1e-13, abs.tol = 0, subdivisions = 2000L, stop.on.error = FALSE)$value
  s
}
num <- function(x) if (is.na(x)) "null" else if (!is.finite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else sprintf("%.15g", x)
vecs <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
out <- character(0)
for (ds in datasets) {
  y <- ds$y; v <- ds$v; k <- length(y)
  fits <- lapply(priors, function(p) {
    lo <- -40; hi <- if (is.finite(p$upper)) log(p$upper) else 60; hiTail <- if (is.finite(p$upper)) hi else 340   # the variance of mu has a heavy tail in tau
    lg <- function(u) Cond(u, y, v)["ll", ] + p$ld(u) + u   # log integrand in u
    grid <- seq(lo, hi, length.out = 4001); peak <- grid[which.max(lg(grid))]
    peak <- suppressWarnings(optimize(lg, c(max(lo, peak - 0.1), min(hi, peak + 0.1)), maximum = TRUE, tol = 1e-10))$maximum
    off <- lg(peak)
    Z  <- integ(function(u) exp(lg(u) - off), lo, hi, peak)
    m1 <- integ(function(u) exp(lg(u) - off) * Cond(u, y, v)["m", ], lo, hi, peak) / Z
    # E[mu^2] exists iff the posterior of tau has a second moment (the page reports SD = Inf otherwise)
    tail <- if (grepl("halfCauchy", p$name)) 2 else if (grepl("invGamma", p$name)) 1.2 else Inf
    finite <- is.finite(p$upper) || (2 - (k - 1) - tail) < -1
    sd <- if (finite) { m2 <- (integ(function(u) exp(lg(u) - off + Cond(u, y, v)["ls2", ]), lo, hiTail, peak) +
        integ(function(u) exp(lg(u) - off) * Cond(u, y, v)["m", ]^2, lo, hi, peak)) / Z
      sqrt(max(0, m2 - m1^2)) } else Inf
    # posterior mode of tau^2: density of x = tau^2 is prior_tau(sqrt x) L / (2 sqrt x); unbounded at 0 when prior_tau(0) > 0
    mode <- if (p$at0) 0 else { ld2 <- function(lx) Cond(lx/2, y, v)["ll", ] + p$ld(lx/2) - log(2) - lx/2
      g2 <- seq(log(1e-12), log(1e8), length.out = 8001); b <- g2[which.max(ld2(g2))]
      exp(optimize(ld2, c(b - 0.01, b + 0.01), maximum = TRUE, tol = 1e-12)$maximum) }
    list(name = p$name, logZ = off + log(Z), mean = m1, sd = sd, mode = mode, lg = lg, off = off, Z = Z, lo = lo, hi = hi, peak = peak)
  })
  logZ <- vapply(fits, function(f) f$logZ, 0); w <- exp(logZ - max(logZ)); w <- w / sum(w)
  mu <- sum(w * vapply(fits, function(f) f$mean, 0))
  sds <- vapply(fits, function(f) f$sd, 0)
  sd <- if (all(is.finite(sds) | w == 0)) sqrt(max(0, sum(w * (sds^2 + vapply(fits, function(f) f$mean, 0)^2)) - mu^2)) else Inf
  cdf <- function(x) sum(vapply(seq_along(fits), function(j) { f <- fits[[j]]
    w[j] * integ(function(u) { cc <- Cond(u, y, v); exp(f$lg(u) - f$off) * pnorm((x - cc["m", ]) * exp(-0.5 * cc["ls2", ])) }, f$lo, f$hi, f$peak) / f$Z }, 0))
  s0 <- sqrt(1/sum(1/v)); q <- function(p) { a <- mu - 10*s0; b <- mu + 10*s0
    while (cdf(a) > p) a <- mu - 2*(mu - a); while (cdf(b) < p) b <- mu + 2*(b - mu)
    uniroot(function(x) cdf(x) - p, c(a, b), tol = 1e-13)$root }
  out <- c(out, sprintf('  {"id":"%s","y":%s,"v":%s,"muHat":%s,"sePost":%s,"ci_lo":%s,"ci_hi":%s,\n   "perModel":[%s]}',
    ds$id, vecs(y), vecs(v), num(mu), num(sd), num(q(0.025)), num(q(0.975)),
    paste(vapply(seq_along(fits), function(j) sprintf('{"name":"%s","logMarginalLik":%s,"weight":%s,"muHat":%s,"sePost":%s,"tau2_mode":%s}',
      fits[[j]]$name, num(fits[[j]]$logZ), num(w[j]), num(fits[[j]]$mean), num(fits[[j]]$sd), num(fits[[j]]$mode)), ""), collapse = ",\n     ")))
}
cat(sprintf('{"R":"%s","cases":[\n', paste(R.version$major, R.version$minor, sep = ".")))
cat(paste(out, collapse = ",\n")); cat("\n]}\n")
