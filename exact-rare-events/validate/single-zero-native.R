# Run from the repository root: Rscript --vanilla exact-rare-events/validate/single-zero-native.R
# Synthetic counts only. Native installed gmeta and BiasedUrn; no replacements or downloads.
for (pkg in c('gmeta', 'BiasedUrn', 'jsonlite')) {
  if (!requireNamespace(pkg, quietly = TRUE)) stop('Required installed package: ', pkg)
}
cases <- list(
  list(id = 'treated-zero', x = c(0, 2, 4), n = c(80, 120, 100),
       y = c(3, 4, 7), m = c(90, 110, 120)),
  list(id = 'control-zero', x = c(3, 4, 7), n = c(90, 110, 120),
       y = c(0, 2, 4), m = c(80, 120, 100)),
  list(id = 'two-study-zero', x = c(0, 3), n = c(50, 80),
       y = c(2, 5), m = c(60, 90))
)
level <- 0.95
results <- lapply(cases, function(s) {
  x <- s$x; n <- s$n; y <- s$y; m <- s$m
  fit <- gmeta::gmeta(cbind(x, n, y, m), gmi.type = '2x2', method = 'exact1',
                      gmo.xgrid = seq(-4, 4, by = 0.05), ci.level = level,
                      report.error = FALSE)
  values <- c(meanAdj = fit$combined.mean.adjusted,
              lowerAdj = fit$combined.ci.adjusted[1],
              upperAdj = fit$combined.ci.adjusted[2], pvalueAdj = fit$pvalue.adj)
  if (length(values) != 4L || any(!is.finite(values))) stop('Nonfinite reference: ', s$id)
  c(s, list(level = level, expected = as.list(values)))
})
out <- list(
  R = R.version.string,
  packages = setNames(lapply(c('gmeta', 'BiasedUrn', 'jsonlite'), function(p)
    as.character(utils::packageVersion(p))), c('gmeta', 'BiasedUrn', 'jsonlite')),
  call = paste("gmeta::gmeta(cbind(x, n, y, m), gmi.type = '2x2', method = 'exact1',",
               "gmo.xgrid = seq(-4, 4, by = 0.05), ci.level = level, report.error = FALSE)"),
  scale = 'log odds ratio for median and CI; probability for two-sided p-value',
  absoluteTolerance = 1e-6, cases = results)
jsonlite::write_json(out, 'exact-rare-events/validate/single-zero-native.json',
                     auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat('Computed', length(results), 'synthetic cases with', R.version.string, '\n')
