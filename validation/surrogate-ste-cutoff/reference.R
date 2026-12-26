# Rscript reference.R <folder>  : pROC and metafor on datasets.json -> reference.json
suppressPackageStartupMessages({ library(jsonlite); library(metafor); library(pROC) })
dir <- commandArgs(TRUE)[1]; ds <- fromJSON(file.path(dir, "datasets.json"), simplifyDataFrame = FALSE)
res <- lapply(ds, function(d) {
  y <- d$sS * d$s; f <- d$sF * d$f; D <- as.integer(f / d$se > qnorm(.975)); k <- length(y)
  r <- roc(D, y, direction = "<", levels = c(0, 1), quiet = TRUE); ci <- as.numeric(suppressWarnings(ci.auc(r)))
  b <- coords(r, "best", best.method = "youden", ret = c("threshold", "sensitivity", "specificity"), transpose = FALSE)
  m <- rma(f, sei = d$se, mods = ~ y, method = "REML", control = list(threshold = 1e-13, maxiter = 5000, stepadj = .5))
  a <- m$beta[1]; s <- m$beta[2]; p <- function(x) sapply(x, function(x) mean(pnorm((a + s * x - qnorm(.975) * d$se) / sqrt(m$tau2 + d$se^2))))
  cut <- if (s > 0) uniroot(function(x) p(x) - mean(p(y)), range(y), tol = 1e-14)$root else NA
  V <- vcov(m); low <- function(x) a + s * x - qt(.975, k - 2) * sqrt(m$tau2 + V[1, 1] + 2 * x * V[1, 2] + x^2 * V[2, 2]); lim <- NA
  if (s > 0 && s^2 > qt(.975, k - 2)^2 * V[2, 2]) {
    x0 <- weighted.mean(y, 1 / (m$tau2 + d$se^2)); lo <- x0; while (low(lo) > 0) lo <- lo - 1
    hi <- x0; while (low(hi) < 0) hi <- hi + 10 * (1 + abs(hi)); lim <- uniroot(low, c(lo, hi), tol = 1e-14)$root
  }
  list(auc = as.numeric(r$auc), ci = ci[c(1, 3)], cuts = I(sort(b$threshold)), tau2 = m$tau2, b = s, cut = cut, lim = lim)
})
v <- list(R = as.character(getRversion()), pROC = as.character(packageVersion("pROC")), metafor = as.character(packageVersion("metafor")))
write(toJSON(list(versions = v, res = res), digits = NA, auto_unbox = TRUE, na = "null"), file.path(dir, "reference.json"))
