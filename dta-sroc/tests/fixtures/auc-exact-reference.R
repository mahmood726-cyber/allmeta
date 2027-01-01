# Check the JS-fitted SROC line with independent R adaptive quadrature.
# Input CSV columns: case, a, b, lo, hi, auc, pauc, exact, partialExact.
# node dta-sroc/tests/auc-exact-reference.cjs output.csv
# Rscript dta-sroc/tests/fixtures/auc-exact-reference.R output.csv
args <- commandArgs(trailingOnly = TRUE)
x <- read.csv(args[[1]])
worst <- 0
for (i in seq_len(nrow(x))) {
  z <- x[i, ]
  se <- function(p) plogis(z$a + z$b * qlogis(p))
  full <- integrate(se, 0, 1, rel.tol = 1e-11, subdivisions = 2000)$value
  part <- if (z$hi > z$lo) {
    integrate(se, z$lo, z$hi, rel.tol = 1e-11, subdivisions = 2000)$value / (z$hi - z$lo)
  } else if (z$hi == z$lo) se(z$lo) else NA_real_
  mada_rule <- function(p) {
    y <- se(p)
    (y[1] / 2 + sum(y[2:98]) + y[99] / 2) / 99
  }
  auc <- mada_rule(seq(0.01, 0.99, length.out = 99))
  pauc <- mada_rule(seq(z$lo, z$hi, length.out = 99))
  stopifnot(abs(z$auc - auc) < 1e-12, abs(z$pauc - pauc) < 1e-12)
  errors <- abs(c(z$exact - full, z$partialExact - part))
  stopifnot(all(errors < 1e-8, na.rm = TRUE), is.na(z$partialExact) == is.na(part))
  stopifnot(sprintf('%.3f', z$exact) == sprintf('%.3f', full))
  if (!is.na(part)) stopifnot(sprintf('%.3f', z$partialExact) == sprintf('%.3f', part))
  worst <- max(worst, errors, na.rm = TRUE)
  cat(sprintf('%s: mada %.3f; exact %.3f; partial mada %.3f; exact %.3f\n', z$case, auc, full, pauc, part))
}
cat(sprintf('R %s: %d curves passed; max exact-area error %.3g\n', getRversion(), nrow(x), worst))
