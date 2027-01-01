# Live R reference for the MCMC page. Exact posterior by bayesmeta (integration over tau; mu prior N(0, (1e3 * max(1, |y|, se))^2) as the page
# uses) with mu/tau means and SDs from the exact rule; the tolerance R supplies for each key is 3 x the spectral Monte Carlo SE
# (coda::spectrum0.ar per chain, 4 independent chains) of that statistic computed from the page's own draws. R-hat: posterior::rhat_basic
# (split, BDA3) on the same draws. Chains, iterations and seeds are printed (stderr).
suppressPackageStartupMessages({library(bayesmeta); library(coda); library(posterior); library(jsonlite)})
C <- fromJSON("validation/r-hub-live/bayesian-mcmc/cases.json", simplifyVector = FALSE)
dr <- fromJSON(file.path(Sys.getenv("FRESH"), "draws.json"), simplifyVector = TRUE)
cat(sprintf("R %s bayesmeta %s coda %s posterior %s; chains %d, iter %d, burn-in %d, base seed %d (+ c * 0x9E3779B1)\n", getRversion(), packageVersion("bayesmeta"),
  packageVersion("coda"), packageVersion("posterior"), C$chains, C$iter, C$burn, C$seed), file = stderr())
mcse_mean <- function(M) { n <- ncol(M); sqrt(sum(apply(M, 1, function(x) spectrum0.ar(x)$spec / n))) / nrow(M) }
mcse_sd <- function(M) {   # delta method on the variance: spectral SE of (x - mean)^2
  m <- mean(M); s <- sd(as.vector(M)); n <- ncol(M)
  sqrt(sum(apply((M - m)^2, 1, function(x) spectrum0.ar(x)$spec / n))) / nrow(M) / (2 * s)
}
out <- list()
for (d in C$data) for (p in C$priors) {
  key <- paste0(d$name, "|", p$name); y <- unlist(d$te); se <- unlist(d$se); v <- se^2
  tau.prior <- switch(p$type, halfnormal = local({ s <- p$scale; function(t) 2 * dnorm(t, 0, s) }),
                      halfcauchy = local({ s <- p$scale; function(t) 2 * dcauchy(t, 0, s) }), uniform = local({ u <- p$scale; function(t) dunif(t, 0, u) }))
  sd0 <- 1e3 * max(1, abs(y), se)
  b <- suppressWarnings(bayesmeta(y = y, sigma = se, tau.prior = tau.prior, mu.prior.mean = 0, mu.prior.sd = sd0, interval.type = "central"))
  A0 <- 1 / sd0^2
  cond <- function(t) { w <- 1 / (v + t^2); A <- A0 + sum(w); c(m = sum(w * y) / A, s2 = 1 / A) }
  dpost <- function(t) sapply(t, function(x) b$dposterior(tau = x))
  hi <- if (p$type == "uniform") p$scale else max(b$summary["95% upper", "tau"] * 40, 10 * sqrt(mean(v)))
  Ef <- function(f) {   # 0..hi, plus the tail hi..Inf (heavy-tailed tau priors: the tail of E[tau^2] is not negligible at 1e-6)
    g <- function(t) sapply(t, f) * dpost(t)
    a <- integrate(g, 0, hi, rel.tol = 1e-10, subdivisions = 2000L)$value
    b <- tryCatch(integrate(g, hi, Inf, rel.tol = 1e-8, subdivisions = 2000L)$value, error = function(e) 0)
    a + b }
  Em <- Ef(function(t) cond(t)["m"]); Em2 <- Ef(function(t) cond(t)["m"]^2); Es2 <- Ef(function(t) cond(t)["s2"])
  getm <- function(x) if (is.matrix(x)) x else do.call(rbind, lapply(x, as.numeric))   # chains x draws
  mu <- getm(dr[[key]]$mu); tau <- getm(dr[[key]]$tau)
  stopifnot(nrow(mu) == C$chains, ncol(mu) > 100)
  o <- list(mu_mean = Em, mu_sd = sqrt(Es2 + Em2 - Em^2), tau_mean = b$summary["mean", "tau"], tau_sd = b$summary["sd", "tau"])
  o$mu_mean__tol <- 3 * mcse_mean(mu); o$mu_sd__tol <- 3 * mcse_sd(mu); o$tau_mean__tol <- 3 * mcse_mean(tau); o$tau_sd__tol <- 3 * mcse_sd(tau)
  # split R-hat of the page's draws with posterior (draws x chains x variable); R supplies its own value, tolerance 1e-6
  rh <- function(M) rhat_basic(t(M))
  o$rhat_mu <- rh(mu); o$rhat_tau <- rh(tau); o$sameRun <- TRUE
  cat(sprintf("%s: MCSE mu mean %.2e sd %.2e; tau mean %.2e sd %.2e\n", key, o$mu_mean__tol / 3, o$mu_sd__tol / 3, o$tau_mean__tol / 3, o$tau_sd__tol / 3), file = stderr())
  out[[key]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
