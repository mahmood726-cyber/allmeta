# Synthetic imputed estimates only; base R, no packages or external data.
# Run from the repository root with Rscript HTA/tests/node/frontierMeta-rubin-reference.R.
cases <- list(
  list(q = c(.1, .3, .5), se = rep(.1, 3)),
  list(q = 1:5, se = rep(0, 5)),
  list(q = c(-1, 1), se = c(0, 0)),
  list(q = rep(.25, 3), se = rep(.05, 3)),
  list(q = rep(.2, 3), se = rep(.05, 3)),
  list(q = rep(0, 3), se = rep(0, 3)),
  list(q = c(-.4, .1, .2, .8), se = c(.1, .3, .2, .4)),
  list(q = c(.1, .1001, .1002), se = rep(.5, 3))
)
results <- do.call(rbind, lapply(seq_along(cases), function(i) {
  x <- cases[[i]]
  m <- length(x$q)
  estimate <- mean(x$q)
  within <- mean(x$se^2)
  between <- (1 + 1/m) * var(x$q)
  se <- sqrt(within + between)
  df <- if (between == 0) Inf else (m - 1) * (1 + within/between)^2
  critical <- qt(.975, df)
  data.frame(case = i, estimate, se, df, lower = estimate - critical*se,
             upper = estimate + critical*se)
}))
write.table(results, 'HTA/tests/node/frontierMeta-rubin-reference.csv',
            sep = ',', row.names = FALSE, quote = FALSE)
cat(R.version.string, '\n')
print(results, digits = 12)
