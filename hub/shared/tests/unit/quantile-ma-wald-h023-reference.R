# H023: independent diagonal-covariance flat-profile reference, R 4.6.0.
# Synthetic numerical fixtures, not research observations. No application code.
# Run from the repository root: Rscript hub/shared/tests/unit/quantile-ma-wald-h023-reference.R
library(jsonlite)
cases <- lapply(c(6, 8, 10, 12, 14, 15, 16, 18, 20), function(e) {
  se <- c(10^(-e/2), 1, 10^(-e/2))
  y <- c(0, 10, 0)
  # Two identical studies: tau^2 = 0, pooled mean = y, variance = se^2/2.
  v <- se^2/2
  w <- 1/v
  mu <- weighted.mean(y, w)
  statistic <- sum(w * (y - mu)^2)
  closedForm <- 200/(1 + 10^-e/2)
  stopifnot(abs(statistic - closedForm) < 1e-10)
  list(name = paste0('endpoint-variance-1e-', e),
       input = list(quantiles = c(.25, .5, .75), studies = list(
         list(label = 'a', est = y, se = se), list(label = 'b', est = y, se = se))),
       pooledVariances = v,
       wald = list(statistic = statistic, df = 2, p = pchisq(statistic, 2, lower.tail = FALSE)),
       closedForm = closedForm)
})
write_json(list(generator = 'quantile-ma-wald-h023-reference.R',
                R = R.version.string, cases = cases),
           'hub/shared/tests/unit/quantile-ma-wald-h023-reference.json',
           auto_unbox = TRUE, digits = 16, pretty = TRUE)
