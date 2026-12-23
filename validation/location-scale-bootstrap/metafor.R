# metafor's tests of the scale coefficient. Rscript metafor.R data.csv out.csv
suppressPackageStartupMessages(library(metafor)); a <- commandArgs(TRUE); d <- read.csv(a[1]); key <- paste(d$cell, d$rep)
S <- split(d, factor(key, unique(key))); con <- file(a[2], "w"); writeLines("cell,rep,z,t,lrt,lo,hi", con); n <- 0
for (g in S) {
  two <- g$cell[1] %in% 4:6; sc <- if (two) ~ x + w else ~ x
  r <- suppressWarnings(tryCatch({ f <- rma(y, v, scale = sc, data = g); z <- f$zval.alpha[2]
    c(f$pval.alpha[2], 2 * pt(-abs(z), nrow(g) - f$q), NA, f$ci.lb.alpha[2], f$ci.ub.alpha[2]) }, error = function(e) rep(NA, 5)))
  r[3] <- suppressWarnings(tryCatch({ f1 <- rma(y, v, scale = sc, data = g, method = "ML")
    f0 <- if (two) rma(y, v, scale = ~ w, data = g, method = "ML") else rma(y, v, data = g, method = "ML")
    pchisq(max(0, 2 * (as.numeric(logLik(f1)) - as.numeric(logLik(f0)))), 1, lower.tail = FALSE) }, error = function(e) NA))
  writeLines(paste(c(g$cell[1], g$rep[1], sprintf("%.8g", r)), collapse = ","), con); n <- n + 1; if (n %% 100 == 0) flush(con)
}
close(con)
cat(R.version.string, "metafor", as.character(packageVersion("metafor")), "\n")
