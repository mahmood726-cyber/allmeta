# Independent reference for the Deeks funnel test with zero cells: meta::metabias(method.bias = "Deeks").
# From the repo root: Rscript hub/shared/tests/r/dta-deeks-meta-reference.R
# Writes hub/shared/tests/fixtures/dta-deeks-meta-reference.json. Synthetic studies, not clinical data.
suppressPackageStartupMessages({library(meta); library(jsonlite)})
rows <- function(s) { m <- matrix(scan(text = s, quiet = TRUE), ncol = 4, byrow = TRUE); colnames(m) <- c("tp","fp","fn","tn"); as.data.frame(m) }
input <- list(
  k20 = rows("13 0 4 22 17 0 3 5 16 6 3 31 17 2 2 13 21 7 0 30 18 5 1 20 10 2 3 10 15 0 2 3 8 2 3 18 4 4 1 20
              8 5 2 31 9 5 1 26 10 2 2 33 8 1 2 5 9 5 7 17 11 3 3 35 12 4 3 17 1 6 2 36 7 4 0 23 10 1 2 18"),
  k5 = rows("6 5 0 9 10 3 1 15 10 8 0 28 8 3 1 6 19 2 3 9"),
  noZero = rows("85 10 15 140 62 12 18 108 110 25 40 200 55 6 8 90 130 40 30 300 92 18 25 185 74 8 12 130"))
out <- lapply(input, function(d) {
  m <- metabin(d$tp, d$tp + d$fn, d$fp, d$fp + d$tn, sm = "OR", method = "Inverse", method.tau = "DL", allstudies = TRUE)
  b <- metabias(m, method.bias = "Deeks", k.min = 3)
  list(rows = d, t = unname(b$statistic), p = unname(b$p.value), df = unname(b$df))
})
writeLines(toJSON(list(R = R.version.string, meta = as.character(packageVersion("meta")), cases = out),
                  auto_unbox = TRUE, digits = NA, pretty = TRUE), "hub/shared/tests/fixtures/dta-deeks-meta-reference.json")
