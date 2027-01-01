# Live R reference: bayesmeta::bayesmeta (exact integration over tau; central 95% intervals). tau summaries come straight from bayesmeta.
# For mu and the predictive distribution bayesmeta's own mu SD is a grid approximation (the repo's pc2 check saw up to 4e-3 off), so mu/pred
# mean and SD are the exact rule  var(mu) = E[s2(tau)] + var(m(tau)),  var(pred) = E[tau^2] + var(mu)  integrated over bayesmeta's own tau
# posterior (b$dposterior); mu/pred quantiles are computed exactly by root-finding on the same mixture (bayesmeta's own summary quantiles are grid-based and printed for comparison).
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
  Ef <- function(f) {   # 0..hi, plus the tail hi..Inf (heavy-tailed tau priors: the tail of E[tau^2] is not negligible at 1e-6)
    g <- function(t) sapply(t, f) * dpost(t)
    a <- integrate(g, 0, hi, rel.tol = 1e-10, subdivisions = 2000L)$value
    b <- tryCatch(integrate(g, hi, Inf, rel.tol = 1e-8, subdivisions = 2000L)$value, error = function(e) 0)
    a + b }
  Em <- Ef(function(t) cond(t)["m"]); Em2 <- Ef(function(t) cond(t)["m"]^2); Es2 <- Ef(function(t) cond(t)["s2"]); Et2 <- Ef(function(t) t^2)
  varmu <- Es2 + Em2 - Em^2
  # exact central quantiles of the mu / predictive mixtures: root of  int pnorm((x - m(t)) / sd(t)) p(t | y) dt = prob
  Fmix <- function(x, pred) Ef(function(t) { cc <- cond(t); pnorm((x - cc["m"]) / sqrt(cc["s2"] + if (pred) t^2 else 0)) })
  qmix <- function(prob, pred) { c0 <- cond(0.5 * mean(sqrt(v))); sc <- sqrt(c0["s2"] + if (pred) mean(v) else 0) * 40 + 1
    uniroot(function(x) Fmix(x, pred) - prob, c(Em - 50 * sc, Em + 50 * sc), tol = 1e-12, extendInt = "yes")$root }
  qb <- c(mu_lower = o$mu_lower, mu_median = o$mu_median, mu_upper = o$mu_upper, pred_lower = o$pred_lower, pred_median = o$pred_median, pred_upper = o$pred_upper)
  for (pr in c("mu", "pred")) for (q in list(c("lower", 0.025), c("median", 0.5), c("upper", 0.975))) o[[paste0(pr, "_", q[1])]] <- qmix(as.numeric(q[2]), pr == "pred")
  cat(sprintf("%s: max |bayesmeta quantile - exact quantile| = %.2e\n", key, max(abs(qb - unlist(o[names(qb)])))), file = stderr())
  o$mu_mean <- Em; o$mu_sd <- sqrt(varmu); o$pred_mean <- Em; o$pred_sd <- sqrt(Et2 + varmu)
  out[[key]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
