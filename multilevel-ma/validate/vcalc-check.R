# Replays the page's generated R code, using only data exported from its bundled reference fixture.
suppressPackageStartupMessages({ library(metafor); library(clubSandwich); library(jsonlite) })
checks <- fromJSON(commandArgs(TRUE)[1], simplifyVector = FALSE)
mat <- function(x) do.call(rbind, lapply(x, unlist))
worst <- c(V = 0, correlation = 0, eigenvalue = 0, fitted_logLik = 0, fixed_statistics = 0)
close <- function(a, b, tol, label) {
  d <- max(abs(a - b))
  if (!is.finite(d) || d > tol) stop(label, ': difference ', d, ' exceeds ', tol)
  d
}
for (c in checks) {
  e <- new.env()
  invisible(capture.output(suppressWarnings(eval(parse(text = c$code), e))))
  worst['V'] <- max(worst['V'], close(e$V, mat(c$V), 1e-11, paste(c$id, 'V')))
  worst['correlation'] <- max(worst['correlation'], close(cov2cor(e$V), mat(c$R), 1e-11, paste(c$id, 'correlation')))
  for (block in c$blocks) {
    ix <- unlist(block$idx) + 1
    ev <- min(eigen(cov2cor(e$V[ix, ix, drop = FALSE]), symmetric = TRUE, only.values = TRUE)$values)
    worst['eigenvalue'] <- max(worst['eigenvalue'], close(ev, block$eigenMin, 1e-11, paste(c$id, 'eigenvalue')))
  }
  f <- c$fit
  if (is.null(f)) next
  # Independently optimized rma.mv must attain the same likelihood; at the page's variance
  # components, compare every displayed model/CR2 statistic without optimizer stopping error.
  worst['fitted_logLik'] <- max(worst['fitted_logLik'], close(as.numeric(logLik(e$fit)), f$logLik, 1e-6, paste(c$id, 'optimized likelihood')))
  e$components <- if (f$model == 'CHE') c(f$tau2, f$omega2) else f$tau2
  fixed <- suppressWarnings(eval(quote(update(fit, sigma2 = components)), e))
  ct <- coef_test(fixed, vcov = 'CR2', cluster = e$dat$study)
  ci <- conf_int(fixed, vcov = 'CR2', cluster = e$dat$study, level = f$level)
  actual <- c(coef(fixed), fixed$se, fixed$zval, fixed$pval, fixed$ci.lb, fixed$ci.ub,
              as.numeric(logLik(fixed)), ct$SE, ct$df_Satt, ct$tstat, ct$p_Satt, ci$CI_L, ci$CI_U)
  expected <- c(f$mu, f$modelBased$se, f$modelBased$stat, f$modelBased$p, f$modelBased$lower, f$modelBased$upper,
                f$logLik, f$cr2$se, f$cr2$df, f$cr2$stat, f$cr2$p, f$cr2$lower, f$cr2$upper)
  worst['fixed_statistics'] <- max(worst['fixed_statistics'], close(actual, expected, 1e-7, paste(c$id, 'statistics')))
  if (f$modelBased$p == 0) stopifnot(log(2) + pnorm(-abs(fixed$zval), log.p = TRUE) < log(1e-300))
}
cat(R.version.string, '\n')
for (p in c('metafor', 'Matrix', 'clubSandwich')) cat(p, as.character(packageVersion(p)), '\n')
cat(length(checks), 'checks passed;', sum(vapply(checks, function(c) !is.null(c$fit), TRUE)), 'fits. Maximum absolute differences:\n')
print(worst, digits = 8)
