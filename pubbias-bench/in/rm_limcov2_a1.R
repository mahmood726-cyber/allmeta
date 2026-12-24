## limitmeta CI coverage under its own model (Ruecker 2011): y_i = beta + sqrt(s_i^2 + tau^2) * (alpha + eps_i)
suppressMessages({library(meta); library(metasens)}); options(warn = -1)
cat(R.version.string, "meta", as.character(packageVersion("meta")), "metasens", as.character(packageVersion("metasens")), "\n")
ALPHA <- 1
set.seed(20261224 + ALPHA)
nrep <- 2000; beta <- 0.3; nfail <- 0
res <- NULL
t0 <- Sys.time()
for (k in c(5, 10, 20)) for (tau2 in c(0, 0.05, 0.2)) {
  tau <- sqrt(tau2); target <- beta + tau * ALPHA
  cov <- matrix(NA, nrep, 4, dimnames = list(NULL, c("beta0", "betalim", "mulim", "random"))); est <- cov; tauhat <- rep(NA_real_, nrep)
  for (r in 1:nrep) {
    s <- runif(k, 0.1, 0.5); y <- beta + sqrt(s^2 + tau2) * (ALPHA + rnorm(k))
    m <- try(metagen(y, s, method.tau.ci = ""), silent = TRUE); if (inherits(m, "try-error")) { nfail <- nfail + 1; next }; tauhat[r] <- m$tau
    for (ma in c("beta0", "betalim", "mulim")) { l <- try(limitmeta(m, method.adjust = ma), silent = TRUE)
      if (!inherits(l, "try-error")) { cov[r, ma] <- l$lower.adjust <= target && target <= l$upper.adjust; est[r, ma] <- l$TE.adjust } }
    cov[r, "random"] <- m$lower.random <= target && target <= m$upper.random; est[r, "random"] <- m$TE.random
  }
  res <- rbind(res, data.frame(alpha = ALPHA, k = k, tau2 = tau2, target = target, nrep = nrep,
     cov.beta0 = mean(cov[, 1], na.rm = TRUE), cov.betalim = mean(cov[, 2], na.rm = TRUE), cov.mulim = mean(cov[, 3], na.rm = TRUE), cov.random = mean(cov[, 4], na.rm = TRUE),
     cov.beta0.tauhat0 = mean(cov[which(tauhat == 0), 1], na.rm = TRUE), share.tauhat0 = mean(tauhat == 0, na.rm = TRUE),
     bias.beta0 = mean(est[, 1], na.rm = TRUE) - target, bias.betalim = mean(est[, 2], na.rm = TRUE) - target, bias.mulim = mean(est[, 3], na.rm = TRUE) - target, nNA = sum(is.na(cov[, 1]))))
  cat("done k", k, "tau2", tau2, format(Sys.time() - t0), "\n")
}
print(res, digits = 3)
cat("Monte-Carlo SE of a coverage of 0.95 with", nrep, "replicates:", round(sqrt(.95 * .05 / nrep), 4), "\n")
cat("metagen (REML, metafor) failures skipped:", nfail, "\n")
