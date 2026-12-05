# From repo root: Rscript tests/fixtures/b4-poth-decimal-mark-reference.R [OUTPUT]
# [B4] poth/: reference POTH values for the "Decimal mark" control (Auto / Point / Comma).
# A line such as "0,92;Drug A" or "0,92 Drug A" has two readings that the text alone cannot separate:
#   decimal comma: score 0.92, treatment "Drug A"
#   decimal point: score 0, treatment "92;Drug A" (the page splits at the first comma)
# and a line such as "100,5; active" or "1,10 mg aspirin" is valid input under the decimal-point
# reading (score 100 for treatment "5; active"; score 1 for treatment "10 mg aspirin").
# Both readings of every case are computed here so the page can be checked under Point and Comma.
#
# The CRAN package poth is NOT installed here, so POTH is computed in base R by the published closed
# form (Wigle et al., Stat Med 2025;44:e70176), the formula the page states in its footer:
#   POTH = [12(n-1)/(n+1)] * (1/n) * sum((SUCRA_i - 0.5)^2)
# Percent rule (the page's): if any value is marked % or exceeds 1, every value is divided by 100.
# A score above 100 cannot be read (the reading is "refused").
stopifnot(as.character(getRversion()) == "4.6.0")
stopifnot(requireNamespace("jsonlite", quietly = TRUE))
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args) >= 1) args[[1]] else "tests/fixtures/b4-poth-decimal-mark-reference.json"

poth_closed_form <- function(s) {
  n <- length(s)
  stopifnot(n >= 2, all(is.finite(s)), all(s >= 0), all(s <= 1))
  12 * (n - 1) / (n + 1) * (1 / n) * sum((s - 0.5)^2)
}
# raw: the numbers as read (before the percent rule); NULL poth when the reading is out of range.
reading <- function(raw, labels) {
  if (any(raw > 100)) return(list(raw = raw, labels = labels, refused = TRUE))
  s <- if (any(raw > 1)) raw / 100 else raw
  p <- poth_closed_form(s)
  list(raw = raw, labels = labels, refused = FALSE, sucra = s, poth = p,
       display = sprintf("%.3f", min(p, 1)))
}
case <- function(id, text, comma_raw, comma_labels, point_raw, point_labels) {
  list(id = id, text = text, n = length(comma_raw),
       comma = reading(comma_raw, comma_labels), point = reading(point_raw, point_labels))
}
drugs6 <- paste("Drug", LETTERS[1:6])
f6 <- c(0.92, 0.74, 0.55, 0.41, 0.23, 0.15)
cases <- list(
  case("frac6_semicolon", paste0(c("0,92", "0,74", "0,55", "0,41", "0,23", "0,15"), ";", drugs6, collapse = "\n"),
       f6, drugs6, rep(0, 6), paste0(c("92", "74", "55", "41", "23", "15"), ";", drugs6)),
  case("frac6_space", paste0(c("0,92", "0,74", "0,55", "0,41", "0,23", "0,15"), " ", drugs6, collapse = "\n"),
       f6, drugs6, rep(0, 6), paste0(c("92", "74", "55", "41", "23", "15"), " ", drugs6)),
  case("frac6_tab", paste0(c("0,92", "0,74", "0,55", "0,41", "0,23", "0,15"), "\t", drugs6, collapse = "\n"),
       f6, drugs6, rep(0, 6), paste0(c("92", "74", "55", "41", "23", "15"), "\t", drugs6)),
  case("pct4_semicolon", "88,9;Drug A\n61,3;Drug B\n38,7;Drug C\n11,1;Drug D",
       c(88.9, 61.3, 38.7, 11.1), drugs6[1:4], c(88, 61, 38, 11), c("9;Drug A", "3;Drug B", "7;Drug C", "1;Drug D")),
  case("pct3_semicolon", "92,5;A\n50,0;B\n7,5;C",
       c(92.5, 50.0, 7.5), c("A", "B", "C"), c(92, 50, 7), c("5;A", "0;B", "5;C")),
  # valid decimal-point input that #818 refused (review818.md): numbered treatment names after a comma
  case("numbered_semicolon", "100,5; active\n0,10; placebo",
       c(100.5, 0.10), c("active", "placebo"), c(100, 0), c("5; active", "10; placebo")),
  case("dose_space", "1,10 mg aspirin\n0.6, 20 mg aspirin\n0.2, placebo",
       c(1.10, 0.6, 0.2), c("mg aspirin", "20 mg aspirin", "placebo"), c(1, 0.6, 0.2), c("10 mg aspirin", "20 mg aspirin", "placebo"))
)
res <- list(
  source = "base R closed form; poth package not installed",
  r_version = as.character(getRversion()),
  jsonlite_version = as.character(packageVersion("jsonlite")),
  formula = "POTH = [12(n-1)/(n+1)] * (1/n) * sum((SUCRA_i - 0.5)^2)",
  cases = cases
)
writeLines(jsonlite::toJSON(res, auto_unbox = TRUE, digits = NA, pretty = TRUE, null = "null"), out, useBytes = TRUE)
cat("wrote", out, "\n")
for (c in cases) {
  f <- function(r) if (r$refused) "refused (score > 100)" else sprintf("%.17g (%s)", r$poth, r$display)
  cat(sprintf("%-18s n=%d  comma: %s   point: %s\n", c$id, c$n, f(c$comma), f(c$point)))
}
