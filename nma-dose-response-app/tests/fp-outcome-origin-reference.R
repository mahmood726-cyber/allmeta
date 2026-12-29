# Run from the repository root with Rscript --vanilla. Only the page's synthetic
# sample and a deterministic noisy variation are used. Requires jsonlite.
# The exported curve structures define X; R independently estimates every study
# offset and curve coefficient with lm.wfit, then checks the displayed statistics.
args <- commandArgs(trailingOnly = TRUE)
json <- if (length(args)) readLines(args[1], warn = FALSE) else system2('node',
  'nma-dose-response-app/tests/fp-outcome-origin-export.cjs', stdout = TRUE)
cases <- jsonlite::fromJSON(paste(json, collapse = '\n'), simplifyVector = FALSE)
near <- function(actual, expected, label, tol = 1e-8) {
  if (any(!is.finite(c(actual, expected))) || max(abs(actual - expected)) > tol)
    stop(label, ': max absolute difference ', max(abs(actual - expected)))
}
basis <- function(fit, dose) {
  if (fit$model == 'log_linear') return(matrix(log1p(dose / fit$shift), ncol = 1))
  stopifnot(fit$model == 'fp')
  powers <- unlist(fit$powers)
  at <- function(d) {
    x <- (d + fit$shift) / fit$doseScale
    first <- if (powers[1] == 0) log(x) else x ^ powers[1]
    if (length(powers) == 1) return(matrix(first, ncol = 1))
    second <- if (powers[1] == powers[2]) first * log(x) else
      if (powers[2] == 0) log(x) else x ^ powers[2]
    cbind(first, second)
  }
  sweep(at(dose), 2, as.numeric(at(0)), '-')
}
for (case in cases) {
  d <- do.call(rbind, lapply(case$data, function(r) data.frame(
    study = r$study, treatment = r$treatment, dose = r$dose,
    effect = r$effect, weight = r$baseWeight)))
  fits <- case$fits
  treatments <- setdiff(names(fits), 'Placebo')
  X <- model.matrix(~ 0 + factor(study), d)
  starts <- list()
  for (trt in treatments) {
    block <- basis(fits[[trt]], d$dose) * (d$treatment == trt)
    starts[[trt]] <- ncol(X) + seq_len(ncol(block))
    X <- cbind(X, block)
  }
  solved <- lm.wfit(X, d$effect, d$weight)
  stopifnot(solved$rank == ncol(X))
  near(sum(d$weight * solved$residuals ^ 2), case$q, 'joint Q')
  near(nrow(d) - solved$rank, case$df, 'residual df')
  predict <- function(trt, dose) {
    if (trt == 'Placebo') return(rep(0, length(dose)))
    as.numeric(basis(fits[[trt]], dose) %*% solved$coefficients[starts[[trt]]])
  }
  for (row in case$stats) {
    trt <- row$treatment
    near(predict(trt, case$targetDose), row$target, paste(trt, 'target'))
    grid <- seq(case$range$minDose, case$range$maxDose, length.out = 81)
    values <- predict(trt, grid)
    auc <- sum(diff(grid) * (head(values, -1) + tail(values, -1)) / 2)
    near(auc, row$auc, paste(trt, 'AUC'), tol = 1e-7)
  }
  for (curve in case$curves) {
    dose <- vapply(curve$points, function(p) p$dose, numeric(1))
    values <- vapply(curve$points, function(p) p$value, numeric(1))
    near(predict(curve$treatment, dose), values, paste(curve$treatment, 'curve'))
  }
  cat(sprintf('%s %s shift=%g: R targets, AUCs, curves, Q and df agree\n',
    if (case$noisy) 'noisy' else 'sample', case$model, case$add))
}
cat(R.version.string, ': ', length(cases), ' cases passed\n', sep = '')
