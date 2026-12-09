# Check the "Full Bayesian (integrate over tau)" fixture against the real
# bayesmeta package. bayesmeta is NOT available in the cloud webR session, so
# this script is for a local R with bayesmeta + jsonlite installed (pc2).
#
#   cd bayesian-ma/tests && Rscript bayes-full-bayesmeta-pc2.R
#
# It reads fixtures/bayes-full-reference.json (written by
# bayes-full-reference.R; the JS engine bayes-full.js is tested against that
# fixture to 1e-6 by bayes-full.test.cjs), refits every case with
# bayesmeta::bayesmeta() and prints the largest |fixture - bayesmeta| /
# max(1, |bayesmeta|) per case and quantity group. Exit status 1 if any
# difference exceeds its tolerance.
#
# Tolerances: tau summaries and Bayes factors 1e-5 (bayesmeta integrates tau
# exactly with integrate()); mu / predictive / shrinkage summaries 1e-4
# (bayesmeta approximates these normal mixtures on a DIRECT grid; delta and
# epsilon are tightened below); modes 1e-3 (optimize() default tolerance).
suppressPackageStartupMessages({ library(bayesmeta); library(jsonlite) })
cat("bayesmeta", as.character(packageVersion("bayesmeta")), "\n")
fx <- fromJSON("fixtures/bayes-full-reference.json", simplifyVector = FALSE)
val <- function(x) if (is.null(x)) NA_real_ else if (identical(x, "Infinity")) Inf else if (identical(x, "-Infinity")) -Inf else as.numeric(x)
tauprior <- function(p) switch(p$type,
  halfnormal = function(t) dhalfnormal(t, scale = p$scale),
  halfcauchy = function(t) dhalfcauchy(t, scale = p$scale),
  halft = function(t) dhalft(t, df = p$df, scale = p$scale),
  uniform = function(t) dunif(t, 0, p$upper),
  exponential = function(t) dexp(t, rate = p$rate),
  lognormal = function(t) dlnorm(t, p$meanlog, p$sdlog),
  jeffreys = "Jeffreys", dumouchel = "DuMouchel", conventional = "conventional")
rel <- function(a, b) if (is.na(a) || is.na(b)) NA else if (is.infinite(a) || is.infinite(b)) (if (a == b) 0 else Inf) else abs(a - b) / max(1, abs(b))
TOL <- c(tau = 1e-5, mu = 1e-4, pred = 1e-4, shrink = 1e-4, mode = 1e-3, bf = 1e-5)
bad <- 0
for (cs in fx$cases) {
  r <- cs$result
  id <- paste(cs$dataset, cs$tauPrior$type, cs$muPrior$type)
  if (!is.null(r$error)) { cat(sprintf("%-40s fixture refused: %s\n", id, r$error)); next }
  y <- unlist(cs$y); se <- unlist(cs$se)
  mp <- if (cs$muPrior$type == "flat") c(mean = NA, sd = NA) else c(mean = cs$muPrior$mean, sd = cs$muPrior$sd)
  b <- tryCatch(bayesmeta(y = y, sigma = se, tau.prior = tauprior(cs$tauPrior), mu.prior = mp,
                          delta = 1e-4, epsilon = 1e-7), error = function(e) e)
  if (inherits(b, "error")) { cat(sprintf("%-40s bayesmeta error: %s\n", id, conditionMessage(b))); bad <- bad + 1; next }
  d <- list(); nonexist <- character(0); nmiss <- 0
  # fixture "Infinity" = the moment does not exist (analytic tail argument);
  # listed with bayesmeta's value for information, not compared.
  # An NA from bayesmeta counts as a failure (a comparison that did not run).
  add <- function(g, a, bm) {
    if (identical(a, "Infinity")) { nonexist <<- c(nonexist, sprintf("%s(bayesmeta %s)", g, format(bm, digits = 6))); return() }
    if (is.null(a)) return()
    if (is.na(bm)) { nmiss <<- nmiss + 1; return() }
    d[[g]] <<- max(c(d[[g]], rel(val(a), bm)), na.rm = TRUE)
  }
  S <- b$summary
  q <- function(...) tryCatch(b$qposterior(...), error = function(e) NA)
  pi_ <- function(...) tryCatch(b$post.interval(...), error = function(e) c(NA, NA))
  # tau
  add("tau", r$tau$median, q(tau.p = 0.5)); add("tau", r$tau$mean, S["mean", "tau"])
  add("tau", r$tau$sd, S["sd", "tau"])
  add("tau", r$tau$lower, q(tau.p = 0.025)); add("tau", r$tau$upper, q(tau.p = 0.975))
  st <- pi_(tau.level = 0.95, method = "shortest"); add("tau", r$tau$slower, st[1]); add("tau", r$tau$supper, st[2])
  add("mode", r$tau$mode, S["mode", "tau"])
  # mu
  add("mu", r$mu$median, q(mu.p = 0.5)); add("mu", r$mu$mean, S["mean", "mu"]); add("mu", r$mu$sd, S["sd", "mu"])
  add("mu", r$mu$lower, q(mu.p = 0.025)); add("mu", r$mu$upper, q(mu.p = 0.975))
  sm <- pi_(mu.level = 0.95, method = "shortest"); add("mu", r$mu$slower, sm[1]); add("mu", r$mu$supper, sm[2])
  add("mode", r$mu$mode, S["mode", "mu"])
  # posterior predictive ("theta" column of $summary)
  # (predict = TRUE: without it bayesmeta's theta quantiles are not the predictive)
  add("pred", r$pred$median, q(theta.p = 0.5, predict = TRUE)); add("pred", r$pred$mean, S["mean", "theta"]); add("pred", r$pred$sd, S["sd", "theta"])
  add("pred", r$pred$lower, q(theta.p = 0.025, predict = TRUE)); add("pred", r$pred$upper, q(theta.p = 0.975, predict = TRUE))
  sp <- pi_(theta.level = 0.95, method = "shortest", predict = TRUE); add("pred", r$pred$slower, sp[1]); add("pred", r$pred$supper, sp[2])
  add("mode", r$pred$mode, S["mode", "theta"])
  # shrinkage ($theta: rows y, sigma, mode, median, mean, sd, 95% lower, 95% upper)
  for (i in seq_along(r$shrink)) {
    s <- r$shrink[[i]]
    add("shrink", s$mean, b$theta["mean", i]); add("shrink", s$sd, b$theta["sd", i])
    add("shrink", s$median, b$theta["median", i])
    add("shrink", s$lower, q(theta.p = 0.025, individual = i)); add("shrink", s$upper, q(theta.p = 0.975, individual = i))
  }
  # Bayes factors (H0:H1) and marginal likelihood
  BF <- b$bayesfactor
  if (!is.null(r$bf_tau0)) add("bf", r$bf_tau0, BF["actual", "tau=0"])
  if (!is.null(r$bf_mu0)) add("bf", r$bf_mu0, BF["actual", "mu=0"])
  if (!is.null(r$logml)) add("bf", r$logml, log(b$marginal.likelihood))
  fails <- names(d)[!is.na(unlist(d)) & unlist(d) > TOL[names(d)]]
  if (nmiss) fails <- c(fails, paste(nmiss, "NA from bayesmeta"))
  bad <- bad + length(fails)
  cat(sprintf("%-40s %s%s%s\n", id, paste(sprintf("%s=%.1e", names(d), unlist(d)), collapse = " "),
              if (length(nonexist)) paste("  does-not-exist:", paste(nonexist, collapse = ",")) else "",
              if (length(fails)) paste("  FAIL:", paste(fails, collapse = ",")) else ""))
}
cat(if (bad) paste(bad, "difference(s) above tolerance\n") else "all within tolerance\n")
quit(status = if (bad) 1 else 0)
