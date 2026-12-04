## A11 oracle: reference log marginal likelihoods, inclusion Bayes factors and model-averaged effects for the
## robma page, for inputs with very small (and mixed) standard errors, computed in R independently of the page.
## Usage: Rscript robma/tests/A11-oracle.R > tmp.json && mv tmp.json robma/tests/A11-oracle.json  (never redirect
## straight onto the oracle: a failed run would empty it)
## The tau integrals are done in u = log(tau) with integrate() at relative tolerance 1e-12 (as F15-oracle.R),
## where a study with se ~ 1e-9 is smooth and of unit width. Priors as the page: mu ~ N(0, 1), tau ~ Half-N(0, 1).
S0 <- 1; TAUSD <- 1
lse <- function(x) { m <- max(x); if (!is.finite(m)) return(m); m + log(sum(exp(x - m))) }
l0 <- function(y, v, t2) sum(dnorm(y, 0, sqrt(v + t2), log = TRUE))
lC <- function(y, v, t2) { w <- 1 / (v + t2); r <- which.max(w); yr <- y[r]; A <- sum(w) + 1 / S0^2
  d <- (sum(w * (y - yr)) + (0 - yr) / S0^2) / A; sd <- sqrt(v + t2)
  q <- sum((((y - yr) - d) / sd)^2) + (((0 - yr) - d) / S0)^2
  c(l = -sum(log(sd)) - 0.5 * length(y) * log(2 * pi) - 0.5 * log(S0^2 * A) - 0.5 * q, m = yr + d) }
lprior_tau <- function(tau) log(2) + dnorm(tau, 0, TAUSD, log = TRUE)
int_tau <- function(g, sei, rel = 1e-12) {
  h <- function(u) vapply(u, function(x) g(exp(x)) + x, 0)
  u0 <- log(min(sei, 1e-6)) - 40; u1 <- log(10 * TAUSD) + 3
  ug <- seq(u0, u1, length.out = 1201); hg <- h(ug)
  if (all(!is.finite(hg))) return(-Inf)
  j <- which.max(hg); M <- hg[j]; md <- ug[j]
  o <- optimize(h, ug[c(max(1, j - 1), min(length(ug), j + 1))], maximum = TRUE, tol = 1e-12)
  if (is.finite(o$objective) && o$objective > M) { M <- o$objective; md <- o$maximum }
  f <- function(u) exp(h(u) - M)
  ## a posterior narrower than these cuts (e.g. the 'far' case) also gets cuts in units of its own width,
  ## estimated from the curvature of h at the mode, so integrate() is never asked to find a needle in a unit interval
  cv <- (h(md + 1e-3) - 2 * M + h(md - 1e-3)) / 1e-6
  wcut <- if (is.finite(cv) && cv < 0) md + outer(c(-1, 1), c(0.25, 0.5, 1, 2, 4, 8, 16, 32) / sqrt(-cv)) else NULL
  br <- sort(unique(c(-Inf, seq(u0, u1, by = 1), md + c(-0.3, -0.1, -0.03, -0.01, 0, 0.01, 0.03, 0.1, 0.3), as.vector(wcut), Inf)))
  s <- 0; for (i in seq_len(length(br) - 1))
    s <- s + integrate(f, br[i], br[i + 1], rel.tol = rel, abs.tol = 0, subdivisions = 5000L)$value
  M + log(s) }
## Posterior mean of a function mfun(tau) under exp(g): a SIGNED integral of mfun(e^u) exp(h(u) - M) over the same
## cuts, divided by the normaliser. (Splitting E[mu] into log-scale positive and negative parts gives -Inf regions
## when the conditional mean changes sign, which integrate() reported as divergent for symmetric data.)
mean_tau <- function(g, mfun, sei, rel = 1e-12) {
  h <- function(u) vapply(u, function(x) g(exp(x)) + x, 0)
  u0 <- log(min(sei, 1e-6)) - 40; u1 <- log(10 * TAUSD) + 3
  ug <- seq(u0, u1, length.out = 1201); hg <- h(ug)
  j <- which.max(hg); M <- hg[j]; md <- ug[j]
  o <- optimize(h, ug[c(max(1, j - 1), min(length(ug), j + 1))], maximum = TRUE, tol = 1e-12)
  if (is.finite(o$objective) && o$objective > M) { M <- o$objective; md <- o$maximum }
  cv <- (h(md + 1e-3) - 2 * M + h(md - 1e-3)) / 1e-6
  wcut <- if (is.finite(cv) && cv < 0) md + outer(c(-1, 1), c(0.25, 0.5, 1, 2, 4, 8, 16, 32) / sqrt(-cv)) else NULL
  br <- sort(unique(c(-Inf, seq(u0, u1, by = 1), md + c(-0.3, -0.1, -0.03, -0.01, 0, 0.01, 0.03, 0.1, 0.3), as.vector(wcut), Inf)))
  num <- 0; den <- 0
  for (i in seq_len(length(br) - 1)) {
    den <- den + integrate(function(u) exp(h(u) - M), br[i], br[i + 1], rel.tol = rel, abs.tol = 0, subdivisions = 5000L)$value
    num <- num + integrate(function(u) vapply(u, function(x) mfun(exp(x)), 0) * exp(h(u) - M), br[i], br[i + 1],
                           rel.tol = rel, abs.tol = 1e-13, subdivisions = 5000L)$value }   # a mean near 0 cannot meet a relative tolerance
  num / den }
one <- function(yi, sei) {
  v <- sei^2
  lml <- c(H0FE = l0(yi, v, 0), H1FE = lC(yi, v, 0)[["l"]],
           H0RE = int_tau(function(t) l0(yi, v, t^2) + lprior_tau(t), sei),
           H1RE = int_tau(function(t) lC(yi, v, t^2)[["l"]] + lprior_tau(t), sei))
  mH1RE <- mean_tau(function(t) lC(yi, v, t^2)[["l"]] + lprior_tau(t), function(t) lC(yi, v, t^2)[["m"]], sei)
  lp <- lml + log(0.25); post <- exp(lp - lse(lp))
  list(yi = yi, sei = sei, logMarginal = as.list(lml),
       logBfEffect = lse(lml[c("H1FE", "H1RE")]) - lse(lml[c("H0FE", "H0RE")]),
       logBfHetero = lse(lml[c("H0RE", "H1RE")]) - lse(lml[c("H0FE", "H1FE")]),
       muH1RE = mH1RE, muMA = post[["H1FE"]] * lC(yi, v, 0)[["m"]] + post[["H1RE"]] * mH1RE)
}
cases <- list(
  a11        = list(c(1, 1), rep(2^-30, 2)),          # KNOWN_BUGS A11: H1RE 0.1583051 shown vs 0.1583012
  tiny_1e9   = list(c(0.4, 0.5), c(1e-9, 2e-9)),
  tiny_diff  = list(c(0.1, 0.9), c(1e-8, 1e-8)),      # tiny SEs, real heterogeneity
  mixed      = list(c(0.2, 0.25, 0.6), c(1e-7, 0.1, 0.3)),
  tiny_1e6   = list(c(1, 1, 1), rep(1e-6, 3)),
  ordinary   = list(c(0.2, 0.5, -0.1, 0.35), c(0.1, 0.2, 0.15, 0.12)),
  k1         = list(c(0.3), c(0.2)),
  wide       = list(c(0.5, -0.4), c(2, 3)),
  null_tight = list(c(0, 0), c(1e-5, 1e-5)),
  raw_scale  = list(c(-120, 150, 80, -90, 200, -140, 110, 30), rep(5, 8)),   # review N1: tau mode ~18, beyond 10 x prior scale
  far        = list(c(-1000, 1000), c(1, 1)))   # tau mode ~ sqrt(1000) ~ 32: far beyond 10 x prior scale, R integrates to Inf
out <- lapply(cases, function(c) one(c[[1]], c[[2]]))
cat(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE), "\n")
