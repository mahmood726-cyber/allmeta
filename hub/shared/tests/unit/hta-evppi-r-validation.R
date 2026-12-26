# HTA Pro EVPPI (HTA/src/engine/evppi.js): R reference.
#
# The page estimates EVPPI by the regression method of Strong, Oakley & Brennan (Med Decis Making
# 2014;34:311-26): regress the net monetary benefit of each PSA draw on the parameter(s) of interest
# with a smooth, then EVPPI = mean(pmax(fitted, 0)) - max(mean(NMB), 0).  Its smooth is an
# unpenalised cubic regression spline (truncated power basis, interior knots at sample quantiles),
# additive over parameters.  Reference here: the same model fitted with stats::lm (Householder QR)
# - "fit" - for one parameter and for groups of two and three, and, for a model in which
# E[NMB | theta] is known in closed form, the exact EVPPI - "exact" - which the estimate must
# approach within Monte Carlo error.  (voi::evppi uses mgcv::gam; mgcv is not in the bundled webR,
# so this is base R, not the voi package.)
#
# A regression fit does not depend on the units of the regressor.  Each data set is therefore also
# given with its parameters rescaled (probabilities as percentages, costs in thousands, ...): lm
# returns the same EVPPI to 1e-9; the page must too.
#
# Run:  Rscript hta-evppi-r-validation.R > hta-evppi-r-validation.json   (R >= 4.0, base only)
set.seed(20261217)
num <- function(x) { if (length(x) == 0) return(character(0)); x <- as.numeric(x); s <- formatC(x, digits = 12, format = "g"); s[!is.finite(x)] <- "null"; s }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")

knots <- function(x, numSplines = 10) {            # the page's knot rule
  n <- length(x); nk <- min(numSplines, floor(n / 10)); sx <- sort(x)
  if (nk < 1) return(numeric(0))
  sx[floor((1:nk) * n / (nk + 1)) + 1]
}
basis <- function(x) { k <- knots(x); B <- cbind(x); for (kk in k) B <- cbind(B, pmax(x - kk, 0)^3); B }
evppi_fit <- function(nmb, X) {                    # X: matrix of the parameters of interest
  B <- do.call(cbind, lapply(seq_len(ncol(X)), function(j) basis(X[, j])))
  f <- fitted(lm(nmb ~ B))
  list(evppi = mean(pmax(f, 0)) - max(mean(nmb), 0), fitted = f, r2 = 1 - sum((nmb - f)^2) / sum((nmb - mean(nmb))^2))
}
out <- character(0)
for (i in 1:12) {
  n <- c(300, 500, 800, 1200)[(i %% 4) + 1]
  wtp <- c(20000, 30000, 1, 50000)[(i %% 4) + 1]
  # parameters: p (probability), rr (relative risk), c (cost), u (utility decrement)
  p <- rbeta(n, 20, 80); rr <- rlnorm(n, log(0.75), 0.15); cst <- rgamma(n, shape = 16, scale = 250); u <- rnorm(n, 0.15, 0.04)
  eps <- rnorm(n, 0, 0.01)
  dE <- p * (1 - rr) * (2 + 10 * u) + eps                # QALYs gained
  dC <- cst - 8000 * p * (1 - rr) + rnorm(n, 0, 200)     # net cost
  if (i %% 4 == 2) { dC <- dC / 20000; }                 # a model reported in other units (wtp = 1)
  # the fixture stores 9 significant digits: round first, so that R and the page see the same numbers
  p <- signif(p, 9); rr <- signif(rr, 9); cst <- signif(cst, 9); u <- signif(u, 9); dE <- signif(dE, 9); dC <- signif(dC, 9)
  nmb <- wtp * dE - dC
  P <- cbind(p = p, rr = rr, c = cst, u = u)
  resc <- cbind(p = 100 * p, rr = rr * 1000 - 400, c = cst / 1e6, u = (u - 0.15) * 1e4)   # same information, other units (the test rebuilds these)
  sets <- list("p", "rr", "c", "u", c("p", "rr"), c("c", "u"), c("p", "rr", "u"))
  res <- sapply(sets, function(s) evppi_fit(nmb, P[, s, drop = FALSE])$evppi)
  res2 <- sapply(sets, function(s) evppi_fit(nmb, resc[, s, drop = FALSE])$evppi)
  r2 <- sapply(sets, function(s) evppi_fit(nmb, P[, s, drop = FALSE])$r2)
  stopifnot(max(abs(res - res2)) <= 1e-6 * max(abs(nmb)))
  evpi <- mean(pmax(nmb, 0)) - max(mean(nmb), 0)
  out <- c(out, sprintf('{"id":"E%d","kind":"model","n":%d,"wtp":%s,"dC":%s,"dE":%s,"params":{"p":%s,"rr":%s,"c":%s,"u":%s},"sets":[%s],"evppi":%s,"r2":%s,"evpi":%s}',
    i, n, num(wtp), arr(dC), arr(dE), arr(p), arr(rr), arr(cst), arr(u),
    paste(sapply(sets, function(s) paste0('["', paste(s, collapse = '","'), '"]')), collapse = ","), arr(res), arr(r2), num(evpi)))
}
# closed form: NMB = a + b1 t1 + b2 t2, t1 ~ N(0, 1), t2 ~ N(0, 1) independent.
# E[NMB | t1] = a + b1 t1  =>  EVPPI(t1) = E[max(a + b1 Z, 0)] - max(a, 0) = a pnorm(a / |b1|) + |b1| dnorm(a / |b1|) - max(a, 0)
for (i in 1:6) {
  n <- 6000; a <- c(500, -300, 0, 2000, -50, 100)[i]; b1 <- c(1000, 800, 400, 1500, 60, 5000)[i]; b2 <- c(2000, 300, 900, 100, 500, 100)[i]
  sc <- c(1, 1e-3, 100, 1e4, 1, 1e-2)[i]; off <- c(0, 0.2, 50, 2e4, -3, 0.5)[i]     # t1 is entered as off + sc * t1
  t1 <- signif(rnorm(n), 9); t2 <- rnorm(n); nmb <- signif(a + b1 * t1 + b2 * t2, 9)
  exact <- a * pnorm(a / abs(b1)) + abs(b1) * dnorm(a / abs(b1)) - max(a, 0)
  x1 <- signif(off + sc * t1, 12); fit <- evppi_fit(nmb, cbind(x1))$evppi
  # Monte Carlo standard error of the exact-conditional-mean estimator, for the bound in the test
  g <- pmax(a + b1 * t1, 0); mcse <- sqrt(var(g) / n + var(nmb) / n)
  out <- c(out, sprintf('{"id":"X%d","kind":"exact","n":%d,"wtp":1,"dC":%s,"dE":%s,"params":{"t1":%s},"sets":[["t1"]],"evppi":%s,"exact":%s,"mcse":%s}',
    i, n, arr(-nmb), arr(rep(0, n)), arr(x1), arr(fit), num(exact), num(mcse)))
}
cat('{"generator":"hta-evppi-r-validation.R","r_version":"', R.version.string, '","cases":[\n', paste(out, collapse = ",\n"), "\n]}\n", sep = "")
