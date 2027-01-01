# Live R reference: metafor FE pool; Egger regression as lm(yi/sei ~ 1/sei) (intercept = asymmetry, t with k-2 df) cross-checked
# with regtest(model = "lm"); trimfill (FE, L0, side chosen by metafor); LFK index as a second implementation of the
# Furuya-Kanamori, Barendregt & Doi (2018) definition (no CRAN function is called for it).
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/funnel-plot/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metafor %s\n", getRversion(), packageVersion("metafor")), file = stderr())
lfk_index <- function(TE, se) {
  K <- length(TE); o <- order(TE); te <- TE[o]; v <- se[o]^2
  N <- 100 * max(v) / v; sN <- sum(N); cum <- cumsum(N)
  lower <- (cum - N + N / 2 - 0.5) / sN; upper <- ((sN - cum) + N / 2 + 0.5) / sN
  z <- ifelse(lower <= upper, qnorm(lower), -qnorm(upper))
  j <- which.min(abs(z)); dte <- te - te[j]
  slope <- (max(z) - min(z)) / (max(dte) - min(dte))
  5 / (2 * K) * sum(z + slope * dte)
}
out <- list()
for (cs in cases) {
  yi <- unlist(cs$yi); sei <- unlist(cs$sei); vi <- sei^2; k <- length(yi)
  fe <- rma.uni(yi, vi, method = "FE")
  x <- 1 / sei; y <- yi / sei
  eg <- lm(y ~ x); s <- summary(eg)$coefficients
  rt <- regtest(fe, model = "lm")
  o <- list(fe_mu = unname(coef(fe)[1]), fe_se = fe$se, fe_ci_lb = fe$ci.lb, fe_ci_ub = fe$ci.ub,
            egger_intercept = s[1, 1], egger_intercept_se = s[1, 2], egger_t = s[1, 3], egger_df = k - 2, egger_p = s[1, 4],
            egger_slope = s[2, 1], egger_slope_se = s[2, 2], regtest_p = rt$pval, lfk = lfk_index(yi, sei))
  tf <- tryCatch(suppressWarnings(trimfill(fe, estimator = "L0")), error = function(e) NULL)
  if (!is.null(tf)) o <- c(o, list(tf_k0 = tf$k0, tf_mu = unname(coef(tf)[1]), tf_se = tf$se, tf_ci_lb = tf$ci.lb, tf_ci_ub = tf$ci.ub))
  out[[cs$name]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
