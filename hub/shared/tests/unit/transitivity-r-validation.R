# transitivity-r-validation.R -- R reference for shared/transitivity-v1.js (descriptive screens, base R only).
#   transitivity      per modifier: node means (mean of the trials at each node), min, max, range, mean and sd() of
#                     the node means, coefficient of variation sd/mean when every node mean is above 0
#   representativeness per modifier: trial mean minus target mean, divided by the target SD (else the trial SD),
#                     and relative to |target mean|
# Output: one JSON object on stdout.
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
set.seed(606)
tc <- character(0)
for (ci in 1:60) {
  nn <- sample(2:6, 1); nodes <- paste0("N", 1:nn); nt <- sample(nn:(4 * nn), 1)
  node <- c(nodes, sample(nodes, nt - nn, replace = TRUE))
  centre <- c(60, 0, 7.5, 1e-3, -4, 35)[(ci - 1) %% 6 + 1]; spread <- abs(centre) * c(0.02, 0.2, 0.5)[(ci - 1) %% 3 + 1] + (centre == 0)
  val <- round(centre + rnorm(nn, 0, spread)[match(node, nodes)] + rnorm(nt, 0, spread / 4), 5)
  if (ci %% 9 == 0) val[sample(nt, 1)] <- NA
  nm <- tapply(val, factor(node, levels = nodes), function(v) mean(v, na.rm = TRUE)); nm <- nm[!is.na(nm)]
  cv <- if (min(nm) > 0) sd(nm) / mean(nm) else NA
  tc <- c(tc, paste0('{"id":"T', ci, '","node":', strs(node), ',"value":', arr(val), ',"nodes":', strs(names(nm)), ',"nodeMeans":', arr(nm),
    ',"min":', num(min(nm)), ',"max":', num(max(nm)), ',"range":', num(max(nm) - min(nm)), ',"overallMean":', num(mean(nm)), ',"spread":', num(if (length(nm) > 1) sd(nm) else 0), ',"cv":', num(cv), "}"))
}
rc <- character(0)
for (ci in 1:60) {
  tm <- round(rnorm(1, c(50, 0, 7, -2)[(ci - 1) %% 4 + 1], 5), 4); gm <- if (ci %% 10 == 0) 0 else round(tm + rnorm(1, 0, 3), 4)
  gsd <- if (ci %% 3 == 0) NA else round(runif(1, 1, 10), 3); tsd <- if (ci %% 4 == 0) NA else round(runif(1, 1, 10), 3)
  ref <- if (!is.na(gsd)) gsd else tsd
  rc <- c(rc, paste0('{"id":"R', ci, '","trialMean":', num(tm), ',"trialSd":', num(tsd), ',"targetMean":', num(gm), ',"targetSd":', num(gsd),
    ',"diff":', num(tm - gm), ',"stdDiff":', num(if (is.na(ref)) NA else (tm - gm) / ref), ',"relDiff":', num(if (gm == 0) NA else (tm - gm) / abs(gm)), "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/transitivity-r-validation.R","R":"', R.version.string, '","transitivity":[', paste(tc, collapse = ","),
  '],"representativeness":[', paste(rc, collapse = ","), "]}\n"))
