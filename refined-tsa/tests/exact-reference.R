# Data-free integration reference from draft #801. No corpus data or package downloads.
# ---------------------------------------------------------------- independent exact reference (R)
jt_pts <- function(mu, lo, hi, r) {
  j <- 1:(6 * r - 1)
  x <- ifelse(j < r, mu - 3 - 4 * log(r / j), ifelse(j <= 5 * r, mu - 3 + 3 * (j - r) / (2 * r), mu + 3 + 4 * log(r / (6 * r - j))))
  x <- x[x > lo & x < hi]
  c(if (is.finite(lo)) lo, x, if (is.finite(hi)) hi)
}
simpson <- function(pts) {
  if (length(pts) < 2) return(list(z = numeric(0), w = numeric(0)))
  m <- 2 * length(pts) - 1; z <- numeric(m); z[seq(1, m, 2)] <- pts
  z[seq(2, m - 1, 2)] <- (pts[-length(pts)] + pts[-1]) / 2
  w <- numeric(m)
  for (k in seq(1, m - 2, 2)) { h <- (z[k + 2] - z[k]) / 6; w[k] <- w[k] + h; w[k + 1] <- w[k + 1] + 4 * h; w[k + 2] <- w[k + 2] + h }
  list(z = z, w = w)
}
grid_u <- function(mu, ivs, r) {
  z <- numeric(0); w <- numeric(0)
  for (iv in ivs) { g <- simpson(jt_pts(mu, iv[1], iv[2], r)); z <- c(z, g$z); w <- c(w, g$w) }
  list(z = z, w = w)
}
RREF <- 96
st_start <- function(I1, th, ivs) { mu <- th * sqrt(I1); g <- grid_u(mu, ivs, RREF); list(z = g$z, w = g$w, h = dnorm(g$z - mu), I = I1) }
st_cross <- function(s, Ik, cc, th, upper = TRUE) {
  if (is.null(s)) { mu <- th * sqrt(Ik); return(pnorm(cc - mu, lower.tail = !upper)) }
  if (is.infinite(cc)) { m <- sum(s$w * s$h); return(if (upper == (cc < 0)) m else 0) }
  d <- Ik - s$I; x <- (cc * sqrt(Ik) - s$z * sqrt(s$I) - th * d) / sqrt(d)
  sum(s$w * s$h * pnorm(x, lower.tail = !upper))
}
st_adv <- function(s, Ik, th, ivs) {
  if (is.null(s)) return(st_start(Ik, th, ivs))
  d <- Ik - s$I; g <- grid_u(th * sqrt(Ik), ivs, RREF)
  K <- outer(g$z * sqrt(Ik) - th * d, s$z * sqrt(s$I), "-") / sqrt(d)
  h <- as.numeric(dnorm(K) %*% (s$w * s$h)) * sqrt(Ik) / sqrt(d)
  list(z = g$z, w = g$w, h = h, I = Ik)
}
region <- function(side, b, l) {
  if (side == 1) return(list(c(if (!is.null(l) && is.finite(l)) l else -Inf, b)))
  if (!is.null(l) && is.finite(l) && l > 0) return(if (l < b) list(c(-b, -l), c(l, b)) else list())
  list(c(-b, b))
}
ref_root <- function(f, lo, hi) { u <- uniroot(f, c(lo, hi), tol = 1e-14, maxiter = 2000); u$root }
ref_eff <- function(I, inc, side, fut = NULL) {
  K <- length(I); b <- numeric(K); s <- NULL
  for (k in 1:K) {
    if (!(inc[k] > 0)) b[k] <- Inf
    else if (k == 1) b[k] <- qnorm(inc[k], lower.tail = FALSE)
    else b[k] <- ref_root(function(cc) st_cross(s, I[k], cc, 0, TRUE) - inc[k], -10, 40)
    if (k < K) s <- st_adv(s, I[k], 0, region(side, b[k], if (is.null(fut)) NULL else fut[k]))
  }
  b
}
ref_beta <- function(I, tau, eff, beta, theta, rm, es = "esOF") {
  K <- length(I); cum <- sapply(seq_len(K), function(i) if (i <= rm) 0 else spend(es, beta, tau[i]))
  za <- numeric(K); s <- NULL
  for (k in 1:K) {
    inc <- if (k == 1) cum[1] else cum[k] - cum[k - 1]
    if (!(inc > 1e-15)) za[k] <- -Inf
    else if (k == 1) za[k] <- theta * sqrt(I[k]) + qnorm(inc)
    else za[k] <- tryCatch(ref_root(function(cc) st_cross(s, I[k], cc, theta, FALSE) - inc, -40, 40), error = function(e) eff[k])
    if (k < K) s <- st_adv(s, I[k], theta, list(c(if (is.finite(za[k])) za[k] else -Inf, eff[k])))
  }
  za
}
spend <- function(es, a, t) { t <- pmin(pmax(t, 0), 1); if (t <= 0) return(0); if (es == "esOF") 2 * pnorm(qnorm(1 - a / 2) / sqrt(t), lower.tail = FALSE) else a * log(1 + (exp(1) - 1) * t) }
side_spend <- function(es, alpha, t, side, conv) if (side == 1) spend(es, alpha, t) else if (conv == "per-side") spend(es, alpha / 2, t) else spend(es, alpha, t) / 2
ref_design <- function(timing, alpha, beta, side, futility, es_alpha, es_beta, conv = "per-side") {
  if (max(timing) < 1) timing <- c(timing, 1)
  K <- length(timing)
  cum <- sapply(timing, function(t) side_spend(es_alpha, alpha, t, side, conv)); inc <- pmax(0, diff(c(0, cum)))
  delta <- abs(qnorm(alpha / side) + qnorm(beta))
  b <- ref_eff(timing, inc, side)
  pw <- function(R, bb, ll, bind) { I <- timing * R; s <- NULL; p <- 0
    for (k in 1:K) { p <- p + st_cross(s, I[k], bb[k], delta, TRUE); if (k < K) s <- st_adv(s, I[k], delta, region(side, bb[k], if (bind) ll[k] else NULL)) }; p }
  if (futility == "none") return(list(upper = b, root = ref_root(function(R) pw(R, b, NULL, FALSE) - (1 - beta), 0.2, 20), fut = NULL))
  fd <- function(bb) {
    g <- function(rm) function(R) bb[K] - ref_beta(timing * R, timing, bb, beta, delta, rm, es_beta)[K]
    scan <- function(gf) { xs <- seq(0.9, 3, by = 0.05); v <- sapply(xs, gf); i <- which(diff(sign(v)) != 0)[1]; if (is.na(i)) NA else ref_root(gf, xs[i], xs[i + 1]) }
    R <- scan(g(0)); za <- ref_beta(timing * R, timing, bb, beta, delta, 0, es_beta); rm <- 0
    if (side == 2) { rm <- sum(za < 0); if (rm > 0) { R <- scan(g(rm)); za <- ref_beta(timing * R, timing, bb, beta, delta, rm, es_beta) } }
    list(R = R, za = za)
  }
  f <- fd(b)
  if (futility == "binding") {
    for (it in 1:100) {
      lb <- ifelse(is.finite(f$za), f$za, NA)
      bn <- ref_eff(timing, inc, side, lb); fn <- fd(bn)
      dd <- max(abs(fn$R - f$R), abs(bn[is.finite(bn) & is.finite(b)] - b[is.finite(bn) & is.finite(b)]))
      b <- bn; f <- fn; if (dd < 1e-10) break
    }
  }
  list(upper = b, root = f$R, fut = ifelse(is.finite(f$za), f$za, NA))
}
# mvtnorm (Miwa) check of per-look upper crossing probabilities for efficacy-only designs, first looks only
mvt_cross <- function(I, b, side, kmax = 6) {
  K <- min(length(I), kmax); out <- numeric(K)
  for (k in 1:K) {
    if (!is.finite(b[k])) { out[k] <- 0; next }
    if (k == 1) { out[k] <- pnorm(b[1], lower.tail = FALSE); next }
    S <- outer(I[1:k], I[1:k], function(a, c) sqrt(pmin(a, c) / pmax(a, c)))
    lo <- if (side == 2) c(-b[seq_len(k - 1)], b[k]) else c(rep(-Inf, k - 1), b[k])
    hi <- c(b[seq_len(k - 1)], Inf)
    out[k] <- as.numeric(pmvnorm(lower = lo, upper = hi, corr = S, algorithm = Miwa(steps = 4096)))
  }
  out
}

