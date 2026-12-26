## bayesian-mcmc-r-validation.R -- exact reference for the bayesian-mcmc page.
##
## The page samples the normal-normal random-effects model
##   y_i ~ N(theta_i, s_i^2), theta_i ~ N(mu, tau^2), mu ~ N(0, 1000^2), tau ~ half-normal(scale)
## by Gibbs / Metropolis. bayesmeta (Roever 2020) computes the same posterior by deterministic
## numerical integration, so it has no Monte Carlo error: the page's draws must agree with it within
## their own Monte Carlo standard error. For every case this script prints the exact posterior mean,
## SD, the 2.5 / 50 / 97.5 % quantiles and the density at those quantiles (the density gives the
## standard error of a sample quantile) for mu, tau and the predictive distribution.
##
## Run: Rscript bayesian-mcmc-r-validation.R > bayesian-mcmc-r-validation.json
## bayesmeta: library(bayesmeta) if installed, else its CRAN source file named by BAYESMETA_SRC
## (github.com/cran/bayesmeta, R/bayesmeta.R; version 3.5 was used for the archived JSON).
suppressMessages({ library(metafor); library(mvtnorm); library(numDeriv) })
if (!suppressWarnings(requireNamespace("bayesmeta", quietly = TRUE))) {
  src <- Sys.getenv("BAYESMETA_SRC", "/host/cran/bayesmeta/R/bayesmeta.R")
  source(src)
  bm_version <- "3.5 (CRAN source)"
} else { library(bayesmeta); bm_version <- as.character(packageVersion("bayesmeta")) }

cases <- list(
  list(id = "example",      tp = 0.5,  te = c(0.30, 0.10, 0.45, 0.22, 0.55, 0.05), se = c(0.10, 0.12, 0.15, 0.09, 0.20, 0.08)),
  list(id = "example-tp1",  tp = 1,    te = c(0.30, 0.10, 0.45, 0.22, 0.55, 0.05), se = c(0.10, 0.12, 0.15, 0.09, 0.20, 0.08)),
  list(id = "example-tp01", tp = 0.1,  te = c(0.30, 0.10, 0.45, 0.22, 0.55, 0.05), se = c(0.10, 0.12, 0.15, 0.09, 0.20, 0.08)),
  list(id = "homogeneous",  tp = 0.5,  te = c(0.2, 0.21, 0.19, 0.2, 0.22, 0.18, 0.2, 0.21), se = c(0.1, 0.12, 0.15, 0.09, 0.2, 0.08, 0.11, 0.1)),
  list(id = "k3",           tp = 1,    te = c(-0.5, 0.1, 0.6), se = c(0.2, 0.25, 0.3)),
  list(id = "k3-tight",     tp = 0.25, te = c(0.12, 0.15, 0.09), se = c(0.05, 0.07, 0.06)),
  list(id = "heterogeneous",tp = 1,    te = c(-0.8, 0.9, 0.1, 1.6, -0.3, 0.7, 1.1), se = c(0.15, 0.2, 0.1, 0.25, 0.18, 0.12, 0.3)),
  list(id = "negative",     tp = 0.5,  te = c(-0.42, -0.31, -0.6, -0.15, -0.5, -0.38, -0.22, -0.47, -0.33, -0.55), se = c(0.12, 0.2, 0.25, 0.1, 0.3, 0.15, 0.18, 0.22, 0.09, 0.27)),
  list(id = "bcg-logrr",    tp = 0.5,  te = c(-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173),
                                        se = c(0.5706, 0.4411, 0.6445, 0.1415, 0.2263, 0.0831, 0.4722, 0.0629, 0.2376, 0.2702, 0.1114, 0.7297, 0.2671)),
  list(id = "dominant",     tp = 0.5,  te = c(0.05, 0.4, 0.6, 0.35, 0.5), se = c(0.01, 0.3, 0.35, 0.25, 0.4)),
  list(id = "large-units",  tp = 50,   te = c(120, 95, 160, 140, 80, 110), se = c(20, 25, 30, 15, 35, 22)),
  list(id = "small-units",  tp = 0.01, te = c(0.012, 0.004, 0.02, 0.009, 0.015), se = c(0.004, 0.005, 0.006, 0.003, 0.007)),
  list(id = "k20",          tp = 0.5,  te = c(0.31, 0.02, 0.44, 0.18, -0.12, 0.27, 0.36, 0.09, 0.51, 0.22, 0.15, -0.05, 0.4, 0.29, 0.11, 0.33, 0.07, 0.25, 0.48, 0.19),
                                        se = c(0.11, 0.14, 0.2, 0.09, 0.16, 0.12, 0.18, 0.1, 0.22, 0.13, 0.15, 0.17, 0.19, 0.08, 0.21, 0.12, 0.14, 0.1, 0.23, 0.16)))

num <- function(x) paste(formatC(x, digits = 15, format = "g"), collapse = ",")
P <- c(0.025, 0.5, 0.975)
out <- character(0)
for (cs in cases) {
  tp <- cs$tp
  bm <- bayesmeta(y = cs$te, sigma = cs$se, mu.prior.mean = 0, mu.prior.sd = 1000,
                  tau.prior = function(t) dhalfnormal(t, scale = tp))
  S <- bm$summary
  qmu <- bm$qposterior(mu.p = P);  qtau <- bm$qposterior(tau.p = P);  qpr <- bm$qposterior(mu.p = P, predict = TRUE)
  blk <- function(name, col, q, d) sprintf('"%s":{"mean":%s,"sd":%s,"q":[%s],"dens":[%s]}', name, num(S["mean", col]), num(S["sd", col]), num(q), num(d))
  out <- c(out, sprintf('{"id":"%s","tauPrior":%s,"te":[%s],"se":[%s],%s,%s,%s}', cs$id, num(tp), num(cs$te), num(cs$se),
    blk("mu", "mu", qmu, bm$dposterior(mu = qmu)), blk("tau", "tau", qtau, bm$dposterior(tau = qtau)),
    blk("pred", "theta", qpr, bm$dposterior(mu = qpr, predict = TRUE))))
}
cat(sprintf('{"reference":"bayesmeta %s, R %s","model":"y_i~N(theta_i,s_i^2), theta_i~N(mu,tau^2), mu~N(0,1000^2), tau~half-normal(tauPrior)","p":[0.025,0.5,0.975],"cases":[\n%s\n]}\n',
  bm_version, paste(R.version$major, R.version$minor, sep = "."), paste(out, collapse = ",\n")))
