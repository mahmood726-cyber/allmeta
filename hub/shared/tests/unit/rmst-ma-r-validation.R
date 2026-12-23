## rmst-ma-r-validation.R - R reference for hub/shared/tests/unit/rmst-ma-r-validation.test.mjs
##
## The rmst-ma page pools trial-level RMST differences (label, difference, SE) with a fixed-effect or a
## random-effects model (REML, Paule-Mandel, DerSimonian-Laird). Reference: metafor rma(yi, sei = , method = ),
## z test, for the estimate, SE, 95% CI, tau2, I2 and the study weights; the 95% prediction interval is the
## page's documented t(k-1) interval (Cochrane Handbook v6.5), mu +/- qt(0.975, k-1) * sqrt(tau2 + se^2),
## computed here from the metafor fit.
##
## For REML the tau2 that metafor reports is also checked against the exact REML score equation (its
## derivative written out below): `score` is the score at metafor's tau2 divided by its scale. The test uses it
## to decide who is right if the page and metafor differ.
##
## 60 data sets: k = 2..40, units from 1e-3 to 1e4, homogeneous sets (tau2 = 0), equal SEs, one dominant study.
## metafor's default stopping rule for REML and PM is an absolute change in tau2 (threshold 1e-5, tol 1e-7), which
## is too coarse for data in small units, so every fit here sets both to 1e-11 * min(se)^2. `small_units` at the end
## records one data set where the default control gives a different answer on the raw scale than after multiplying
## the data by 1000 (the estimate must not depend on the unit): the page's own R check sets scaled limits for that reason.
## Run (bundled WebR 4.5.1): node <webR runner> rmst-ma-r-validation.R > rmst-ma-r-validation.json
suppressPackageStartupMessages(library(metafor))
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.16g", x))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
reml_score <- function(t2, y, v) { w <- 1 / (v + t2); mu <- sum(w * y) / sum(w)
  s <- -0.5 * sum(w) + 0.5 * sum(w^2) / sum(w) + 0.5 * sum(w^2 * (y - mu)^2); s / (0.5 * sum(w^2 * (y - mu)^2) + 0.5 * sum(w)) }
set.seed(3701)
out <- character(0)
for (i in 1:60) {
  k <- sample(c(2, 2, 3, 3, 4, 5, 6, 8, 10, 15, 25, 40), 1); unit <- sample(c(1e-3, 0.1, 1, 12, 365, 1e4), 1)
  kind <- sample(c("het", "het", "hom", "equalse", "dominant", "bighet"), 1)
  se <- runif(k, 0.2, 1.5); if (kind == "equalse") se[] <- 0.7; if (kind == "dominant") se[1] <- 0.01
  tau <- switch(kind, het = runif(1, 0, 1), hom = 0, equalse = runif(1, 0, 1), dominant = runif(1, 0, 1), bighet = runif(1, 2, 6))
  y <- rnorm(k, runif(1, -2, 3), sqrt(tau^2 + se^2)); if (kind == "hom") y <- runif(1, -2, 3) + se * rnorm(k) * 0.3
  y <- signif(y * unit, 6); se <- signif(se * unit, 6)
  fits <- character(0)
  for (m in c("REML", "PM", "DL", "FE")) {
    f <- tryCatch(suppressWarnings(rma(yi = y, sei = se, method = m, control = list(maxiter = 1000, threshold = 1e-11 * min(se)^2, tol = 1e-11 * min(se)^2))), error = function(e) NULL)
    if (is.null(f)) { fits <- c(fits, sprintf("\"%s\":null", m)); next }
    pi <- as.numeric(f$beta) + c(-1, 1) * qt(0.975, k - 1) * sqrt(f$tau2 + f$se^2)
    w <- weights(f)
    fits <- c(fits, sprintf("\"%s\":{\"mu\":%s,\"se\":%s,\"ciLo\":%s,\"ciHi\":%s,\"tau2\":%s,\"I2\":%s,\"piLo\":%s,\"piHi\":%s,\"weights\":%s,\"score\":%s}", m,
      num(as.numeric(f$beta)), num(f$se), num(f$ci.lb), num(f$ci.ub), num(f$tau2), num(f$I2), num(pi[1]), num(pi[2]), arr(as.numeric(w)),
      if (m == "REML") num(reml_score(f$tau2, y, se^2)) else "null"))
  }
  out <- c(out, sprintf("{\"id\":\"d%03d_%s_k%d_u%g\",\"y\":%s,\"se\":%s,\"fits\":{%s}}", i, kind, k, unit, arr(y), arr(se), paste(fits, collapse = ",")))
}
sy <- c(0.00212, -0.0061); sse <- c(0.0004, 0.0011)
d1 <- rma(yi = sy, sei = sse, method = "PM"); d2 <- rma(yi = sy * 1000, sei = sse * 1000, method = "PM")
d3 <- rma(yi = sy, sei = sse, method = "PM", control = list(threshold = 1e-11 * min(sse)^2, tol = 1e-11 * min(sse)^2, maxiter = 1000))
small <- sprintf("{\"y\":%s,\"se\":%s,\"pm_tau2_default_control\":%s,\"pm_tau2_data_x1000_rescaled\":%s,\"pm_tau2_scaled_control\":%s,\"mu_scaled_control\":%s}",
  arr(sy), arr(sse), num(d1$tau2), num(d2$tau2 / 1e6), num(d3$tau2), num(as.numeric(d3$beta)))
cat(sprintf("{\"meta\":{\"R\":\"%s\",\"metafor\":\"%s\",\"seed\":3701},\"small_units\":%s,\"cases\":[%s]}\n", R.version.string, as.character(packageVersion("metafor")), small, paste(out, collapse = ",\n")))
