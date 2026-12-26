## two_stage_random_reference.R - R reference for IPD-Meta-Pro/dev/tests/two_stage_random.test.cjs
##
## End-to-end check of the page's main "Run Analysis" (two-stage) path on random patient-level data:
## stage 1 per study, stage 2 pooled, for the three outcome types and all seven tau2 estimators.
##
## Stage 1 references:
##   continuous  mean difference, variance s1^2/n1 + s0^2/n0: base R, identical to metafor escalc("MD").
##   binary      log odds ratio, 0.5 added to all four cells only when a cell is zero: metafor escalc("OR").
##   survival    Cox log hazard ratio with Efron ties and its SE. survival::coxph is compiled code and is not in the
##               bundled WebR, so this is an INDEPENDENT R implementation: Newton on the exact Efron score and
##               information to |score| < 1e-11, SE = 1/sqrt(information).
## Stage 2 reference: metafor rma(yi, vi, method) for FE, DL, REML, PM, SJ, HE, ML (z test) and DL/REML with
##   test = "adhoc" (the page floors the Hartung-Knapp scale factor at 1); stopping limits are set relative to the data (metafor's absolute defaults are too coarse for
##   small variances). Prediction interval: mu +/- qt(0.975, k-1) * sqrt(tau2 + se^2), as the page documents.
## Run (bundled WebR 4.5.1): node <webR runner> two_stage_random_reference.R > two_stage_random_reference.json
suppressPackageStartupMessages(library(metafor))
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.15g", x))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
cox_efron <- function(time, status, x) {
  et <- sort(unique(time[status == 1]))
  sc <- function(b) { U <- 0; I <- 0
    for (t in et) { r <- time >= t; ev <- time == t & status == 1; d <- sum(ev)
      S0 <- sum(exp(b * x[r])); S1 <- sum(x[r] * exp(b * x[r])); D0 <- sum(exp(b * x[ev])); D1 <- sum(x[ev] * exp(b * x[ev]))
      for (j in 0:(d - 1)) { den <- S0 - j / d * D0; m <- (S1 - j / d * D1) / den; U <- U - m; I <- I + m - m^2 }
      U <- U + sum(x[ev]) }
    c(U, I) }
  b <- 0
  for (it in 1:100) { s <- sc(b); if (!(s[2] > 0)) return(c(NA, NA)); b <- b + s[1] / s[2]; if (!is.finite(b) || abs(b) > 20) return(c(NA, NA))
    s <- sc(b); if (abs(s[1]) < 1e-11) return(c(b, 1 / sqrt(s[2]))) }
  c(NA, NA)
}
set.seed(6001)
out <- character(0)
for (type in c("continuous", "binary", "survival")) for (i in 1:10) {
  k <- sample(3:8, 1); tau <- sample(c(0, 0.2, 0.6), 1); scl <- if (type == "continuous") sample(c(0.01, 1, 250), 1) else 1
  S <- integer(0); TR <- integer(0); Y <- numeric(0); TM <- numeric(0); yi <- vi <- numeric(0)
  for (s in 1:k) {
    n <- sample(c(12, 30, 80, 150), 1); trt <- rbinom(n, 1, 0.5); trt[1:2] <- c(0, 1); trt[3:4] <- c(0, 1); b <- -0.3 + rnorm(1, 0, tau)
    if (type == "continuous") { y <- round((10 + b * trt + rnorm(n, 0, runif(1, .5, 2) * (1 + trt))) * scl, 4); tm <- rep(0, n)
      y1 <- y[trt == 1]; y0 <- y[trt == 0]; e <- mean(y1) - mean(y0); v <- var(y1) / length(y1) + var(y0) / length(y0) }
    if (type == "binary") { p0 <- sample(c(0.02, 0.2, 0.5), 1); y <- rbinom(n, 1, plogis(qlogis(p0) + b * trt)); tm <- rep(0, n)
      es <- escalc("OR", ai = sum(y[trt == 1]), bi = sum(1 - y[trt == 1]), ci = sum(y[trt == 0]), di = sum(1 - y[trt == 0])); e <- as.numeric(es$yi); v <- as.numeric(es$vi) }
    if (type == "survival") { t0 <- rexp(n, 0.1 * exp(b * trt)); cz <- runif(n, 2, 30); tm <- round(pmin(t0, cz), sample(c(0, 1, 3), 1)); tm[tm <= 0] <- 0.5; y <- as.integer(t0 <= cz)
      cx <- cox_efron(tm, y, trt); e <- cx[1]; v <- cx[2]^2 }
    S <- c(S, rep(s, n)); TR <- c(TR, trt); Y <- c(Y, y); TM <- c(TM, tm); yi <- c(yi, e); vi <- c(vi, v)
  }
  ok <- all(is.finite(yi)) && all(is.finite(vi)) && all(vi > 0)
  fits <- character(0)
  if (ok) for (m in c("FE", "DL", "REML", "PM", "SJ", "HE", "ML", "DL+adhoc", "REML+adhoc")) {
    mm <- sub("\\+adhoc", "", m); ctl <- list(threshold = 1e-11 * min(vi), tol = 1e-11 * min(vi), maxiter = 1000)
    f <- tryCatch(suppressWarnings(rma(yi = yi, vi = vi, method = mm, test = if (grepl("adhoc", m)) "adhoc" else "z", control = ctl)), error = function(e) NULL)
    if (is.null(f)) { fits <- c(fits, sprintf("\"%s\":null", m)); next }
    pi <- as.numeric(f$beta) + c(-1, 1) * qt(0.975, k - 1) * sqrt(f$tau2 + f$se^2)
    fits <- c(fits, sprintf("\"%s\":{\"mu\":%s,\"se\":%s,\"lo\":%s,\"hi\":%s,\"tau2\":%s,\"I2\":%s,\"Q\":%s,\"Qp\":%s,\"p\":%s,\"piLo\":%s,\"piHi\":%s}", m,
      num(as.numeric(f$beta)), num(f$se), num(f$ci.lb), num(f$ci.ub), num(f$tau2), num(f$I2), num(f$QE), num(f$QEp), num(f$pval), num(pi[1]), num(pi[2])))
  }
  out <- c(out, sprintf("{\"id\":\"%s_%02d_k%d\",\"type\":\"%s\",\"study\":%s,\"trt\":%s,\"y\":%s,\"time\":%s,\"yi\":%s,\"vi\":%s,\"stage1_ok\":%s,\"fits\":{%s}}",
    type, i, k, type, arr(S), arr(TR), arr(Y), if (type == "survival") arr(TM) else "[]", arr(yi), arr(vi), if (ok) "true" else "false", paste(fits, collapse = ",")))
}
cat(sprintf("{\"meta\":{\"R\":\"%s\",\"metafor\":\"%s\",\"cox\":\"independent R implementation (Efron)\",\"seed\":6001},\"cases\":[\n%s]}\n", R.version.string, packageVersion("metafor"), paste(out, collapse = ",\n")))
