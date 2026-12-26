# Reference for rbug-es-analyse-my-data-hk-collapse.test.mjs (metafor 4.8-0, R 4.5.1).
# Hartung-Knapp and unadjusted (z) intervals when the study estimates agree more closely than chance predicts.
suppressPackageStartupMessages(library(metafor))
cases <- list(identical2 = list(yi = c(0.5, 0.5), vi = c(0.04, 0.04)),
              identical3 = list(yi = rep(log(3.18), 3), vi = c(0.056, 0.015, 0.03)),
              close3 = list(yi = c(0.5, 0.5, 0.5001), vi = c(0.04, 0.04, 0.04)),
              close2 = list(yi = c(0.30, 0.31), vi = c(0.04, 0.05)),
              spread4 = list(yi = c(0.1, 0.9, -0.3, 0.6), vi = c(0.04, 0.05, 0.03, 0.06)))
out <- lapply(cases, function(d) { h <- rma(d$yi, d$vi, method = "REML", test = "knha"); z <- rma(d$yi, d$vi, method = "REML")
  list(yi = d$yi, vi = d$vi, mu = as.numeric(h$b), hk_lo = h$ci.lb, hk_hi = h$ci.ub, z_lo = z$ci.lb, z_hi = z$ci.ub, Q = h$QE, tau2 = h$tau2) })
num <- function(x) paste0("[", paste(formatC(x, digits = 15, format = "g"), collapse = ", "), "]")
cat("{\n", paste(sapply(names(out), function(n) { o <- out[[n]]
  sprintf('  "%s": {"yi": %s, "vi": %s, "mu": %.15g, "hk_lo": %.15g, "hk_hi": %.15g, "z_lo": %.15g, "z_hi": %.15g, "Q": %.15g, "tau2": %.15g}', n, num(o$yi), num(o$vi), o$mu, o$hk_lo, o$hk_hi, o$z_lo, o$z_hi, o$Q, o$tau2) }), collapse = ",\n"), "\n}\n")
