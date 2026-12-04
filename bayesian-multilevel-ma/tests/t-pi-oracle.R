# Supplementary (Amendment A2): metafor's t-based intervals for rma.mv, as the reference for the app's t(k-1) PI.
# Usage: Rscript --vanilla t-pi-oracle.R corpus.json t-pi-oracle.json   (small; runs in seconds)
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2)
suppressPackageStartupMessages(library(metafor))
corpus <- jsonlite::fromJSON(args[1], simplifyVector = TRUE)$corpus
out <- list()
for (ds in c("K", "A", "B", "C", "S1", "S2")) {
  d <- as.data.frame(corpus[[ds]]); d$es <- ave(seq_along(d$y), d$cluster, FUN = seq_along)
  r <- rma.mv(y, v, random = ~ 1 | cluster/es, data = d, method = "REML", test = "t")
  p <- predict(r)
  out[[ds]] <- list(k = r$k, df = r$ddf[[1]], mu = as.numeric(coef(r)), ci = c(p$ci.lb, p$ci.ub), pi = c(p$pi.lb, p$pi.ub), qt975 = qt(0.975, r$k - 1))
}
jsonlite::write_json(list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor"))), fits = out),
  args[2], digits = NA, auto_unbox = TRUE, pretty = TRUE)
