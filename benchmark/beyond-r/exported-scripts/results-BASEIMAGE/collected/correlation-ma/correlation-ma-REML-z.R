# Correlation meta-analysis exported from allmeta correlation-ma (plus panel).
# Reproduces the selected analysis: method = REML, CI test = z, k = 8.
# Requires the metafor package: install.packages("metafor")
suppressPackageStartupMessages(library(metafor))
dat <- data.frame(
  label = c("Study A", "Study B", "Study C", "Study D", "Study E", "Study F", "Study G", "Study H"),
  r = c(0.45, 0.3, 0.55, 0.2, 0.38, 0.62, 0.28, 0.5),
  n = c(40, 55, 30, 80, 65, 25, 90, 45),
  stringsAsFactors = FALSE)
# Fisher z: yi = atanh(r), vi = 1/(n - 3)
dat <- escalc(measure = "ZCOR", ri = r, ni = n, data = dat)
# test = "z": Wald; "knha": Hartung-Knapp-Sidik-Jonkman; "adhoc": HKSJ with q floored at 1
fit <- rma(yi, vi, data = dat, method = "REML", test = "z",
  control = list(threshold = 1e-12, maxiter = 10000, stepadj = 0.5, tol = .Machine$double.eps^0.75))
print(fit)
k <- fit$k
mu <- as.numeric(fit$b)
# 95% prediction interval with t on k - 1 df (Cochrane Handbook v6.5), formed explicitly:
# metafor's predict() uses the normal quantile for test = "z" fits.
pint <- mu + c(-1, 1) * qt(0.975, df = k - 1) * sqrt(fit$tau2 + fit$se^2)
res <- c(r = tanh(mu), r_lo = tanh(fit$ci.lb), r_hi = tanh(fit$ci.ub), r_pi_lo = tanh(pint[1]), r_pi_hi = tanh(pint[2]),
  tau2_z = fit$tau2, I2 = fit$I2, Q = fit$QE)
print(round(res, 4))
j <- function(x) if (length(x) == 1) { if (is.na(x)) "null" else sprintf("%.17g", x) } else paste0("[", paste(vapply(x, function(e) if (is.na(e)) "null" else sprintf("%.17g", e), ""), collapse = ","), "]")
cat("ALMJSON:", paste0("{\"k\":", k, ",\"mu_z\":", j(mu), ",\"se_z\":", j(fit$se), ",\"tau2_z\":", j(fit$tau2), ",\"I2\":", j(fit$I2), ",\"Q\":", j(fit$QE), ",\"ciLo\":", j(fit$ci.lb), ",\"ciHi\":", j(fit$ci.ub), ",\"piLo\":", j(pint[1]), ",\"piHi\":", j(pint[2]), "}"), "\n", sep = "")
