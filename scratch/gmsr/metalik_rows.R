source("common.R")
suppressMessages({library(metaLik); library(metafor)})
cat("metaLik", as.character(packageVersion("metaLik")), "metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
ml <- function(y, v) rma(y, v, method = "ML", control = list(threshold = 1e-12, maxiter = 1000, tau2.max = 1e12))
row("M1a tau2 capped at 10000 (large-scale outcome)", {
  set.seed(21); k <- 12; v <- runif(k, 400, 2500); y <- rnorm(k, 500, sqrt(80000 + v)); d <- data.frame(y, v)
  f <- metaLik(y ~ 1, data = d, sigma2 = v); m <- ml(y, v)
  show(metaLik_tau2 = f$tau2.mle, metafor_ML_tau2 = m$tau2, metaLik_beta = f$beta.mle, metafor_beta = m$beta[1], metaLik_DL = f$tau2.dl)
  print(summary(f))
  # same data divided by 100 (tau2 should scale by 1e-4)
  d2 <- data.frame(y = y / 100, v = v / 1e4); f2 <- metaLik(y ~ 1, data = d2, sigma2 = v); show(rescaled_metaLik_tau2_x1e4 = f2$tau2.mle * 1e4)
})
row("M1b small-scale outcome coarse tolerance", {
  for (sc in c(1, 0.1, 0.03, 0.01, 0.001)) {
    set.seed(22); k <- 10; v <- runif(k, 0.01, 0.05) * sc^2; y <- rnorm(k, 0.2 * sc, sqrt(0.03 * sc^2 + v)); d <- data.frame(y, v)
    f <- metaLik(y ~ 1, data = d, sigma2 = v); m <- ml(y, v)
    cat("scale", sc, " metaLik tau2", format(f$tau2.mle, digits = 8), " metafor ML", format(m$tau2, digits = 8), " rel diff %", round(100 * (f$tau2.mle / m$tau2 - 1), 3), " | beta", f$beta.mle, m$beta[1], " | se", sqrt(diag(as.matrix(vcov(f))))[1], m$se, "\n")
  }
  cat("optimize default tol:", .Machine$double.eps^0.25, "\n")
})
row("M2 tau2 never exactly 0", {
  y <- c(0.20, 0.21, 0.19, 0.20, 0.22, 0.18); v <- rep(0.04, 6); d <- data.frame(y, v)
  f <- metaLik(y ~ 1, data = d, sigma2 = v); m <- ml(y, v); show(metaLik_tau2 = f$tau2.mle, metafor_ML = m$tau2, DL = f$tau2.dl)
  cat("logLik df:", attr(logLik(f), "df"), "\n"); print(summary(f))
  tt <- tryCatch(test.metaLik(f, param = 1, value = 0, print = FALSE), error = function(e) conditionMessage(e)); print(tt)
})
row("M3 logLik df and constant", {
  data(dat.bcg, package = "metadat"); es <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); d <- data.frame(y = as.numeric(es$yi), v = as.numeric(es$vi))
  f <- metaLik(y ~ 1, data = d, sigma2 = v); m <- ml(d$y, d$v)
  ll <- logLik(f); show(metaLik_logLik = as.numeric(ll), metaLik_df = attr(ll, "df"), metaLik_AIC = AIC(f), metafor_logLik = as.numeric(logLik(m)), metafor_df = attr(logLik(m), "df"), metafor_AIC = AIC(m))
  cat("difference in logLik:", as.numeric(logLik(m)) - as.numeric(ll), "  -(k/2)*log(2*pi) =", -nrow(d) / 2 * log(2 * pi), "\n")
  cat("length of object$mle:", length(f$mle), " names:", names(f$mle), "\n")
  show(tau2_metaLik = f$tau2.mle, tau2_metafor = m$tau2)
  f2 <- metaLik(y ~ ablat, data = cbind(d, ablat = dat.bcg$ablat), sigma2 = v); cat("with one moderator: df", attr(logLik(f2), "df"), " (expected 3)\n")
})
row("M4 try-error assigned into a numeric vector", {
  us <- rep(NA_real_, 3); us[1] <- 1.5; us[2] <- try(stop("boom"), silent = TRUE); cat("class after assignment:", class(us), "\n"); print(us)
  cat("inherits(us[2], 'try-error'):", inherits(us[2], "try-error"), "\n")
  r <- tryCatch(us + 1, error = function(e) conditionMessage(e)); print(r)
})
row("M4b try to trigger it through the package (profile with extreme data)", {
  y <- c(0, 0, 0, 1e-300, 0); v <- c(1e-300, 1, 1, 1, 1); d <- data.frame(y, v)
  f <- tryCatch(metaLik(y ~ 1, data = d, sigma2 = v), error = function(e) { cat("fit error:", conditionMessage(e), "\n"); NULL })
  if (!is.null(f)) { print(f$tau2.mle); print(tryCatch(profile(f, param = 1, plot = FALSE), error = function(e) conditionMessage(e))) }
})
row("M5 rare events input", { cat("metaLik takes y and sigma2 only (normal-normal model); by reading. Zero-cell log OR is not finite without a correction:\n"); print(escalc("OR", ai = 0, n1i = 50, ci = 3, n2i = 50, add = 0)) })
# extras
row("MX1 Skovgaard and LRT test on BCG vs metafor profile-likelihood CI", {
  data(dat.bcg, package = "metadat"); es <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); d <- data.frame(y = as.numeric(es$yi), v = as.numeric(es$vi))
  f <- metaLik(y ~ 1, data = d, sigma2 = v); print(summary(f)); print(tryCatch(test.metaLik(f, param = 1, value = 0), error = function(e) conditionMessage(e)))
  print(str(f[c("beta.mle", "tau2.mle", "vcov", "max.lik", "beta.dl", "tau2.dl", "vcov.dl")]))
  pr <- tryCatch(profile(f, param = 1, plot = FALSE), error = function(e) conditionMessage(e)); print(pr)
})
row("MX2 k = 2 and k = 3", { for (k in 2:3) { y <- c(0.1, 0.6, 0.3)[1:k]; v <- c(0.02, 0.03, 0.05)[1:k]; f <- tryCatch(metaLik(y ~ 1, data = data.frame(y, v), sigma2 = v), error = function(e) conditionMessage(e)); if (is.character(f)) print(f) else { print(c(f$tau2.mle, f$beta.mle)); print(tryCatch(summary(f), error = function(e) conditionMessage(e))) } } })
row("MX3 weights argument without sigma2", { y <- c(0.1, 0.6, 0.3, 0.4); v <- c(0.02, 0.03, 0.05, 0.01); f <- tryCatch(metaLik(y ~ 1, data = data.frame(y, v), weights = 1 / v), error = function(e) conditionMessage(e)); if (is.character(f)) print(f) else print(c(f$tau2.mle, f$beta.mle)); g <- metaLik(y ~ 1, data = data.frame(y, v), sigma2 = v); print(c(g$tau2.mle, g$beta.mle)) })
sessionInfo()
