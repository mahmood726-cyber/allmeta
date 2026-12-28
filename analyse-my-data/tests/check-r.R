# Run from the checkout root after node analyse-my-data/tests/write-r-input.cjs.
library(metafor)
cases <- jsonlite::fromJSON('analyse-my-data/tests/r-input.json', simplifyVector=FALSE)
worst <- 0
checked <- 0
for (case in cases) {
  studies <- do.call(rbind, lapply(case$studies, function(s) data.frame(label=s$label, yi=s$yi, vi=s$vi)))
  fits <- case$full$specs
  results <- matrix(NA_real_, length(fits), 3)
  for (i in seq_along(fits)) {
    s <- fits[[i]]
    subset <- Filter(function(x) identical(x$name, s$inclusion), case$full$subsets)[[1]]
    use <- studies[studies$label %in% unlist(subset$labels), ]
    if (!is.null(s$left)) use <- use[use$label != s$left, ]
    if (s$adjust %in% c('PET','PEESE')) {
      x <- if (s$adjust == 'PET') sqrt(use$vi) else use$vi
      stopifnot(qr(cbind(1,x))$rank == 2)
      r <- rma(yi, vi, mods=~x, data=use, method='FE', test='z')
    } else {
      r <- rma(yi, vi, data=use, method=s$estimator,
               test=if (s$ci == 'hksj') 'knha' else 'z',
               control=list(threshold=1e-10, tol=1e-12, maxiter=10000))
      if (s$adjust == 'trimfill') {
        r <- trimfill(r, estimator='L0')
        stopifnot(r$k0 == s$k0)
        # trimfill's final fit drops the input control settings. Refit its filled
        # data at the same precision as the other R fits (especially PM).
        r <- rma(r$yi, r$vi, method=s$estimator,
                 control=list(threshold=1e-10, tol=1e-12, maxiter=10000))
      }
    }
    actual <- c(coef(r)[1], r$ci.lb[1], r$ci.ub[1])
    expected <- c(s$est, s$lo, s$hi)
    delta <- max(abs(actual - expected))
    tol <- if (s$adjust == 'trimfill') 5e-5 else 1e-6
    if (!is.finite(delta) || delta > tol) stop(case$name, ' #', i, ' ', s$estimator, '/', s$adjust, ': difference ', delta, '; R ', paste(actual,collapse=','), '; JS ',paste(expected,collapse=','))
    results[i,] <- actual
    worst <- max(worst,delta)
    checked <- checked + 1
  }
  # Check the displayed range and significance count, not just individual fits.
  js <- do.call(rbind,lapply(fits,function(s)c(s$est,s$lo,s$hi)))
  back <- if (identical(case$scale,'log')) exp else if (identical(case$scale,'logit')) plogis else identity
  stopifnot(identical(round(back(range(results[,1])),3),round(back(range(js[,1])),3)))
  if (!identical(case$name,'proportions')) stopifnot(sum(results[,2]>0|results[,3]<0)==sum(js[,2]>0|js[,3]<0))
  cat(case$name, ':', nrow(results), 'specifications; displayed range', paste(round(back(range(results[,1])),3),collapse=' to '), '\n')
}
# Equal SEs cannot identify an intercept AND an SE/variance slope.
stopifnot(qr(cbind(1,rep(.3,6)))$rank == 1, qr(cbind(1,rep(.09,6)))$rank == 1)
cat(R.version.string, '; metafor', as.character(packageVersion('metafor')), '\n')
cat(checked, 'specifications checked; maximum absolute difference', worst, '\n')
