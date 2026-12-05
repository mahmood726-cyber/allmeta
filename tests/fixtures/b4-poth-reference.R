# From repo root: Rscript tests/fixtures/b4-poth-reference.R [OUTPUT]
# [B4] KNOWN_BUGS B14: reference POTH values for the poth/ decimal-comma tests.
#
# The CRAN package poth is NOT installed on the machine that produced this file
# (requireNamespace("poth") is FALSE), so this script does not call it. It computes POTH in
# base R by the published closed form (Wigle et al., Stat Med 2025;44:e70176):
#   POTH = [12(n-1)/(n+1)] * (1/n) * sum((SUCRA_i - 0.5)^2)
# which is the formula the page states in its footer. No cap is applied here; the page caps the
# displayed value at 1 and says so, and the "misread_as_zeros" case records the uncapped value
# the bug produced (three zeros -> 1.5, displayed as 1.000).
stopifnot(as.character(getRversion()) == "4.6.0")
stopifnot(requireNamespace("jsonlite", quietly = TRUE))
stopifnot(as.character(packageVersion("jsonlite")) == "2.0.0")
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args) >= 1) args[[1]] else "tests/fixtures/b4-poth-reference.json"

poth_closed_form <- function(s) {
  n <- length(s)
  stopifnot(n >= 2, all(is.finite(s)), all(s >= 0), all(s <= 1))
  12 * (n - 1) / (n + 1) * (1 / n) * sum((s - 0.5)^2)
}
case <- function(id, sucra, labels) {
  list(id = id, sucra = sucra, labels = labels, n = length(sucra),
       poth = poth_closed_form(sucra), display = sprintf("%.3f", poth_closed_form(sucra)))
}
cases <- list(
  case("three", c(0.92, 0.74, 0.55), c("A", "B", "C")),
  case("five", c(0.92, 0.74, 0.55, 0.41, 0.23), c("A", "B", "C", "D", "E")),
  case("misread_as_zeros", c(0, 0, 0), c("A", "B", "C"))
)
res <- list(
  source = "base R closed form; poth package not installed",
  r_version = as.character(getRversion()),
  jsonlite_version = as.character(packageVersion("jsonlite")),
  formula = "POTH = [12(n-1)/(n+1)] * (1/n) * sum((SUCRA_i - 0.5)^2)",
  cases = cases
)
writeLines(jsonlite::toJSON(res, auto_unbox = TRUE, digits = NA, pretty = TRUE), out, useBytes = TRUE)
cat("wrote", out, "\n")
for (c in cases) cat(sprintf("%-18s n=%d poth=%.17g display=%s\n", c$id, c$n, c$poth, c$display))
