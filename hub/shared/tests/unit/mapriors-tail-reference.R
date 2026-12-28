# H016: independent adaptive R integration after analytic integration of beta.
# Run from repository root with R 4.6.0; no downloads or non-base packages.
stopifnot(getRversion() == '4.6.0')
cases <- lapply(c(0, 10, 100, 200, 300, 1000, -200), function(y)
  list(id=paste0('y', y), y=y, se=1, tauScale=1, betaMean=0, betaSD=1))
cases[[length(cases)+1]] <- list(id='scaled', y=600, se=3, tauScale=3, betaMean=0, betaSD=3)
results <- lapply(cases, function(c) {
  a <- c$tauScale; b <- c$betaSD^2; v <- c$se^2
  # y | tau ~ N(betaMean, se^2 + tau^2 + betaSD^2).
  logp <- function(t) dnorm(t, 0, a, log=TRUE) +
    dnorm(c$y, c$betaMean, sqrt(v+t*t+b), log=TRUE)
  upper <- max(30*a, 4*sqrt(abs(c$y-c$betaMean)*a))
  mode <- optimize(logp, c(0, upper), maximum=TRUE, tol=1e-12)$maximum
  den <- function(t) exp(logp(t)-logp(mode))
  # Split at the mode and its right shoulder; the last integral runs to infinity.
  cuts <- c(0, mode, mode+12*a, Inf)
  integrate_all <- function(f) sum(vapply(seq_len(length(cuts)-1), function(i)
    integrate(function(t) f(t)*den(t), cuts[i], cuts[i+1],
              rel.tol=1e-11, abs.tol=1e-12, subdivisions=2000)$value, numeric(1)))
  z <- integrate_all(function(t) 1)
  bm <- function(t) c$betaMean+b*(c$y-c$betaMean)/(v+t*t+b)
  bv <- function(t) b*(v+t*t)/(v+t*t+b)
  mean <- integrate_all(bm)/z
  betaSD <- sqrt(integrate_all(function(t) bv(t)+(bm(t)-mean)^2)/z)
  predSD <- sqrt(integrate_all(function(t) t*t+bv(t)+(bm(t)-mean)^2)/z)
  F <- function(x) integrate_all(function(t) pnorm(x, bm(t), sqrt(t*t+bv(t))))/z
  qs <- vapply(c(.025,.5,.975), function(p)
    uniroot(function(x) F(x)-p, mean+c(-1,1)*20*predSD, tol=1e-10)$root, numeric(1))
  tauMean <- integrate_all(identity)/z
  tauMedian <- uniroot(function(x) integrate(den, 0, x, rel.tol=1e-11,
    abs.tol=1e-12, subdivisions=2000)$value/z-.5, c(0, upper), tol=1e-10)$root
  above <- integrate(den, 12*a, max(12*a+1,mode+12*a), rel.tol=1e-11,
                     abs.tol=1e-12, subdivisions=2000)$value/z
  num <- function(x) sprintf('%.17g', x)
  paste0('{"id":"',c$id,'","input":{"family":"normal","data":[{"y":',num(c$y),
    ',"se":',num(c$se),'}],"sigma":',num(c$se),',"tauScale":',num(a),
    ',"betaMean":',num(c$betaMean),',"betaSD":',num(c$betaSD),
    '},"predictive":{"mean":',num(mean),',"sd":',num(predSD),',"q2_5":',num(qs[1]),
    ',"q50":',num(qs[2]),',"q97_5":',num(qs[3]),'},"beta":{"mean":',num(mean),
    ',"sd":',num(betaSD),'},"tau":{"mean":',num(tauMean),',"median":',num(tauMedian),
    '},"tauAboveInitialBound":',num(above),'}')
})
writeLines(paste0('{"reference":"',R.version.string,
  '; analytic normal conditioning and adaptive integration to infinity","cases":[\n',
  paste(results, collapse=',\n'),'\n]}'),
  'hub/shared/tests/unit/mapriors-tail-reference.json', useBytes=TRUE)
