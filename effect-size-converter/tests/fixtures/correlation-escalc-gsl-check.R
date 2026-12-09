## pc2 check for correlation-escalc.js (B8): run on a machine where packages gsl and jsonlite are installed.
##   cd effect-size-converter/tests/fixtures && Rscript correlation-escalc-gsl-check.R
## The cloud fixtures (correlation-escalc-oracle.R, webR without gsl) replace metafor's internal .Fcalc, which calls
## gsl::hyperg_2F1, by a base-R integral. This script re-runs every UCOR fixture row with the real escalc (real gsl)
## and reports the largest difference; PASS needs |diff| <= 1e-10 * max(1, |value|) on yi and vi.
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
stopifnot(requireNamespace("gsl", quietly = TRUE))
cases <- fromJSON("correlation-escalc-oracle.json", simplifyVector = FALSE)
worst <- 0; n <- 0
for (c in cases) {
  if (c$measure != "UCOR" || isTRUE(c$error) || is.null(c$yi) || is.null(c$vi)) next
  inp <- c$inputs
  if (!is.null(inp$ri) && abs(inp$ri) == 1) next   # exact vi = 0 there; the fixture holds rounding noise and the app refuses
  e <- suppressWarnings(do.call(escalc, c(list(measure = "UCOR", vtype = c$vtype), inp)))
  for (k in c("yi", "vi")) {
    d <- abs(as.numeric(e[[k]]) - c[[k]]) / max(1, abs(c[[k]]))
    worst <- max(worst, d)
    if (d > 1e-10) cat("DIFF", k, deparse(inp), as.numeric(e[[k]]), c[[k]], "\n")
  }
  n <- n + 1
}
cat("UCOR rows:", n, " max scaled |gsl escalc - fixture|:", worst, if (worst <= 1e-10) "PASS" else "FAIL", "\n")
if (n == 0) { cat("FAIL: no UCOR rows were checked\n"); quit(status = 1) }
if (!(worst <= 1e-10)) quit(status = 1)   # a FAIL must fail the run (Codex re-review of de5d5539)
