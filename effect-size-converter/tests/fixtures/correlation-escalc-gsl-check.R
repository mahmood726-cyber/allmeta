## pc2 check for correlation-escalc.js (B8): run on a machine where packages gsl and jsonlite are installed.
##   Rscript effect-size-converter/tests/fixtures/correlation-escalc-gsl-check.R   (any working directory)
## The cloud fixtures (correlation-escalc-oracle.R, webR without gsl) replace metafor's internal .Fcalc, which calls
## gsl::hyperg_2F1, by a base-R integral. This script re-runs every UCOR fixture row with the real escalc (real gsl)
## and compares with the fixture; a row matches when |diff| <= 1e-10 * max(1, |value|) on yi and vi.
##
## gsl::hyperg_2F1 is itself inaccurate for some UCOR arguments (x = 1 - r^2 near 1 with small n; pc2, 10 Dec:
## r <= 0.05 with n = 8..20, e.g. 2F1(0.5, 0.5; 4; 0.9975): gsl 1.08717762646535, series and integral 1.08615914682582).
## So a row that differs from real escalc is re-judged against two independent evaluations of every 2F1 value
## escalc asked for: the Gauss power series summed to convergence (Gauss's theorem at x = 1), and Euler's integral
## (integrate) as a cross-check. integrate() is only good to ~1e-9 when x is within 1e-6 of 1 (2F1(0.5, 0.5; 2;
## 0.999999): series 1.2732352195039, exact elliptic-integral form 1.27323521950390178, integral 1.27323521999728),
## so the cross-check allows 1e-8. The row is "GSL-INACCURATE" (not a failure) only when (1) series and integral
## agree to 1e-8 relative on every such value, (2) escalc run with the series reproduces the fixture to 1e-10, and
## (3) gsl differs from the series by more than 1e-10 relative on at least one value. Anything else is a FAIL,
## and the script exits with status 1.
local({ f <- sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1])
  if (!is.na(f) && nzchar(f)) setwd(dirname(normalizePath(f))) })   # works from any working directory
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
stopifnot(requireNamespace("gsl", quietly = TRUE))
gsl_2F1 <- function(a, b, g, x) gsl::hyperg_2F1(a, b, g, x)

F_int <- function(a, b, g, x) {   # Euler's integral
  f <- function(t) t^(b - 1) * (1 - t)^(g - b - 1) * (1 - x * t)^(-a)
  exp(lgamma(g) - lgamma(b) - lgamma(g - b)) *
    integrate(f, 0, 1, rel.tol = 1e-13, subdivisions = 5000L, stop.on.error = FALSE)$value
}
F_ser <- function(a, b, g, x) {   # Gauss series (term recurrence, in blocks) until the tail is negligible; Gauss's theorem at x = 1
  if (x == 1) return(exp(lgamma(g) + lgamma(g - a - b) - lgamma(g - a) - lgamma(g - b)))
  s <- 1; last <- 1; k0 <- 0; B <- 1e5
  repeat {
    k <- k0 + 0:(B - 1)
    tm <- last * cumprod((a + k) * (b + k) / ((g + k) * (k + 1)) * x)
    s <- s + sum(tm); last <- tm[B]; k0 <- k0 + B
    if (last * k0 < 1e-17 * s || k0 >= 1e8) break   # terms fall at least like k^-2 here, so the tail < last term * k
  }
  s
}
calls <- list()
rec_F <- function(a, b, g, x) {   # escalc's .Fcalc with gsl, recording every value it is asked for
  g <- rep(g, length.out = max(length(g), length(x))); x <- rep(x, length.out = length(g))
  res <- rep(NA_real_, length(g))
  for (i in seq_along(g)) if (!is.na(g[i]) && !is.na(x[i]) && g[i] > a + b) {
    res[i] <- gsl_2F1(a, b, g[i], x[i]); calls[[length(calls) + 1]] <<- c(a = a, b = b, g = g[i], x = x[i], gsl = res[i])
  }
  res
}
ind_F <- function(a, b, g, x) {   # the same with the independent series
  g <- rep(g, length.out = max(length(g), length(x))); x <- rep(x, length.out = length(g))
  res <- rep(NA_real_, length(g))
  for (i in seq_along(g)) if (!is.na(g[i]) && !is.na(x[i]) && g[i] > a + b) res[i] <- F_ser(a, b, g[i], x[i])
  res
}
orig_F <- metafor:::.Fcalc
setF <- function(fn) assignInNamespace(".Fcalc", fn, "metafor")
sdiff <- function(e, c) max(sapply(c("yi", "vi"), function(k) abs(as.numeric(e[[k]]) - c[[k]]) / max(1, abs(c[[k]]))))

cases <- fromJSON("correlation-escalc-oracle.json", simplifyVector = FALSE)
worst <- 0; n <- 0; n_gsl <- 0; n_fail <- 0
for (c in cases) {
  if (c$measure != "UCOR" || isTRUE(c$error) || is.null(c$yi) || is.null(c$vi)) next
  inp <- c$inputs
  if (!is.null(inp$ri) && abs(inp$ri) == 1) next   # exact vi = 0 there; the fixture holds rounding noise and the app refuses
  args <- c(list(measure = "UCOR", vtype = c$vtype), inp)
  calls <- list(); setF(rec_F)
  e <- suppressWarnings(do.call(escalc, args))
  d <- sdiff(e, c); n <- n + 1
  if (d <= 1e-10) { worst <- max(worst, d); next }
  setF(ind_F); e2 <- suppressWarnings(do.call(escalc, args)); setF(rec_F)
  d2 <- sdiff(e2, c)
  cv <- do.call(rbind, calls)
  vi_ <- apply(cv, 1, function(r) F_int(r[["a"]], r[["b"]], r[["g"]], r[["x"]]))
  vs_ <- apply(cv, 1, function(r) F_ser(r[["a"]], r[["b"]], r[["g"]], r[["x"]]))
  agree <- all(abs(vi_ - vs_) <= 1e-8 * abs(vs_))
  off <- abs(cv[, "gsl"] - vs_) / abs(vs_); j <- which.max(off)
  if (agree && d2 <= 1e-10 && off[j] > 1e-10) {
    n_gsl <- n_gsl + 1; worst <- max(worst, d2)
    cat(sprintf("GSL-INACCURATE %s vtype %s: gsl escalc differs by %.3g; 2F1(%g, %g; %g; %.10g): gsl %.15g, integral %.15g, series %.15g; fixture matches the independent 2F1 to %.3g\n",
      deparse(inp), c$vtype, d, cv[j, "a"], cv[j, "b"], cv[j, "g"], cv[j, "x"], cv[j, "gsl"], vi_[j], vs_[j], d2))
  } else {
    n_fail <- n_fail + 1; worst <- max(worst, d)
    cat(sprintf("FAIL %s vtype %s: gsl escalc differs by %.3g; series escalc differs by %.3g; series/integral agree: %s; gsl off by %.3g\n",
      deparse(inp), c$vtype, d, d2, agree, off[j]))
  }
}
setF(orig_F)
cat("UCOR rows:", n, " gsl-inaccurate rows (fixture matches independent 2F1):", n_gsl, " FAIL rows:", n_fail,
    " max scaled diff (vs the trusted 2F1):", worst, if (n > 0 && n_fail == 0) "PASS" else "FAIL", "\n")
if (n == 0) { cat("FAIL: no UCOR rows were checked\n"); quit(status = 1) }
if (n_fail > 0) quit(status = 1)   # a FAIL must fail the run
