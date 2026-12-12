# [B4] nma-dose-response-app fitHill: weighted sigmoid Emax (Hill) fit,
#   y = E0 + Emax * d^h / (ED50^h + d^h),
# with and without a free baseline (E0 = 0), at several dose units. Changing the dose unit (dose x s) must
# give ED50 x s with the same E0, Emax, Hill coefficient and weighted SSE.
#   1. multi-start optim() (Nelder-Mead, then BFGS) over (log ED50, log h), with E0 and Emax profiled out
#      by weighted least squares; starts on a 25 x 12 grid of (ED50, h) over [0.05 min d, 20 max d] x [0.3, 8]
#   2. nls(algorithm = "port") started from that optimum, in the dose unit of each case (NA where it fails)
# "noisy" and "plateau" have a step-function optimum (h -> infinity): optim stops at a large h and the SSE is
# the infimum to ~1e-8 (relative) at x1 and x1e-5; ED50 and h are not identified there, and nls is singular.
# Run: Rscript --vanilla tests/fixtures/b4-dose-response-hill-scale-reference.R
sets <- list(
  sigm = list(d = c(0, 2.5, 5, 10, 20, 40, 80), y = c(0.02, 0.05, 0.21, 0.62, 0.95, 1.08, 1.12),
              w = c(40, 35, 50, 45, 30, 38, 25)),
  # a noisy set on which the page's x1e-5 fit stopped 0.3% (no baseline) / 0.8% (free baseline) above its x1 fit
  noisy = list(d = c(0.69, 2.4, 6.3, 14, 42, 100, 350), y = c(0.056, -0.01, -0.223, 0.286, 1.058, 1.043, 1.358),
               w = c(32, 48, 33, 66, 21, 36, 38)),
  # a set on which the page's x1e-5 free-baseline fit stopped 120% above its x1 fit
  plateau = list(d = c(0.083, 0.11, 0.24, 1, 1.3, 6.9, 12, 18), y = c(-0.061, -0.044, 0.18, 0.645, 1.17, 1.214, 1.208, 1.021),
                 w = c(49, 34, 69, 66, 62, 67, 65, 40))
)
profile_fit <- function(le, lh, d, y, w, fb) {
  h <- exp(lh); g <- d^h / (exp(le)^h + d^h)
  if (fb) {
    X <- cbind(1, g); b <- tryCatch(solve(crossprod(X, w * X), crossprod(X, w * y)), error = function(e) NULL)
    if (is.null(b)) return(list(e0 = NA, emax = NA, sse = Inf))
    e0 <- b[1]; em <- b[2]
  } else { e0 <- 0; em <- sum(w * g * y) / sum(w * g^2) }
  list(e0 = e0, emax = em, sse = sum(w * (y - e0 - em * g)^2))
}
fit_at <- function(S, s, fb) {
  d <- S$d * s; y <- S$y; w <- S$w
  dp <- d[d > 0]
  obj <- function(p) { v <- profile_fit(p[1], p[2], d, y, w, fb)$sse; if (is.finite(v)) v else 1e300 }
  best <- NULL
  for (le in seq(log(0.05 * min(dp)), log(20 * max(dp)), length.out = 25)) for (lh in seq(log(0.3), log(8), length.out = 12)) {
    o <- optim(c(le, lh), obj, method = "Nelder-Mead", control = list(reltol = 1e-15, maxit = 5000))
    o <- optim(o$par, obj, method = "BFGS", control = list(reltol = 1e-15, maxit = 1000))
    if (is.null(best) || o$value < best$value) best <- o
  }
  pf <- profile_fit(best$par[1], best$par[2], d, y, w, fb)
  ed <- exp(best$par[1]); h <- exp(best$par[2])
  # nls in the case's own dose unit; ED50 is fitted on the log scale so the port algorithm is unit-free
  nl <- tryCatch({
    if (fb) nls(y ~ e0 + emax * d^h / (exp(led50)^h + d^h), start = list(e0 = pf$e0, emax = pf$emax, led50 = log(ed), h = h),
                weights = w, algorithm = "port", control = nls.control(tol = 1e-12, scaleOffset = 1))
    else nls(y ~ emax * d^h / (exp(led50)^h + d^h), start = list(emax = pf$emax, led50 = log(ed), h = h),
             weights = w, algorithm = "port", control = nls.control(tol = 1e-12, scaleOffset = 1))
  }, error = function(e) NULL)
  nls_sse <- if (is.null(nl)) NA else sum(w * residuals(nl)^2)
  nls_ed <- if (is.null(nl)) NA else exp(unname(coef(nl)["led50"]))
  list(set = NA, fb = fb, s = s, e0 = pf$e0, emax = pf$emax, ed50 = ed, hill = h, sse = pf$sse, nls_sse = nls_sse, nls_ed50 = nls_ed)
}
num <- function(z) ifelse(is.na(z), "null", sprintf("%.17g", z))
out <- c()
for (nm in names(sets)) for (fb in c(FALSE, TRUE)) for (s in c(1, 1e-5, 1e-8)) {
  cs <- fit_at(sets[[nm]], s, fb)
  cat(sprintf("%-8s fb=%-5s s=%-6g optim: E0 %.10g Emax %.10g ED50/s %.10g h %.10g SSE %.12g | nls port: ED50/s %.10g SSE %.12g\n",
    nm, fb, s, cs$e0, cs$emax, cs$ed50 / s, cs$hill, cs$sse, cs$nls_ed50 / s, cs$nls_sse))
  out <- c(out, paste0('    {"set": "', nm, '", "freeBaseline": ', tolower(fb), ', "s": ', num(s), ', "e0": ', num(cs$e0),
    ', "emax": ', num(cs$emax), ', "ed50": ', num(cs$ed50), ', "hill": ', num(cs$hill), ', "sse": ', num(cs$sse),
    ', "nls_sse": ', num(cs$nls_sse), '}'))
}
setj <- function(S) paste0('{"dose": [', paste(num(S$d), collapse = ", "), '], "effect": [', paste(num(S$y), collapse = ", "),
  '], "weight": [', paste(num(S$w), collapse = ", "), ']}')
json <- paste0('{\n  "generator": "tests/fixtures/b4-dose-response-hill-scale-reference.R",\n  "R": "', R.version.string, '",\n',
  '  "sets": {\n', paste(sapply(names(sets), function(nm) paste0('    "', nm, '": ', setj(sets[[nm]]))), collapse = ",\n"), '\n  },\n',
  '  "cases": [\n', paste(out, collapse = ",\n"), '\n  ]\n}\n')
writeLines(json, "tests/fixtures/b4-dose-response-hill-scale-reference.json")
