# Four explicit synthetic correlated-PSA mixing cases; no clinical data or RNG.
# Run from any directory: Rscript --vanilla path/to/hta-correlated-normal-reference.R
stopifnot(requireNamespace("jsonlite", quietly = TRUE))
args <- commandArgs(FALSE)
script <- sub("^--file=", "", args[grepl("^--file=", args)])
stopifnot(length(script) == 1L)
cases <- list(
  list(id = "identity", correlation = diag(2), means = c(2, -1), sds = c(3, 0.5),
       z = rbind(c(-2, 0.5), c(0, 0), c(1.25, -1))),
  list(id = "negative", correlation = matrix(c(1, -0.75, -0.75, 1), 2),
       means = c(10, 2), sds = c(2, 4), z = rbind(c(1, 0), c(-0.5, 2), c(0, -1))),
  list(id = "mixed-three", correlation = matrix(c(1, 0.4, -0.2, 0.4, 1, 0.3, -0.2, 0.3, 1), 3, byrow = TRUE),
       means = c(-2, 5, 10), sds = c(0.25, 2, 3),
       z = rbind(c(1, -1, 0.5), c(-2, 0.25, 1.5), c(0, 0, -1))),
  list(id = "strong-positive", correlation = matrix(c(1, 0.999, 0.999, 1), 2),
       means = c(0, 100), sds = c(1, 10), z = rbind(c(1, -1), c(-1, 1), c(0.5, 2)))
)
results <- lapply(cases, function(x) {
  # chol returns U with t(U) %*% U = correlation; z contains row vectors.
  U <- base::chol(x$correlation, pivot = FALSE)
  values <- base::sweep(base::sweep(x$z %*% U, 2L, x$sds, "*"), 2L, x$means, "+")
  stopifnot(all(is.finite(values)))
  c(x, list(lower = t(U), values = values))
})
reference <- list(
  generator = "hta-correlated-normal-reference.R",
  r_version = R.version.string,
  packages = list(base = as.character(packageVersion("base")),
                  jsonlite = as.character(packageVersion("jsonlite"))),
  call = 'U <- base::chol(correlation, pivot = FALSE); base::sweep(base::sweep(z %*% U, 2L, sds, "*"), 2L, means, "+")',
  tolerance_absolute = 1e-6,
  scope = "Deterministic correlated-normal mixing conditional on explicit z; no RNG, copula marginals, nearestPD or full PSA claim",
  cases = results
)
out <- file.path(dirname(script), "hta-correlated-normal-reference.json")
jsonlite::write_json(reference, out, auto_unbox = TRUE, pretty = TRUE, digits = NA, matrix = "rowmajor")
cat(R.version.string, "| base", reference$packages$base, "| jsonlite", reference$packages$jsonlite,
    "\nWrote", length(results), "synthetic cases to", out, "\n")
