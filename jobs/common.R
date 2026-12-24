# Shared helpers: independent exact group-sequential oracle (Brownian-motion recursion,
# 5-point Gauss-Legendre panels sized to the increment SD) and mvtnorm cross-check.
options(width = 200, digits = 10, warn = 1)
say <- function(...) cat(sprintf(...), "\n", sep = "")
blk <- function(id, expr) {
  cat("\n### ", id, "\n", sep = "")
  invisible(tryCatch(withCallingHandlers(expr,
    warning = function(w) { cat("  [warning] ", conditionMessage(w), "\n", sep = ""); invokeRestart("muffleWarning") }),
    error = function(e) { cat("  [ERROR] ", conditionMessage(e), "\n", sep = ""); NULL }))
}
try1 <- function(expr) tryCatch(withCallingHandlers(expr, warning = function(w) { cat("  [warning] ", conditionMessage(w), "\n", sep = ""); invokeRestart("muffleWarning") }),
  error = function(e) { cat("  [ERROR] ", conditionMessage(e), "\n", sep = ""); NULL })
.glx <- c(-0.9061798459386640, -0.5384693101056831, 0, 0.5384693101056831, 0.9061798459386640)
.glw <- c(0.2369268850561891, 0.4786286704993665, 0.5688888888888889, 0.4786286704993665, 0.2369268850561891)
.mkgrid <- function(lo, hi, w) {
  n <- max(1L, as.integer(ceiling((hi - lo) / w))); e <- seq(lo, hi, length.out = n + 1L)
  mid <- (e[-1] + e[-(n + 1L)]) / 2; hw <- (e[2] - e[1]) / 2
  list(x = as.vector(t(outer(mid, .glx * hw, "+"))), w = rep(.glw * hw, n))
}
# t: information (any scale, increasing); b upper Z bounds; a lower Z bounds; theta drift per unit sqrt(information)
# Z_k ~ N(theta*sqrt(t_k), 1). Returns per-look upper and lower first-crossing probabilities.
exact_gs <- function(t, b, a = rep(-Inf, length(t)), theta = 0, dens = 4, span = 9) {
  K <- length(t); up <- lo <- numeric(K); rt <- sqrt(t)
  up[1] <- pnorm(b[1], theta * rt[1], 1, lower.tail = FALSE); lo[1] <- pnorm(a[1], theta * rt[1], 1)
  if (K == 1) return(list(up = up, lo = lo))
  d <- diff(t); sdv <- sqrt(d)
  L <- function(k) max(a[k] * rt[k], theta * t[k] - span * rt[k]); U <- function(k) min(b[k] * rt[k], theta * t[k] + span * rt[k])
  g <- .mkgrid(L(1), U(1), min(rt[1], sdv[1]) / dens); h <- g$w * dnorm(g$x, theta * t[1], rt[1])
  for (k in 2:K) {
    s <- sdv[k - 1]; mu <- g$x + theta * d[k - 1]
    up[k] <- sum(h * pnorm(b[k] * rt[k], mu, s, lower.tail = FALSE)); lo[k] <- sum(h * pnorm(a[k] * rt[k], mu, s))
    if (k < K) {
      if (!(U(k) > L(k))) break
      g2 <- .mkgrid(L(k), U(k), min(s, sdv[k]) / dens); h2 <- numeric(length(g2$x))
      idx <- split(seq_along(g2$x), ceiling(seq_along(g2$x) / max(1, floor(4e6 / length(mu)))))
      for (ix in idx) h2[ix] <- g2$w[ix] * as.vector(dnorm(outer(g2$x[ix], mu, "-"), 0, s) %*% h)
      g <- g2; h <- h2
    }
  }
  list(up = up, lo = lo)
}
# one-sided alpha by mvtnorm (finite bounds only)
mvt_alpha <- function(t, b) {
  fin <- is.finite(b) & b < 19; if (!any(fin)) return(0)
  S <- outer(t, t, function(x, y) sqrt(pmin(x, y) / pmax(x, y)))[fin, fin, drop = FALSE]
  set.seed(42)
  1 - as.numeric(mvtnorm::pmvnorm(upper = b[fin], sigma = S, algorithm = mvtnorm::GenzBretz(maxpts = 2e6, abseps = 1e-7, releps = 0)))
}
ver <- function(p) tryCatch(as.character(packageVersion(p)), error = function(e) "NOT INSTALLED")
