# metafor, weightr and metaselection on the same data. Usage: Rscript packages.R data.csv out.csv [library]
a <- commandArgs(TRUE); if (length(a) > 2) .libPaths(c(a[3], .libPaths()))
suppressPackageStartupMessages({library(metafor); library(weightr); library(metaselection)})
d <- read.csv(a[1]); key <- paste(d$cell, d$rep); q <- function(e, n) suppressWarnings(tryCatch(e, error = function(x) rep(NA, n)))
con <- file(a[2], "w"); writeLines("cell,rep,mfl,mfu,wtl,wtu,ms,msse,msl,msu,msbl,msbu", con); n <- 0
for (g in split(d, factor(key, unique(key)))) {
  mf <- q({ f <- selmodel(rma(y, v, data = g, method = "ML"), type = "stepfun", steps = 0.025); c(f$ci.lb, f$ci.ub) }, 2)
  wt <- q({ f <- weightfunct(g$y, g$v, steps = c(0.025, 1)); s <- sqrt(diag(solve(f[[2]]$hessian)))[2]; f[[2]]$par[2] + c(-1, 1) * qnorm(.975) * s }, 2)
  ms <- q({ f <- selection_model(data = g, yi = y, vi = v, cluster = study, steps = 0.025)$est; f <- f[f$param == "beta", ]; c(f$Est, f$SE, f$CI_lo, f$CI_hi) }, 4)
  mb <- c(NA, NA)
  if (g$rep[1] <= 2) mb <- q({ set.seed(1); f <- selection_model(data = g, yi = y, vi = v, cluster = study, steps = 0.025, bootstrap = "two-stage", CI_type = "percentile", R = 399)$est
    f <- f[f$param == "beta", ]; c(f$percentile_lower, f$percentile_upper) }, 2)
  writeLines(paste(c(g$cell[1], g$rep[1], sprintf("%.10g", as.numeric(c(mf, wt, ms, mb)))), collapse = ","), con); n <- n + 1; if (n %% 20 == 0) flush(con)
}
close(con)
for (p in c("metafor", "weightr", "metaselection")) cat(p, as.character(packageVersion(p)), "\n")
