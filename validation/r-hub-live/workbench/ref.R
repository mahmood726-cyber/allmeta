# metafor PM solves Q(tau2) = k - 1 with uniroot, default tol .Machine$double.eps^0.25 (~1.2e-4): its own approximation, visible in tau2 at the 1e-5 level. Run with tol 1e-12 (root found by the page to 1e-16; checked independently by bisection).
# Live R reference: metafor::rma(method = "PM") pooled mu/SE/z-CI, tau2, Q, Q-based I2 = (Q - df)/Q, metafor's tau2-based I2, confint() Q-profile
# CIs for tau2 and I2, and the 95% prediction interval with t on k-1 df (rma(test = "t") + predict()).
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
C <- fromJSON("validation/r-hub-live/workbench/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metafor %s\n", getRversion(), packageVersion("metafor")), file = stderr())
out <- list()
for (d in C) {
  y <- unlist(d$est); se <- unlist(d$se); k <- length(y); df <- k - 1
  f <- rma(y, sei = se, method = "PM", test = "z", control = list(tol = 1e-12, maxiter = 10000)); ft <- rma(y, sei = se, method = "PM", test = "t", control = list(tol = 1e-12, maxiter = 10000))
  pr <- predict(ft)
  o <- list(mu = unname(coef(f)), se = f$se, lo = f$ci.lb, hi = f$ci.ub, tau2 = f$tau2, Q = f$QE,
            I2 = if (df > 0) max(0, 100 * (f$QE - df) / f$QE) else 0, I2tau = f$I2, piLo = pr$pi.lb, piHi = pr$pi.ub)
  if (df > 0) {
    ci <- tryCatch(suppressWarnings(confint(f, control = list(tol = 1e-12))$random), error = function(e) NULL)
    if (!is.null(ci)) { o$tau2Lo <- ci["tau^2", "ci.lb"]; o$tau2Hi <- ci["tau^2", "ci.ub"]; o$I2Lo <- ci["I^2(%)", "ci.lb"]; o$I2Hi <- ci["I^2(%)", "ci.ub"] }
  }
  out[[d$name]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
