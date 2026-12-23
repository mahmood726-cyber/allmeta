# metafor::permutest() for the scale slope, 199 permutations, first 100 data sets of cells 2 and 5. Slow: about a minute per data set.
# Resumable: data sets already in out.csv are skipped, and each has its own seed. Rscript permutest.R data.csv out.csv
suppressPackageStartupMessages(library(metafor)); a <- commandArgs(TRUE); d <- subset(read.csv(a[1]), cell %in% c(2, 5) & rep <= 100)
if (!file.exists(a[2])) writeLines("cell,rep,perm", a[2])
done <- read.csv(a[2]); done <- paste(done$cell, done$rep)
for (r in 1:100) for (cl in c(5, 2)) if (!(paste(cl, r) %in% done)) {
  g <- subset(d, cell == cl & rep == r)
  p <- suppressWarnings(tryCatch(permutest(rma(y, v, scale = if (cl == 5) ~ x + w else ~ x, data = g), iter = 199, seed = r, progbar = FALSE)$pval.alpha[2], error = function(e) NA))
  cat(cl, ",", r, ",", p, "\n", sep = "", file = a[2], append = TRUE)
}
cat(R.version.string, "metafor", as.character(packageVersion("metafor")), "\n")
