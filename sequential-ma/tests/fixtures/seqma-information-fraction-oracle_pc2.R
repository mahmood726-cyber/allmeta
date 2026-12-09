## seqma-information-fraction-oracle_pc2.R -- cross-check of seqma-information-fraction-oracle.json against the
## group-sequential packages (run on a machine that has them, e.g. pc2). Run from the repository root:
##   Rscript sequential-ma/tests/fixtures/seqma-information-fraction-oracle_pc2.R
## Needs jsonlite, gsDesign and ldbounds. Prints one line per comparison and ends with PC2 OK or PC2 FAIL.
##
## The oracle's boundaries use TOTAL two-sided Lan-DeMets spending a(t) (half per side), alpha spent on min(t, 1)
## and correlation from the actual information t = N / RIS (last look t = 1.0825).
##  * gsDesign::gsBound(I, falsepos) takes the information and the per-side alpha increments directly, so it
##    checks the oracle's recursive integration for exactly these looks (both families) -- the decisive check.
##  * ldbounds::ldBounds(t = spending time, t2 = information time) recomputes the spending and the boundaries.
##    ldbounds spends per side; its iuse = 1 / 2 functions for alpha = 0.05 two-sided are the "per-side" convention,
##    so the TOTAL-convention oracle is compared through a user asf = (total spending) / 2 (iuse = 5),
##    and the per-side convention is printed for information only.
suppressPackageStartupMessages({ library(jsonlite); library(gsDesign); library(ldbounds) })
O <- fromJSON("sequential-ma/tests/fixtures/seqma-information-fraction-oracle.json")
tol <- 1e-5; ok <- TRUE
report <- function(what, got, want) {
  d <- max(abs(got - want)); pass <- is.finite(d) && d < tol; ok <<- ok && pass
  cat(sprintf("%-55s max|diff| = %.2e  %s\n", what, d, if (pass) "ok" else "FAIL"))
}
t <- O$t_ris; ts <- pmin(t, 1)

for (fam in c("obf", "pocock")) {
  per_side <- O[[fam]]$spent / 2
  g <- gsBound(I = t, trueneg = per_side, falsepos = per_side, tol = 1e-10, r = 80)
  report(sprintf("gsDesign::gsBound %s (information t = N/RIS)", fam), c(g$b, -g$a), rep(O[[fam]]$bound, 2))
  asf <- if (fam == "obf") function(x, ...) (2 - 2 * pnorm(qnorm(1 - 0.05 / 2) / sqrt(x))) / 2
         else function(x, ...) 0.05 * log(1 + (exp(1) - 1) * x) / 2
  # symmetric two-sided bounds with the per-side spending asf (asf(1) = 0.025); how ldBounds splits alpha with a
  # user asf is version-dependent, so both alpha arguments are tried and the closer one is reported
  best <- NULL
  for (a in c(0.05, 0.025)) {
    lb <- tryCatch(ldBounds(t = ts, t2 = t, iuse = 5, asf = asf, alpha = a, sides = 2),
                   error = function(e) { cat("ldBounds error (alpha =", a, "):", conditionMessage(e), "\n"); NULL })
    if (!is.null(lb) && (is.null(best) || max(abs(lb$upper.bounds - O[[fam]]$bound)) < max(abs(best - O[[fam]]$bound))))
      best <- lb$upper.bounds
  }
  if (!is.null(best)) report(sprintf("ldbounds::ldBounds %s, total spending, two-sided", fam), best, O[[fam]]$bound)
  else { ok <- FALSE; cat("ldbounds: no result\n") }
}
# first two looks alone (before the later trials): same boundaries as in the 4-look analysis
g2 <- gsBound(I = t[1:2], trueneg = O$obf_first2$spent / 2, falsepos = O$obf_first2$spent / 2, tol = 1e-10, r = 80)
report("gsDesign::gsBound obf, first two looks only", g2$b, O$obf_first2$bound)
# information only: ldbounds' own two-sided O'Brien-Fleming (per-side convention)
lbp <- tryCatch(ldBounds(t = ts, t2 = t, iuse = 1, alpha = 0.05, sides = 2), error = function(e) NULL)
if (!is.null(lbp)) cat("ldbounds iuse = 1, alpha = 0.05, sides = 2 (per-side convention, not compared):",
                       format(round(lbp$upper.bounds, 6)), "\n")
cat(if (ok) "PC2 OK\n" else "PC2 FAIL\n")
