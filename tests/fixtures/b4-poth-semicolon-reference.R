# From repo root: Rscript tests/fixtures/b4-poth-semicolon-reference.R [OUTPUT]
# [B4] poth/: reference POTH values for a decimal-comma list separated by SEMICOLONS (the field
# separator a decimal-comma locale's spreadsheet writes), e.g. "92,5;A". The page split each line at
# the first comma, so "92,5;A" was read as the value 92 (then 92 %) and the treatment "5;A".
#
# The CRAN package poth is NOT installed here, so POTH is computed in base R by the published closed
# form (Wigle et al., Stat Med 2025;44:e70176), the formula the page states in its footer:
#   POTH = [12(n-1)/(n+1)] * (1/n) * sum((SUCRA_i - 0.5)^2)
# "intended" = the values as written (decimal comma read as a decimal point); "misread" = what the
# page computed before the fix (first comma taken as the separator).
stopifnot(as.character(getRversion()) == "4.6.0")
stopifnot(requireNamespace("jsonlite", quietly = TRUE))
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args) >= 1) args[[1]] else "tests/fixtures/b4-poth-semicolon-reference.json"

poth_closed_form <- function(s) {
  n <- length(s)
  stopifnot(n >= 2, all(is.finite(s)), all(s >= 0), all(s <= 1))
  12 * (n - 1) / (n + 1) * (1 / n) * sum((s - 0.5)^2)
}
case <- function(id, text, intended, misread, labels) {
  list(id = id, text = text, labels = labels, n = length(intended),
       intended = intended, poth = poth_closed_form(intended), display = sprintf("%.3f", poth_closed_form(intended)),
       misread = misread, poth_misread = 12 * (length(misread) - 1) / (length(misread) + 1) * mean((misread - 0.5)^2))
}
cases <- list(
  case("pct3", "92,5;A\n50,0;B\n7,5;C", c(0.925, 0.5, 0.075), c(0.92, 0.5, 0.07), c("A", "B", "C")),
  case("pct4", "88,9;Drug A\n61,3;Drug B\n38,7;Drug C\n11,1;Drug D", c(0.889, 0.613, 0.387, 0.111), c(0.88, 0.61, 0.38, 0.11),
       c("Drug A", "Drug B", "Drug C", "Drug D")),
  case("frac6", "0,92;Drug A\n0,74;Drug B\n0,55;Drug C\n0,41;Drug D\n0,23;Drug E\n0,15;Drug F",
       c(0.92, 0.74, 0.55, 0.41, 0.23, 0.15), c(0, 0, 0, 0, 0, 0), paste("Drug", LETTERS[1:6]))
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
for (c in cases) cat(sprintf("%-6s n=%d intended poth=%.17g (%s)  misread poth=%.17g\n", c$id, c$n, c$poth, c$display, c$poth_misread))
