# Run from the repository root with Rscript; writes beside this script.
# Independent oracle: inverse-variance standardization + stats::cor.test,
# cross-checked against metafor::ranktest. No JavaScript results are inputs.
stopifnot(getRversion() == '4.6.0')
suppressPackageStartupMessages(library(metafor))
library(jsonlite)
cases <- list(
  h002 = list(yi = c(0, 1e-12, 3e-12, 2e-12), se = c(1, 2, 4, 3)),
  h002_smaller = list(yi = c(0, 1e-16, 3e-16, 2e-16), se = c(1, 2, 4, 3)),
  h002_negative = list(yi = c(0, -1e-12, -3e-12, -2e-12), se = c(1, 2, 4, 3)),
  five_study_ui = list(yi = c(0, 1e-12, 3e-12, 2e-12, 4e-12), se = c(1, 2, 4, 3, 5)),
  partial_ties = list(yi = c(.2, .2, .5, .7, -.2), se = c(.1, .1, .2, .3, .4)),
  pb_tiny = list(yi = c(.55,.48,.70,.60,.30,.75,.52,.65,.45,.58), se = c(.08,.10,.15,.09,.07,.20,.08,.12,.17,.10)),
  constant = list(yi = rep(.2, 6), se = c(.1,.15,.2,.12,.3,.25))
)
for (id in names(cases)) {
  d <- cases[[id]]; v <- d$se^2; w <- 1/v
  mu <- sum(w*d$yi)/sum(w)
  # Center the constant case exactly to avoid manufacturing floating-point ranks.
  residual <- if (length(unique(d$yi)) == 1L) rep(0, length(v)) else (d$yi-mu)/sqrt(v-1/sum(w))
  r <- suppressWarnings(cor.test(residual, v, method='kendall', exact=TRUE))
  if (id != 'constant') {
    m <- suppressWarnings(ranktest(d$yi, sei=d$se))
    stopifnot(abs(unname(r$estimate)-m$tau) < 1e-12, abs(r$p.value-m$pval) < 1e-12)
  }
  cases[[id]] <- c(d, list(tau=unname(r$estimate), p=r$p.value))
}
stopifnot(cases$h002$tau == 1, abs(cases$h002$p-2/factorial(4)) < 1e-15)
script <- sub('^--file=', '', grep('^--file=', commandArgs(), value=TRUE))
write_json(list(provenance=list(R=as.character(getRversion()), metafor=as.character(packageVersion('metafor')),
  oracle='stats::cor.test on independently standardized residuals; metafor::ranktest cross-check'), cases=cases),
  sub('\\.R$', '.json', script), digits=16, auto_unbox=TRUE, pretty=TRUE, na='null')
