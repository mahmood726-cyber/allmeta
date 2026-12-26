## pc2 check (needs metafor, gsl, jsonlite; none of gsl/jsonlite is in cloud webR): re-runs real metafor::escalc, with
## gsl::hyperg_2F1, for every row of prepost-escalc-oracle.json and compares with the stored fixture, which the cloud
## produced with a base-R 2F1 in place of gsl for SMCR vtype UB/H0 (all other rows are escalc verbatim).
## Run from this folder: Rscript prepost-escalc-gsl-check.R   -> prints PASS/FAIL and the largest scaled difference.
## ROMC/CVRC: the fixture was made with metafor 4.8, where correct= had no effect on them; metafor >= 5.0 bias-corrects
## them under correct = TRUE (its default). The page follows 4.8, so they are re-run here with correct = FALSE.
## Exits with status 1 when any row FAILs.
local({ f <- sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1])
  if (!is.na(f) && nzchar(f)) setwd(dirname(normalizePath(f))) })   # works from any working directory
suppressMessages({ library(metafor); library(jsonlite) })
stopifnot(requireNamespace("gsl", quietly = TRUE))
fx <- fromJSON("prepost-escalc-oracle.json", simplifyVector = FALSE)
hascorr <- c("SMCC", "SMCR", "SMCRH", "SMCRP", "SMCRPH")
worst <- 0; worst_gsl <- 0; bad <- 0
for (cs in fx$cases) {
  args <- c(list(measure = cs$measure), lapply(cs$inputs, as.numeric), list(vtype = cs$vtype))
  if (cs$measure %in% hascorr) args$correct <- cs$correct
  if (cs$measure %in% c("ROMC", "CVRC")) args$correct <- FALSE
  r <- tryCatch(suppressWarnings(do.call(escalc, args)), error = function(e) e)
  stored_ok <- is.null(cs$error) && !is.null(cs$yi) && !is.null(cs$vi)
  now_ok <- !inherits(r, "error") && is.finite(r$yi) && is.finite(r$vi)
  if (stored_ok != now_ok) { bad <- bad + 1; cat("status differs:", cs$measure, cs$vtype, toJSON(cs$inputs, auto_unbox = TRUE), "\n"); next }
  if (!now_ok) next
  s <- summary(r)
  d <- max(abs(c(r$yi, r$vi, s$sei, s$ci.lb, s$ci.ub) - c(cs$yi, cs$vi, cs$sei, cs$ci_lb, cs$ci_ub)) /
           pmax(1, abs(c(cs$yi, cs$vi, cs$sei, cs$ci_lb, cs$ci_ub))))
  worst <- max(worst, d)
  if (cs$measure == "SMCR" && cs$vtype %in% c("UB", "H0")) worst_gsl <- max(worst_gsl, d)
  if (d > 1e-10) { bad <- bad + 1; cat(sprintf("differs %.3g: %s %s %s\n", d, cs$measure, cs$vtype, toJSON(cs$inputs, auto_unbox = TRUE))) }
}
cat(sprintf("fixture: %s; fcalc: %s\nmetafor %s, gsl %s: max scaled diff %.3g (SMCR UB/H0 rows: %.3g); %s\n",
  fx$source, fx$fcalc, packageVersion("metafor"), packageVersion("gsl"), worst, worst_gsl, if (bad == 0) "PASS (1e-10)" else paste(bad, "rows FAIL")))
if (bad > 0) quit(status = 1)   # a FAIL must fail the run
