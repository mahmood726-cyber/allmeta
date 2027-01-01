# Live R reference: bayesmeta::bayesmeta (exact integration over tau; central 95% intervals). tau summaries come straight from bayesmeta.
# For mu and the predictive distribution bayesmeta's own mu SD is a grid approximation (the repo's pc2 check saw up to 4e-3 off), so mu/pred
# mean and SD are the exact rule  var(mu) = E[s2(tau)] + var(m(tau)),  var(pred) = E[tau^2] + var(mu)  integrated over bayesmeta's own tau
# posterior (b$dposterior); mu/pred quantiles are bayesmeta's.
suppressPackageStartupMessages({library(bayesmeta); library(jsonlite)})
C <- fromJSON("validation/r-hub-live/bayesian-ma/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s bayesmeta %s\n", getRversion(), packageVersion("bayesmeta")), file = stderr())
out <- list()
for (d in C$data) for (p in C$priors) {
  y <- unlist(d$y); se <- unlist(d$se); v <- se^2; k <- length(y); tp <- p$tau
  tau.prior <- switch(tp$type,
    halfnormal = local({ s <- tp$scale; function(t) 2 * dnorm(t, 0, s) }),
    halfcauchy = local({ s <- tp$scale; function(t) 2 * dcauchy(t, 0, s) }),
    uniform = local({ u <- tp$upper; function(t) dunif(t, 0, u) }),
    dumouchel = "DuMouchel")
  args <- list(y = y, sigma = se, tau.prior = tau.prior, interval.type = "central")
  if (p$mu$type == "normal") { args$mu.prior.mean <- p$mu$mean; args$mu.prior.sd <- p$mu$sd }
  b <- tryCatch(suppressWarnings(do.call(bayesmeta, args)), error = function(e) NULL)
  key <- paste0(d$name, "|", p$name)
  if (is.null(b)) { out[[key]] <- list(refused = TRUE); next }
  S <- b$summary
  o <- list(tau_mean = S["mean", "tau"], tau_median = S["median", "tau"], tau_sd = S["sd", "tau"], tau_lower = S["95% lower", "tau"],
            tau_upper = S["95% upper", "tau"], tau_mode = S["mode", "tau"],
            mu_median = S["median", "mu"], mu_lower = S["95% lower", "mu"], mu_upper = S["95% upper", "mu"],
            pred_median = S["median", "theta"], pred_lower = S["95% lower", "theta"], pred_upper = S["95% upper", "theta"])
  A0 <- if (p$mu$type == "normal") 1 / p$mu$sd^2 else 0; m0 <- if (p$mu$type == "normal") p$mu$mean else 0
  cond <- function(t) { w <- 1 / (v + t^2); A <- A0 + sum(w); c(m = (A0 * m0 + sum(w * y)) / A, s2 = 1 / A) }
  dpost <- function(t) sapply(t, function(x) b$dposterior(tau = x))
  hi <- max(S["95% upper", "tau"] * 40, 10 * sqrt(mean(v)))
  if (tp$type == "uniform") hi <- tp$upper
  Ef <- function(f) integrate(function(t) sapply(t, f) * dpost(t), 0, hi, rel.tol = 1e-10, subdivisions = 2000L)$value
  Em <- Ef(function(t) cond(t)["m"]); Em2 <- Ef(function(t) cond(t)["m"]^2); Es2 <- Ef(function(t) cond(t)["s2"]); Et2 <- Ef(function(t) t^2)
  varmu <- Es2 + Em2 - Em^2
  o$mu_mean <- Em; o$mu_sd <- sqrt(varmu); o$pred_mean <- Em; o$pred_sd <- sqrt(Et2 + varmu)
  out[[key]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
