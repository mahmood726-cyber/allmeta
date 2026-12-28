# Independent H012 oracle: documented LFK mid-ranks, evaluated using base R's
# normal quantile on the smaller tail. Do not use metasens' rounded percentile.
# Run with R 4.6.0; optional first argument is the output JSON path.
stopifnot(getRversion() == '4.6.0')
library(jsonlite)
reference <- function(name, te, se) {
  ord <- order(te)
  y <- te[ord]
  variance <- se[ord]^2
  n <- 100 * max(variance) / variance
  total <- sum(n)
  z <- vapply(seq_along(n), function(i) {
    lower <- (sum(n[seq_along(n) < i]) + n[i] / 2 - 0.5) / total
    upper <- (sum(n[seq_along(n) > i]) + n[i] / 2 + 0.5) / total
    if (lower <= upper) qnorm(lower) else qnorm(upper, lower.tail = FALSE)
  }, numeric(1))
  center <- y[which.min(abs(z))]
  index <- 5 / (2 * length(y)) * sum(z + diff(range(z)) / diff(range(y)) * (y - center))
  list(name = name, te = te, se = se, z = z, TEj = center, lfk = index)
}
cases <- list()
for (v in c(1e-10, 1e-12, 1e-14, 1e-15, 1e-16, 1e-20)) {
  cases[[length(cases) + 1]] <- reference(paste0('upper-', v), c(0, 1, 10), c(sqrt(v), 1, 1))
  # Preserve the documented -0.5 offset: this is not assumed sign-symmetric.
  cases[[length(cases) + 1]] <- reference(paste0('lower-', v), c(0, -1, -10), c(sqrt(v), 1, 1))
}
cases[[length(cases) + 1]] <- reference('ordinary-asymmetric',
  c(.05, .08, .12, .20, .55, .62, .85, 1.10, 1.35, 1.60),
  c(.08, .09, .10, .12, .30, .33, .40, .48, .55, .62))
cases[[length(cases) + 1]] <- reference('ordinary-near-symmetric',
  c(-.3, -.1, 0, .1, .2, .35), c(.2, .18, .15, .16, .19, .22))
args <- commandArgs(trailingOnly = TRUE)
output <- if (length(args)) args[1] else 'doi-lfk-tail-reference.json'
write_json(list(oracle = R.version.string, method = 'Documented LFK formula; base R qnorm on directly summed tails',
                cases = cases), output, auto_unbox = TRUE, digits = 16, pretty = TRUE)
