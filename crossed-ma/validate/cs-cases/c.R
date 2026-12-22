# CS / REML profile limits for crossed-ma (PR 1185). Columns: y = yi, v = vi, i = inner level, o = outer level.
# Run in the folder that holds c0.csv, c20.csv and c42.csv. For each file prints the fit, metafor's confint() for rho and tau2,
# and metafor's log-likelihood drop at the corrected page's lower rho limit (target qchisq(.95, 1) / 2 = 1.920729; at rho = -1 the drop may be smaller: the bound).
suppressMessages(library(metafor))
page <- c("0" = -0.7477, "20" = -0.3517, "42" = -1)
for (k in c(0, 20, 42)) {
  d <- read.csv(paste0("c", k, ".csv"))
  f <- function(...) rma.mv(y, v, random = ~ factor(i) | o, struct = "CS", method = "REML", data = d, ...)
  r <- f(); x <- page[[as.character(k)]]
  cat("\ncase", k, "rho", r$rho, "tau2", r$tau2, "logLik", as.numeric(logLik(r)), "\n")
  print(confint(r, rho = 1)$random, digits = 10); print(confint(r, tau2 = 1)$random, digits = 10)
  b <- max(sapply(c(.001, .01, .05, .2, .4, .6, .8), function(s) tryCatch(as.numeric(logLik(f(rho = x, control = list(tau2.init = s)))), error = function(e) -Inf)))
  cat("rho fixed at", x, "drop", as.numeric(logLik(r)) - b, "\n")
}
cat("\n"); print(R.version.string); print(packageVersion("metafor"))
