# wildmeta on five m = 10 data sets, four seeds each. Usage: Rscript wildmeta.R data.csv out.csv [library]
a <- commandArgs(TRUE); if (length(a) > 2) .libPaths(c(a[3], .libPaths()))
suppressPackageStartupMessages({library(robumeta); library(clubSandwich); library(wildmeta)})
d <- subset(read.csv(a[1]), cell == 4 & rep <= 5)
con <- file(a[2], "w"); writeLines("rep,seed,F,p,boot", con)
for (r in 1:5) for (s in 1:4) {
  f <- robu(y ~ x1 + x2 + x3, data = d[d$rep == r, ], studynum = study, var.eff.size = v, small = TRUE)
  w <- Wald_test_cwb(f, constrain_zero(2:4), R = 999, seed = s)
  writeLines(paste(r, s, sprintf("%.12g", attr(w, "original")), w$p_val, paste(sprintf("%.12g", attr(w, "bootstraps")), collapse = " "), sep = ","), con); flush(con)
}
close(con); cat("wildmeta", as.character(packageVersion("wildmeta")), "\n")
