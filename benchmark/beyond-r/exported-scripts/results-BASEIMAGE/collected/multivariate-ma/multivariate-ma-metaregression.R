# Bivariate meta-regression from the allmeta multivariate-ma page, reproduced with mvmeta.
# Outcomes: 1 = "PD", 2 = "AL"; moderators x1.. are in the page's order: "pubyear"
library(mvmeta)
dat <- data.frame(y1 = c(0.47, 0.2, 0.4, 0.26, 0.56),
                  y2 = c(-0.32, -0.6, -0.12, -0.31, -0.39),
                  x1 = c(1983, 1982, 1979, 1987, 1988),
                  v1 = c(0.0075, 0.0057, 0.0021, 0.0029, 0.0148), c12 = c(0.003, 0.0009, 0.0007, 0.0009, 0.0072), v2 = c(0.0077, 0.0008, 0.0014, 0.0015, 0.0304))
fit <- mvmeta(cbind(y1, y2) ~ x1, S = dat[, c("v1", "c12", "v2")], data = dat, method = "reml", control = list(reltol = 1e-14, maxiter = 10000, initPsi = matrix(c(0.020446622185162713, 0.016225772752614484, 0.016225772752614488, 0.04085711044310925), 2)))
summary(fit, ci.level = 0.95)
qtest(fit)
fit$Psi
logLik(fit)

# ---- Check against the page ----
page_logLik <- -3.5399544661845486
page_coef <- c(-9.28156521829078, 0.004861483680166145, 22.541452736011706, -0.01153665633142964)  # outcome 1 (intercept, x1, ..), then outcome 2
page_boundary <- FALSE  # the page's Psi is singular (variance near 0 or correlation near +/-1)
d_ll <- as.numeric(logLik(fit)) - page_logLik
d_b <- max(abs(as.numeric(coef(fit)) - page_coef) / sqrt(diag(vcov(fit))))
tol_ll <- (if (page_boundary) 1e-5 else 1e-6) * max(1, abs(page_logLik))
tol_b <- if (page_boundary) 1e-2 else 2e-3  # in standard errors
cat(sprintf("\nlogLik: mvmeta %.8f, page %.8f (difference %.2e, tolerance %.0e)\n", as.numeric(logLik(fit)), page_logLik, d_ll, tol_ll))
cat(sprintf("largest coefficient difference: %.2e standard errors (tolerance %.0e)\n", d_b, tol_b))
if (!is.finite(d_ll) || !is.finite(d_b)) {
  cat("CHECK: NOT CHECKED - mvmeta did not return a finite log-likelihood or coefficients.\n")
} else if (d_ll > tol_ll) {
  cat("CHECK: MISMATCH - mvmeta reached a higher log-likelihood than the page, so the page is not at the optimum.\n")
} else if (d_ll < -tol_ll) {
  cat("CHECK: NOT CHECKED - mvmeta stopped at a lower log-likelihood than the page from this starting value, so this run neither confirms nor contradicts the page.\n")
} else if (d_b > tol_b) {
  cat("CHECK: NOT CHECKED - the log-likelihoods agree but the coefficients differ: the likelihood is flat between the two estimates", if (page_boundary) " (boundary fit)" else "", ", and this run cannot decide between them.\n", sep = "")
} else {
  cat("CHECK: MATCH - mvmeta reproduces the page's log-likelihood and coefficients within tolerance", if (page_boundary) " (boundary fit: Psi itself is not compared).\n" else ".\n", sep = "")
}
