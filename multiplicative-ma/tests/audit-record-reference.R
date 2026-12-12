# Default fitting objects do not export the original pasted text and refused-line ledger.
# This is a workflow comparison, not a numerical-parity claim or a limitation of R scripting.
suppressPackageStartupMessages(library(metafor))
cat(R.version.string, "\nmetafor", as.character(packageVersion("metafor")), "\n")
yi <- c(.1, .3, .5, .2, .9, .4, 1.1, .05)
sei <- c(.2, .25, .18, .3, .22, .28, .35, .15)
fe <- rma(yi, sei=sei, method="FE")
uw <- lm(yi ~ 1, weights=1/sei^2)
for (fit in list(fe, uw)) {
  stopifnot(!any(c("rawInput", "omittedLines", "rCheck") %in% names(fit)))
}
cat("PASS: default metafor FE and weighted lm objects have no pasted-text/refused-line/check-output audit record.\n")
cat("Custom R code can add these records; no numerical advantage is claimed.\n")
