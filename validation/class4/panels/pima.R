source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
library(metafor)
library(pimeta)
cat("pimeta", as.character(packageVersion("pimeta")), "\n")
for (d in inp$datasets) {
  y <- num(d$y); se <- num(d$se)
  for (alpha in unlist(inp$alphas)) for (m in c("HTS", "HK", "SJ", "KR", "APX", "PL", "BC")) {
    g <- paste(d$id, alpha, m, sep = "|")
    fit <- try_(if (m %in% c("PL", "BC")) cima(y, se, alpha = alpha, method = m) else pima(y, se, alpha = alpha, method = m))
    for (f in c("muhat", "tau2h", "lpi", "upi", "lci", "uci")) {
      if (m %in% c("PL", "BC") && f %in% c("lpi", "upi")) next
      put(paste(g, f, sep = "|"), if (is.null(fit)) NULL else fit[[f]])
    }
  }
}
# independent exact profile-likelihood interval (base R, root tolerance 1e-12): the page's tight mode is compared with it
pl_exact <- function(y, se, alpha) {
  v <- se^2; ll <- function(mu, t) -0.5 * sum(log(v + t) + (y - mu)^2 / (v + t))
  top <- max(10 * var(y), 10 * max(v), 1e-8) + 1
  pll <- function(mu) { o <- optimize(function(t) ll(mu, t), c(0, top), maximum = TRUE, tol = 1e-14); max(o$objective, ll(mu, 0)) }
  fit <- rma(y, v, method = "ML", control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))
  mu0 <- as.numeric(fit$beta); ll0 <- ll(mu0, fit$tau2); cut <- qchisq(1 - alpha, 1)
  f <- function(mu) 2 * (ll0 - pll(mu)) - cut
  s <- max(fit$se, sqrt(min(v)) * 1e-3, 1e-12); lo <- mu0 - s; while (f(lo) < 0) lo <- mu0 - 2 * (mu0 - lo); hi <- mu0 + s; while (f(hi) < 0) hi <- mu0 + 2 * (hi - mu0)
  list(lci = uniroot(f, c(lo, mu0), tol = 1e-13)$root, uci = uniroot(f, c(mu0, hi), tol = 1e-13)$root, muhat = mu0, tau2h = fit$tau2)
}
for (d in inp$datasets) {
  y <- num(d$y); se <- num(d$se)
  for (alpha in unlist(inp$alphas)) {
    g <- paste(d$id, alpha, "PLexact", sep = "|"); ex <- try_(pl_exact(y, se, alpha))
    for (f in c("muhat", "tau2h", "lci", "uci")) put(paste(g, f, sep = "|"), if (is.null(ex)) NULL else ex[[f]])
  }
}
i <- 0
for (d in inp$datasets) {
  i <- i + 1
  if (length(d$y) > 12) next
  y <- num(d$y); se <- num(d$se); seed <- 1000L + (i - 1L); g <- paste(d$id, "0.05", "boot", sep = "|")
  RNGkind("Mersenne-Twister", "Inversion", "Rejection")
  fit <- try_(pima(y = y, se = se, alpha = 0.05, method = "boot", B = 6000L, seed = seed, parallel = FALSE, sampling = "table", nodes = 400L))
  for (f in c("muhat", "tau2h", "lpi", "upi", "lci", "uci")) put(paste(g, f, sep = "|"), if (is.null(fit)) NULL else fit[[f]])
}
save()
