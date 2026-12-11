# [B3/C1] R reference for the small-sample caution fix on pubbias-tests/index.html.
# The fix changes verdict labels only; this pins the statistics the page must still show.
# Egger: regtest(rma(yi, vi, method="REML"), model="lm", predictor="sei") -- the same call as
#   validate/generate-plus.R and validate/adapter.js (model="lm" is the classical Egger test,
#   multiplicative dispersion, t with k-2 df; the parent rma fit does not enter it).
# Begg: ranktest(yi, vi=vi) -- same call as generate-plus.R.
# Run from the repo root:  Rscript pubbias-tests/validate/b3-small-k.R
# Output: pubbias-tests/validate/b3-small-k.json (read by hub/shared/tests/pubbias-small-k-caution.spec.mjs).
suppressMessages({ library(metafor); library(jsonlite) })

datasets <- list(
  # k = 7, Egger p < 0.05, Begg p > 0.05: both verdict branches below k = 10.
  k7_asymmetric = list(
    yi  = c(0.05, 0.30, 0.21, 0.52, 0.45, 0.83, 0.70),
    sei = c(0.06, 0.09, 0.12, 0.15, 0.19, 0.24, 0.30)),
  # k = 10 control, Egger and Begg p < 0.05: label must stay "evidence of bias".
  k10_asymmetric = list(
    yi  = c(0.04, 0.20, 0.11, 0.38, 0.27, 0.61, 0.46, 0.85, 0.66, 1.05),
    sei = c(0.05, 0.07, 0.09, 0.11, 0.14, 0.17, 0.20, 0.24, 0.28, 0.33)))

out <- lapply(datasets, function(d) {
  vi <- d$sei^2
  e <- regtest(rma(d$yi, vi, method = "REML"), model = "lm", predictor = "sei")
  b <- ranktest(d$yi, vi = vi)
  list(k = length(d$yi), yi = d$yi, sei = d$sei,
       egger = list(t = unname(e$zval), p = unname(e$pval), df = unname(e$dfs)),
       begg = list(tau = unname(b$tau), p = unname(b$pval)))
})

script_dir <- tryCatch(dirname(normalizePath(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)))),
                       error = function(e) "pubbias-tests/validate")
res <- list(
  generated_by = "pubbias-tests/validate/b3-small-k.R",
  r_version = paste(R.version$major, R.version$minor, sep = "."),
  metafor_version = as.character(packageVersion("metafor")),
  calls = list(egger = "regtest(rma(yi, vi, method='REML'), model='lm', predictor='sei')",
               begg = "ranktest(yi, vi=vi)"),
  datasets = out)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, pretty = TRUE), file.path(script_dir, "b3-small-k.json"))
for (n in names(out)) cat(sprintf("%-15s k=%2d  Egger t=%.6f p=%.6g  Begg tau=%.6f p=%.6g\n", n, out[[n]]$k,
  out[[n]]$egger$t, out[[n]]$egger$p, out[[n]]$begg$tau, out[[n]]$begg$p))
