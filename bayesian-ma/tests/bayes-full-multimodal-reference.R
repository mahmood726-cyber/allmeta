# Base-R reference for multimodal marginal posteriors in the "Full Bayesian
# (integrate over tau)" engine (bayesian-ma/bayes-full.js).
#
# Example (Codex review of PR #875): y = 1, 1.2, 0.9, SE 0.1 each,
# mu ~ N(0, 0.3^2) (0.3 is the prior SD), tau ~ half-Cauchy(scale 0.5).
# The marginal posterior of mu is bimodal (a prior-dominated bump near 0.56
# and the data peak near 0.94). Control: the same data with mu ~ N(0, 4^2)
# (unimodal).
#
# Method, independent of the JS engine (which uses a composite Gauss-Legendre
# rule in log tau and golden-section search):
#   * p(tau | y) normalised with stats::integrate();
#   * marginal densities of tau, mu and the predictive theta_new evaluated
#     on a dense grid (each mu / predictive point is its own integrate() over
#     tau), every grid local maximum refined with optimize() on the bracket
#     [x_(i-1), x_(i+1)]; the global mode is the largest;
#   * for mu at level 0.5 (where the highest-density set is a union of two
#     intervals): the HPD set {x : pdf(x) >= c} with mass 0.5 (crossings by
#     uniroot(), c by uniroot() on the mass) and the shortest single interval
#     (optimize() over p of q(p + 0.5) - q(p)).
#
# Run from bayesian-ma/tests:   Rscript bayes-full-multimodal-reference.R
# (cloud: NODE_PATH=~/rh/stub node ~/rh/run.js bayes-full-multimodal-reference.R)
# Writes fixtures/bayes-full-multimodal-reference.json. Base R only.

RT <- 1e-11
y <- c(1, 1.2, 0.9); sigma <- c(0.1, 0.1, 0.1); v <- sigma^2
logprior <- function(t) log(2) + dcauchy(t, 0, 0.5, log = TRUE)

fit_case <- function(m0, s0) {
  A0 <- 1 / s0^2
  cond <- function(t) {
    W <- 1 / outer(t^2, v, "+"); A <- rowSums(W) + A0; B <- as.vector(W %*% y) + m0 * A0
    list(m = B / A, s2 = 1 / A)
  }
  loglik <- function(t) {
    V <- outer(t^2, v, "+"); W <- 1 / V
    A <- rowSums(W); B <- as.vector(W %*% y); Q <- as.vector(W %*% (y^2))
    -0.5 * rowSums(log(2 * pi * V)) - 0.5 * Q - 0.5 * log(2 * pi * s0^2) -
      0.5 * (m0^2 * A0 - (B + m0 * A0)^2 / (A + A0)) + 0.5 * log(2 * pi / (A + A0))
  }
  lp <- function(t) loglik(t) + logprior(t)
  C <- max(lp(seq(0, 5, by = 0.001)))
  br <- c(0, 0.05, 0.2, 0.5, 1, 2, 5, 20, 100, 1e3, 1e5, Inf)
  integ <- function(g) {
    s <- 0
    for (j in seq_len(length(br) - 1)) s <- s + tryCatch(
      integrate(g, br[j], br[j + 1], rel.tol = RT, abs.tol = 0, subdivisions = 2000L)$value,
      error = function(e) integrate(g, br[j], br[j + 1], rel.tol = 1e-9, abs.tol = 1e-300, subdivisions = 4000L)$value)
    s
  }
  Z <- integ(function(t) exp(lp(t) - C))
  dens <- function(t) exp(lp(t) - C) / Z
  mixpdf <- function(vf) function(x) integ(function(t) { cc <- cond(t); dnorm(x, cc$m, sqrt(vf(t, cc))) * dens(t) })
  mixcdf <- function(vf) function(x) integ(function(t) { cc <- cond(t); pnorm((x - cc$m) / sqrt(vf(t, cc))) * dens(t) })
  modes_on_grid <- function(f, xs, logscale = FALSE) {
    fx <- vapply(xs, f, 0)
    n <- length(xs); idx <- c()
    for (i in seq_len(n)) {
      l <- if (i > 1) fx[i - 1] else -Inf; r <- if (i < n) fx[i + 1] else -Inf
      if (fx[i] > l && fx[i] >= r) idx <- c(idx, i)
    }
    out <- c()
    for (i in idx) {
      a <- xs[max(1, i - 1)]; b <- xs[min(n, i + 1)]
      o <- optimize(f, c(a, b), maximum = TRUE, tol = 1e-12)
      out <- c(out, if (o$objective >= fx[i]) o$maximum else xs[i])
    }
    list(modes = out, values = vapply(out, f, 0))
  }
  # tau: grid 0 plus 4000 log-spaced points (1e-6 .. 50), on the log density
  tg <- c(0, exp(seq(log(1e-6), log(50), length.out = 4000)))
  tm <- modes_on_grid(lp, tg)
  # mu and predictive: 1401 points over [-3, 4] (holds all but < 1e-9 of the mass)
  xg <- seq(-3, 4, length.out = 1401)
  mpdf <- mixpdf(function(t, cc) cc$s2); mcdf <- mixcdf(function(t, cc) cc$s2)
  ppdf <- mixpdf(function(t, cc) cc$s2 + t^2)
  mm <- modes_on_grid(mpdf, xg)
  pm <- modes_on_grid(ppdf, xg)
  list(tau = tm, mu = mm, pred = pm, mpdf = mpdf, mcdf = mcdf, xg = xg)
}

hpd_and_shortest <- function(f, level) {
  mpdf <- f$mpdf; mcdf <- f$mcdf
  xs <- seq(-1, 2, length.out = 601); pd <- vapply(xs, mpdf, 0)
  set <- function(c) {
    ins <- pd >= c; iv <- list(); start <- NA
    for (i in seq_along(xs)) {
      if (ins[i] && is.na(start)) start <- uniroot(function(x) mpdf(x) - c, c(xs[i - 1], xs[i]), tol = 1e-13)$root
      if (!ins[i] && !is.na(start)) { iv[[length(iv) + 1]] <- c(start, uniroot(function(x) mpdf(x) - c, c(xs[i - 1], xs[i]), tol = 1e-13)$root); start <- NA }
    }
    iv
  }
  mass <- function(c) sum(vapply(set(c), function(r) mcdf(r[2]) - mcdf(r[1]), 0))
  cs <- uniroot(function(lc) mass(exp(lc)) - level, log(max(pd)) + c(-5, -1e-6), tol = 1e-12)$root
  hpd <- set(exp(cs))
  q <- function(p) uniroot(function(x) mcdf(x) - p, c(-1, 2), tol = 1e-13)$root
  w <- function(p) q(p + level) - q(p)
  # coarse scan in p, then optimize() around the narrowest
  ps <- seq(0.001, 1 - level - 0.001, length.out = 50); ws <- vapply(ps, w, 0); i <- which.min(ws)
  o <- optimize(w, c(ps[max(1, i - 1)], ps[min(length(ps), i + 1)]), tol = 1e-12)
  list(hpd = hpd, single = c(q(o$minimum), q(o$minimum + level)))
}

num <- function(x) if (length(x) == 0) "[]" else paste0("[", paste(format(x, digits = 17), collapse = ", "), "]")
part <- function(name, r) sprintf('"%s": {"modes": %s, "value": %s}', name, num(r$modes), num(r$values))

bim <- fit_case(0, 0.3)
hs <- hpd_and_shortest(bim, 0.5)
ctl <- fit_case(0, 4)
json <- paste0('{\n"description": "base-R dense grid + optimize() local modes (bayes-full-multimodal-reference.R); value = unnormalised log posterior for tau, density for mu and pred",\n',
  '"data": {"y": [1, 1.2, 0.9], "se": [0.1, 0.1, 0.1], "tauPrior": {"type": "halfcauchy", "scale": 0.5}},\n',
  '"bimodal": {"muPrior": {"type": "normal", "mean": 0, "sd": 0.3}, ',
  part("tau", bim$tau), ', ', part("mu", bim$mu), ', ', part("pred", bim$pred), ',\n',
  '  "level50": {"hpd": [', paste(vapply(hs$hpd, num, ""), collapse = ", "), '], "single": ', num(hs$single), '}},\n',
  '"control": {"muPrior": {"type": "normal", "mean": 0, "sd": 4}, ',
  part("tau", ctl$tau), ', ', part("mu", ctl$mu), ', ', part("pred", ctl$pred), '}\n}\n')
# (the cloud webR mount may not list fixtures/: then write beside the script)
out <- if (dir.exists("fixtures")) "fixtures/bayes-full-multimodal-reference.json" else "bayes-full-multimodal-reference.json"
writeLines(json, out)
cat(json)
