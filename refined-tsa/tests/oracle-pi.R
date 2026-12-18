# refined-tsa/tests/oracle-pi.R -- amendment A4: REML prediction-interval reference with a strict convergence threshold.
# metafor's default REML stopping rule (threshold 1e-5 on the change in tau^2) leaves tau^2 errors of order 1e-6 to
# 1e-5, larger than the pre-registered 1e-8 PI tolerance. This script refits with threshold 1e-13 and also records the
# REML score (derivative of the restricted log-likelihood) at the default and the strict fit.
# Usage: Rscript --vanilla oracle-pi.R oracle.json oracle-pi.json
suppressMessages({ library(metafor); library(jsonlite) })
a <- commandArgs(trailingOnly = TRUE)
O <- fromJSON(a[1], simplifyVector = TRUE)
reml_score <- function(y, v, t2) { w <- 1 / (v + t2); mu <- sum(w * y) / sum(w)
  -0.5 * sum(w) + 0.5 * sum(w^2 * (y - mu)^2) + 0.5 * sum(w^2) / sum(w) }
out <- list(metafor = as.character(packageVersion("metafor")), corpus = list())
for (n in names(O$corpus)) {
  d <- as.data.frame(O$corpus[[n]]$rows)
  if (!is.null(d$order)) d <- d[order(d$order), ]
  d <- d[!(d$eI == 0 & d$eC == 0), ]
  es <- escalc("RR", ai = d$eI, n1i = d$nI, ci = d$eC, n2i = d$nC, to = "only0", add = 0.5)
  res <- list()
  for (k in 2:nrow(d)) {
    e <- es[1:k, ]
    f0 <- tryCatch(rma(yi, vi, data = e, method = "REML"), error = function(x) NULL)
    f <- tryCatch(rma(yi, vi, data = e, method = "REML", control = list(threshold = 1e-13, maxiter = 100000, stepadj = 0.5)), error = function(x) NULL)
    if (is.null(f)) { res[[k - 1]] <- list(k = k, error = "REML did not converge"); next }
    q <- qt(0.975, k - 1); h <- q * sqrt(f$tau2 + f$se^2)
    res[[k - 1]] <- list(k = k, tau2 = f$tau2, mu = as.numeric(f$b), se = f$se, pi_lb = as.numeric(f$b) - h, pi_ub = as.numeric(f$b) + h,
      score_strict = if (f$tau2 > 0) reml_score(e$yi, e$vi, f$tau2) else NA,
      tau2_default = if (!is.null(f0)) f0$tau2 else NA, score_default = if (!is.null(f0) && f0$tau2 > 0) reml_score(e$yi, e$vi, f0$tau2) else NA)
  }
  out$corpus[[n]] <- res
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, na = "null"), a[2])
cat("wrote", a[2], "\n")
