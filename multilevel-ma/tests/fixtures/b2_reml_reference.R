# B2 (A2/B1/C2) R reference: metafor::rma.mv REML for the fixtures used by
# hub/shared/tests/unit/b2-multilevel-ma.test.mjs. Run: Rscript b2_reml_reference.R > b2_reml_reference.json
suppressMessages(library(metafor)); library(jsonlite)
cases <- list(
  default_example = data.frame(
    cluster = c(1,1,1,2,2,3,3,3,4,5,5,6,6),
    yi = c(0.35,0.28,0.40,0.18,0.22,0.50,0.48,0.55,0.10,0.25,0.30,0.42,0.38),
    se = c(0.12,0.11,0.14,0.09,0.10,0.15,0.14,0.17,0.08,0.11,0.13,0.13,0.14)),
  # the same four rows the decimal-comma fixture intends (0,25 -> 0.25 etc.)
  semicolon_decimal_comma = data.frame(
    cluster = c(1,1,2,2,3),
    yi = c(0.25,0.31,0.12,0.18,0.40),
    se = c(0.10,0.12,0.09,0.11,0.15)))
out <- lapply(cases, function(d) {
  f <- rma.mv(d$yi, d$se^2, random = ~ 1 | cluster/id, data = transform(d, id = seq_len(nrow(d))),
              method = "REML", control = list(rel.tol = 1e-10))
  list(mu = as.numeric(coef(f)), se = as.numeric(f$se), ciLo = f$ci.lb, ciHi = f$ci.ub,
       sigma2Between = f$sigma2[1], sigma2Within = f$sigma2[2], logLik = as.numeric(logLik(f)))
})
out$provenance <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
  call = 'rma.mv(yi, vi, random = ~ 1 | cluster/id, method = "REML", control = list(rel.tol = 1e-10))')
cat(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE), "\n", sep = "")
