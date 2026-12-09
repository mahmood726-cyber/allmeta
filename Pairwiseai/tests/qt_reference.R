# Reference values for tests/test_qt_builds.py (QT_FIX_PROTOCOL.md): R qt / pt on the pre-registered grid.
# Run from Pairwiseai/tests:  Rscript --vanilla qt_reference.R
# Writes qt_r460.json with the R version recorded. Base R only (jsonlite for the JSON writer).
library(jsonlite)
df <- c(1:30, 50, 100)
p <- c(0.9, 0.95, 0.975, 0.995)
x <- c(-4, -2, -1, -0.5, 0.5, 1, 1.5, 2, 2.5, 3, 4, 10)
out <- list(
  R = R.version.string,
  jsonlite = as.character(packageVersion("jsonlite")),
  df = df, p = p, x = x,
  qt = lapply(df, function(d) qt(p, d)),   # qt[[i]][j] = qt(p[j], df[i])
  pt = lapply(df, function(d) pt(x, d))    # pt[[i]][j] = pt(x[j], df[i])
)
writeLines(toJSON(out, digits = I(17), auto_unbox = TRUE, pretty = TRUE), "qt_r460.json")
