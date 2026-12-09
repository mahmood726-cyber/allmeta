## Functions of the base-R reference for estmeansd's qe / bc / mln (see estmeansd-ref.R for the definitions).
## Sourced by estmeansd-ref.R; base R only.

jnum <- function(x) ifelse(is.na(x), "null", sprintf("%.17g", x))
jstr <- function(x) ifelse(is.na(x), "null", paste0("\"", gsub("\"", "\\\\\"", x), "\""))

scenario <- function(s) {
  has <- function(k) !is.null(s[[k]]) && !is.na(s[[k]])
  if (has("min") && has("max") && has("q1") && has("q3")) "S3"
  else if (has("min") && has("max") && !has("q1") && !has("q3")) "S1"
  else if (!has("min") && !has("max") && has("q1") && has("q3")) "S2"
  else NA
}
values <- function(s, sc) switch(sc, S1 = c(s$min, s$median, s$max), S2 = c(s$q1, s$median, s$q3),
                                 S3 = c(s$min, s$q1, s$median, s$q3, s$max))
check <- function(s, sc) {
  if (is.na(sc)) stop("needs min/median/max, q1/median/q3 or all five")
  if (s$n < 3 || s$n > 1e6) stop("n must be between 3 and 1,000,000")
  x <- values(s, sc)
  if (anyNA(x) || is.na(s$n)) stop("a needed value is missing")
  if (is.unsorted(x)) stop("quantiles not in increasing order")
  if (x[1] == x[length(x)]) stop("all quantiles are equal")
  x
}

## ---------------- QE
## Families with a scale parameter are fitted by profiling: for a fixed shape the best scale has a closed form
## (least squares, clamped to its box), and the shape is found by a fine grid on the log scale then optimize() with
## tol 1e-12. The beta family (no scale) is fitted in two dimensions by repeated Nelder-Mead / BFGS from a grid.
prof1 <- function(Sfun, lo, hi) {
  g <- exp(seq(log(lo), log(hi), length.out = 241)); v <- sapply(g, Sfun)
  i <- which.min(v)
  o <- optimize(function(u) Sfun(exp(u)), log(g[c(max(1, i - 1), min(length(g), i + 1))]), tol = 1e-12)
  if (v[i] < o$objective) list(shape = g[i], value = v[i]) else list(shape = exp(o$minimum), value = o$objective)
}
lsq.scale <- function(Q, x, lo, hi) { c0 <- sum(Q * x) / sum(Q * Q); if (!is.finite(c0)) c0 <- lo; min(max(c0, lo), hi) }
SS <- function(q, x) { v <- sum((q - x)^2); if (is.finite(v)) v else 1e300 }
qe <- function(s) {
  sc <- scenario(s); x <- check(s, sc); n <- s$n
  p <- switch(sc, S1 = c(1/n, 0.5, 1 - 1/n), S2 = c(0.25, 0.5, 0.75), S3 = c(1/n, 0.25, 0.5, 0.75, 1 - 1/n))
  z <- qnorm(p); md <- s$median
  fits <- list()
  ## normal: least squares in (mu, sigma), sigma >= 1e-3 (closed form)
  sg <- max(1e-3, sum((z - mean(z)) * (x - mean(x))) / sum((z - mean(z))^2))
  mu <- mean(x) - sg * mean(z)
  fits$normal <- list(par = c(mu, sg), value = sum((mu + sg * z - x)^2))
  if (all(x >= 0)) {
    ## log-normal: q = e^mu e^(sigma z); e^mu unconstrained (> 0), sigma >= 1e-3 (searched up to 50)
    f <- function(sig) { Q <- exp(sig * z); SS(lsq.scale(Q, x, 0, Inf) * Q, x) }
    r <- prof1(f, 1e-3, 50); Q <- exp(r$shape * z)
    fits[["log-normal"]] <- list(par = c(log(lsq.scale(Q, x, 0, Inf)), r$shape), value = r$value)
    ## gamma: q = qgamma(p, a) / rate, 1/rate in [1/40, 1/1e-3]
    f <- function(a) { Q <- qgamma(p, a); SS(lsq.scale(Q, x, 1/40, 1/1e-3) * Q, x) }
    r <- prof1(f, 1e-3, 40); Q <- qgamma(p, r$shape)
    fits$gamma <- list(par = c(r$shape, 1 / lsq.scale(Q, x, 1/40, 1/1e-3)), value = r$value)
    ## Weibull: q = scale * (-log(1-p))^(1/k), scale in [1e-3, 50]
    f <- function(k) { Q <- (-log1p(-p))^(1/k); SS(lsq.scale(Q, x, 1e-3, 50) * Q, x) }
    r <- prof1(f, 1e-3, 50); Q <- (-log1p(-p))^(1/r$shape)
    fits$weibull <- list(par = c(r$shape, lsq.scale(Q, x, 1e-3, 50)), value = r$value)
    if (all(x <= 1)) {
      tr <- function(u) 1e-3 + (40 - 1e-3) / (1 + exp(-u))
      f <- function(u) SS(qbeta(p, tr(u[1]), tr(u[2])), x)
      best <- list(value = Inf)
      for (a in exp(seq(log(0.01), log(39), length.out = 9))) for (b in exp(seq(log(0.01), log(39), length.out = 9))) {
        u <- qlogis((c(a, b) - 1e-3) / (40 - 1e-3)); if (f(u) > 10 * sum((x - md)^2) + 1) next
        for (k in 1:6) {
          o <- optim(u, f, method = "Nelder-Mead", control = list(reltol = 1e-16, maxit = 5000))
          o <- optim(o$par, f, method = "BFGS", control = list(reltol = 1e-16, maxit = 5000))
          if (o$value < best$value) best <- o
          u <- o$par
        }
      }
      fits$beta <- list(par = tr(best$par), value = best$value)
    }
  }
  vals <- sapply(fits, function(f) f$value)
  sel <- names(which.min(vals)); t <- fits[[sel]]$par
  m <- switch(sel, normal = c(t[1], t[2]),
    "log-normal" = c(exp(t[1] + t[2]^2 / 2), exp(t[1] + t[2]^2 / 2) * sqrt(expm1(t[2]^2))),
    gamma = c(t[1] / t[2], sqrt(t[1]) / t[2]),
    weibull = c(t[2] * gamma(1 + 1 / t[1]), t[2] * sqrt(gamma(1 + 2 / t[1]) - gamma(1 + 1 / t[1])^2)),
    beta = c(t[1] / (t[1] + t[2]), sqrt(t[1] * t[2] / ((t[1] + t[2])^2 * (t[1] + t[2] + 1)))))
  list(mean = m[1], sd = m[2], dist = sel, values = vals, par = t)
}

## ---------------- Box-Cox helpers
bct <- function(x, l) if (l == 0) log(x) else expm1(l * log(x)) / l
bcmoments <- function(mu, s, l) {
  if (l < 0.01) { m <- exp(mu + s^2 / 2); return(c(m, m * sqrt(expm1(s^2)))) }
  b <- min(abs(mu + 1 / l) / s, 40)
  inv <- function(z) { y <- 1 + l * (mu + s * z); ifelse(y > 0, exp(log(pmax(y, 1e-300)) / l), 0) }
  mass <- pnorm(b) - pnorm(-b)
  m <- integrate(function(z) inv(z) * dnorm(z), -b, b, rel.tol = 1e-13, subdivisions = 1000)$value / mass
  v <- integrate(function(z) (inv(z) - m)^2 * dnorm(z), -b, b, rel.tol = 1e-13, subdivisions = 1000)$value / mass
  c(m, sqrt(v))
}
luo.wan <- function(sc, n, y) {
  xi <- 2 * qnorm((n - 0.375) / (n + 0.25)); eta <- 2 * qnorm((0.75 * n - 0.125) / (n + 0.25))
  if (sc == "S1") { w <- 4 / (4 + n^0.75); c(w * (y[1] + y[3]) / 2 + (1 - w) * y[2], (y[3] - y[1]) / xi) }
  else if (sc == "S2") { w <- 0.7 + 0.39 / n; c(w * (y[1] + y[3]) / 2 + (1 - w) * y[2], (y[3] - y[1]) / eta) }
  else { w1 <- 2.2 / (2.2 + n^0.75); w2 <- 0.7 - 0.72 / n^0.55
    c(w1 * (y[1] + y[5]) / 2 + w2 * (y[2] + y[4]) / 2 + (1 - w1 - w2) * y[3], ((y[5] - y[1]) / xi + (y[4] - y[2]) / eta) / 2) }
}
bc <- function(s) {
  sc <- scenario(s); x <- check(s, sc)
  if (any(x < 0)) stop("Box-Cox needs non-negative values")
  pairs <- if (sc == "S1") list(c(1, 3)) else if (sc == "S2") list(c(1, 3)) else list(c(1, 5), c(2, 4))
  mi <- if (sc == "S3") 3 else 2
  obj <- function(l) { y <- bct(x, l); v <- sum(sapply(pairs, function(pr) ((y[pr[2]] - y[mi]) / (y[mi] - y[pr[1]]) - 1)^2)); v }
  l <- max(0, optimize(obj, c(-2, 3))$minimum)
  y <- bct(x, l); ls <- luo.wan(sc, s$n, y)
  mo <- bcmoments(ls[1], ls[2], l)
  list(mean = mo[1], sd = mo[2], location = ls[1], scale = ls[2], shape = l)
}

## ---------------- MLN
ranks <- function(sc, n) {
  r <- c(min = 1, q1 = floor(n / 4) + 1, med = floor(n / 2) + 1, q3 = floor(3 * n / 4) + 1, max = n)
  switch(sc, S1 = r[c(1, 3, 5)], S2 = r[c(2, 3, 4)], S3 = r)
}
mln.nll <- function(mu, sg, l, x, r, n) {
  y <- bct(x, l); zz <- (y - mu) / sg
  Fv <- c(0, pnorm(zz), 1); rr <- c(0, r, n + 1)
  gaps <- diff(rr) - 1
  dF <- diff(Fv)
  ll <- sum(dnorm(zz, log = TRUE) - log(sg) + (l - 1) * log(x)) +
    sum(ifelse(gaps > 0, gaps * log(pmax(dF, 0)), 0)) + lgamma(n + 1) - sum(lgamma(gaps + 1))
  if (!is.finite(ll)) 1e300 else -ll
}
mln <- function(s) {
  sc <- scenario(s); x <- check(s, sc); n <- s$n
  if (any(x <= 0)) stop("MLN needs positive values")
  r <- ranks(sc, n)
  if (any(diff(r) <= 0)) stop("n too small: the order-statistic ranks coincide")
  ## profile likelihood: inner (mu, log sigma) by BFGS from the Luo/Wan start, outer lambda by a grid then optimize()
  prof <- function(l) {
    y <- bct(x, l); ls <- luo.wan(sc, n, y)
    f <- function(t) mln.nll(t[1], exp(t[2]), l, x, r, n)
    o <- nlminb(c(ls[1], log(ls[2])), f, control = list(rel.tol = 1e-15, x.tol = 1e-12, eval.max = 2000, iter.max = 1000))
    o2 <- nlminb(o$par, f, control = list(rel.tol = 1e-15, x.tol = 1e-12, eval.max = 2000, iter.max = 1000))
    if (o2$objective < o$objective) o <- o2
    o3 <- optim(o$par, f, method = "Nelder-Mead", control = list(reltol = 1e-16, maxit = 4000,
                parscale = pmax(abs(o$par), 1e-3)))
    if (o3$value < o$objective) list(par = o3$par, value = o3$value) else list(par = o$par, value = o$objective)
  }
  grid <- seq(0, 3, by = 0.1)
  pv <- sapply(grid, function(l) prof(l)$value)
  i <- which.min(pv)
  o <- optimize(function(l) prof(l)$value, grid[c(max(1, i - 1), min(length(grid), i + 1))], tol = 1e-10)
  l <- o$minimum
  if (pv[i] < o$objective) l <- grid[i]   # minimum on the boundary lambda = 0 or 3
  pp <- prof(l)
  mu <- pp$par[1]; sg <- exp(pp$par[2])
  mo <- bcmoments(mu, sg, l)
  list(mean = mo[1], sd = mo[2], location = mu, scale = sg, shape = l, nll = pp$value)
}

