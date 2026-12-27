## pairwiseai-r-validation-rref.R - R reference for the rows of Pairwiseai/METAFOR_COMPARISON.md marked "Match":
##   tau2 estimators DL REML ML PM HS HSk SJ HE EB   metafor::rma(yi, vi, method = ...), test = "z" (pooled estimate)
##   Knapp-Hartung interval                          rma(..., test = "adhoc")  (HKSJ with q truncated at 1, as the page does)
##   effect sizes OR RR RD SMD MD PLO ZCOR           metafor::escalc (add = 1/2, to = "only0", drop00 = FALSE)
##   Mantel-Haenszel OR / RR / RD and Peto OR        metafor::rma.mh(measure =) / rma.peto(), metafor defaults
## Data are generated here with set.seed(20261224) and stored in the JSON so the page test reads the same numbers.
## Base R + metafor only (no jsonlite).   Rscript pairwiseai-r-validation-rref.R > pairwiseai-r-validation-rref.json
suppressPackageStartupMessages(library(metafor))
set.seed(20261224)
g <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g"))
arr <- function(x) paste0("[", paste(g(x), collapse = ","), "]")
js <- function(x) paste0('"', x, '"')
ctl <- list(threshold = 1e-10, maxiter = 1000)
# ---- 1. tau2 estimators and Knapp-Hartung on generated yi/vi
tau_sets <- character(0)
for (s in 1:40) {
  k <- sample(3:20, 1); vi <- round(runif(k, 0.005, 0.3), 4); tau <- if (s %% 8 == 0) 0 else runif(1, 0.02, 0.6)
  yi <- round(rnorm(1, -0.3, 0.4) + rnorm(k, 0, sqrt(vi + tau^2)), 4)
  fits <- character(0)
  for (m in c("DL", "REML", "ML", "PM", "HS", "HSk", "SJ", "HE", "EB")) {
    r <- tryCatch(rma(yi, vi, method = m, control = ctl), error = function(e) NULL)
    if (is.null(r)) { fits <- c(fits, paste0('{"method":', js(m), ',"failed":true}')); next }
    a <- tryCatch(rma(yi, vi, method = m, test = "adhoc", control = ctl), error = function(e) NULL)
    fits <- c(fits, paste0('{"method":', js(m), ',"tau2":', g(r$tau2), ',"mu":', g(as.numeric(r$b)), ',"se":', g(r$se), ',"lo":', g(r$ci.lb), ',"hi":', g(r$ci.ub),
      ',"p":', g(r$pval), ',"hk_se":', g(if (is.null(a)) NA else a$se), ',"hk_lo":', g(if (is.null(a)) NA else a$ci.lb), ',"hk_hi":', g(if (is.null(a)) NA else a$ci.ub),
      ',"hk_p":', g(if (is.null(a)) NA else a$pval), '}'))
  }
  tau_sets <- c(tau_sets, paste0('{"id":"t', s, '","k":', k, ',"yi":', arr(yi), ',"vi":', arr(vi), ',"fits":[', paste(fits, collapse = ","), ']}'))
}
# ---- 2. 2x2 tables: study effects, MH, Peto
bin_sets <- character(0)
for (s in 1:30) {
  k <- sample(3:12, 1); n1 <- sample(20:300, k, TRUE); n0 <- sample(20:300, k, TRUE)
  p0 <- runif(1, 0.02, 0.4); lor <- rnorm(1, -0.3, 0.4)
  pc <- pmin(0.9, pmax(0.004, plogis(qlogis(p0) + rnorm(k, 0, 0.3)))); pt <- plogis(qlogis(pc) + lor + rnorm(k, 0, 0.2))
  a <- rbinom(k, n1, pt); c <- rbinom(k, n0, pc)
  if (s %% 3 == 0) { a[1] <- 0; c[2] <- 0 }
  if (s %% 5 == 0) { a[3] <- n1[3] }
  eff <- character(0)
  for (m in c("OR", "RR", "RD")) {
    e <- escalc(measure = m, ai = a, n1i = n1, ci = c, n2i = n0, add = 1/2, to = "only0", drop00 = FALSE)
    eff <- c(eff, paste0(js(m), ':{"yi":', arr(as.numeric(e$yi)), ',"vi":', arr(as.numeric(e$vi)), '}'))
  }
  mh <- character(0)
  for (m in c("OR", "RR", "RD")) {
    r <- tryCatch(rma.mh(measure = m, ai = a, n1i = n1, ci = c, n2i = n0), error = function(e) NULL)
    mh <- c(mh, if (is.null(r)) paste0(js(m), ':null') else paste0(js(m), ':{"b":', g(as.numeric(r$b)), ',"se":', g(r$se), ',"lo":', g(r$ci.lb), ',"hi":', g(r$ci.ub), ',"p":', g(r$pval), '}'))
  }
  pe <- tryCatch(rma.peto(ai = a, n1i = n1, ci = c, n2i = n0), error = function(e) NULL)
  peto <- if (is.null(pe)) "null" else paste0('{"b":', g(as.numeric(pe$b)), ',"se":', g(pe$se), ',"lo":', g(pe$ci.lb), ',"hi":', g(pe$ci.ub), ',"p":', g(pe$pval), ',"k":', pe$k, '}')
  bin_sets <- c(bin_sets, paste0('{"id":"b', s, '","k":', k, ',"a":', arr(a), ',"n1":', arr(n1), ',"c":', arr(c), ',"n0":', arr(n0), ',"effects":{', paste(eff, collapse = ","), '},"mh":{', paste(mh, collapse = ","), '},"peto":', peto, '}'))
}
# ---- 3. continuous, proportion, correlation study effects
oth <- character(0)
for (s in 1:12) {
  k <- sample(3:10, 1); n1 <- sample(10:150, k, TRUE); n0 <- sample(10:150, k, TRUE); sd1 <- round(runif(k, 1, 8), 2); sd0 <- round(sd1 * runif(k, 0.7, 1.4), 2)
  m0 <- round(rnorm(k, 10, 3), 2); m1 <- round(m0 + rnorm(k, 1, 1), 2)
  smd <- escalc(measure = "SMD", m1i = m1, sd1i = sd1, n1i = n1, m2i = m0, sd2i = sd0, n2i = n0)
  md <- escalc(measure = "MD", m1i = m1, sd1i = sd1, n1i = n1, m2i = m0, sd2i = sd0, n2i = n0)
  x <- rbinom(k, n1, 0.3); if (s %% 3 == 0) { x[1] <- 0; x[2] <- n1[2] }
  plo <- escalc(measure = "PLO", xi = x, ni = n1, add = 1/2, to = "only0")
  r <- round(runif(k, -0.8, 0.8), 3); zc <- escalc(measure = "ZCOR", ri = r, ni = n1)
  oth <- c(oth, paste0('{"id":"o', s, '","k":', k, ',"m1":', arr(m1), ',"sd1":', arr(sd1), ',"n1":', arr(n1), ',"m0":', arr(m0), ',"sd0":', arr(sd0), ',"n0":', arr(n0),
    ',"x":', arr(x), ',"r":', arr(r), ',"smd":{"yi":', arr(as.numeric(smd$yi)), ',"vi":', arr(as.numeric(smd$vi)), '},"md":{"yi":', arr(as.numeric(md$yi)), ',"vi":', arr(as.numeric(md$vi)),
    '},"plo":{"yi":', arr(as.numeric(plo$yi)), ',"vi":', arr(as.numeric(plo$vi)), '},"zcor":{"yi":', arr(as.numeric(zc$yi)), ',"vi":', arr(as.numeric(zc$vi)), '}}'))
}
cat("{\"_reference\":\"", R.version.string, ", metafor ", as.character(packageVersion("metafor")), "\",\n\"tau\":[\n", paste(tau_sets, collapse = ",\n"),
    "\n],\n\"binary\":[\n", paste(bin_sets, collapse = ",\n"), "\n],\n\"other\":[\n", paste(oth, collapse = ",\n"), "\n]}\n", sep = "")
