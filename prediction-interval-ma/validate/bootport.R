# SPDX-License-Identifier: GPL-3.0-only
# Ported in part or in full from: pimeta 1.1.4 (GPL-3).
# Not covered by allmeta's MIT licence. Details: NOTICE.
# Pure-R port of the compiled sampler of pimeta 1.1.4 (src/rtau2-cd.cpp, src/pi-boot.cpp, src/cdtable.h).
# The random numbers are R's own (set.seed, runif, rt, rnorm), drawn in the order of the C++ code.
getA <- function(sn) { w <- sn^-2; diag(w, length(w)) - tcrossprod(w)/sum(w) }
pQ <- function(qa, lambda, maxit = 100000, eps = 1e-10, mode = 1) {
  n <- length(lambda); tol <- -200
  if (any(lambda <= 0)) return(list(prob = -7, ifault = -1))
  beta <- mode*min(lambda)
  gam <- 1 - beta/lambda; prod <- prod(beta/lambda); k <- n; theta <- rep(1, n)
  ao <- exp(0.5*log(prod)); if (ao <= 0) return(list(prob = 0, ifault = 1))
  z <- qa/beta
  if (k %% 2 == 0) { i0 <- 2; lans <- -0.5*z; dans <- exp(lans); pans <- 1 - dans }
  else { i0 <- 1; lans <- -0.5*(z + log(z)) - 0.22579135264473; dans <- exp(lans); pans <- pnorm(sqrt(z)) - pnorm(-sqrt(z)) }
  k <- k - 2
  if (k >= i0) for (j in seq(i0, k, by = 2)) { if (lans < tol) { lans <- lans + log(z/j); dans <- exp(lans) } else dans <- dans*z/j; pans <- pans - dans }
  prob <- pans; eps2 <- eps/ao; aoinv <- 1/ao; s <- aoinv - 1
  a <- numeric(maxit); b <- numeric(maxit); flg <- 0; ifault <- 0
  for (m in 1:maxit) {
    theta <- theta*gam; s1 <- 0.5*sum(theta); b[m] <- s1
    if (m > 1) for (i in (m - 1):1) s1 <- s1 + b[i]*a[m - i]
    s1 <- s1/m; a[m] <- s1; k <- k + 2
    if (lans < tol) { lans <- lans + log(z/k); dans <- exp(lans) } else dans <- dans*z/k
    pans <- pans - dans; s <- s - s1; s1 <- pans*s1; prob <- prob + s1
    if (prob < -aoinv) return(list(prob = -3, ifault = 3))
    if (abs(pans*s) < eps2 && abs(s1) < eps2) { flg <- 1; break }
  }
  if (!flg) ifault <- 4
  prob <- ao*prob
  if (prob < 0 || prob > 1) ifault <- ifault + 5 else if (dans < 0) ifault <- ifault + 6
  list(prob = prob, ifault = ifault)
}
fxr <- function(tau2, alpha, qa, sn, A, k, maxit = 100000, eps = 1e-10) {
  z <- sqrt(sn^2 + tau2); Z <- z * A * rep(z, each = k)  # diag(z) A diag(z)
  ev <- eigen(Z, symmetric = TRUE, only.values = TRUE)$values
  lam <- sort(ev)[-1]
  r <- pQ(qa, lam, maxit, eps)
  if (r$ifault < 0 || r$ifault == 2 || r$ifault == 3) return(NaN)
  1 - r$prob - alpha
}
zeroin <- function(f, lower, upper, tol, maxit) {
  a <- lower; b <- upper; fa <- f(a); fb <- f(b); meps <- .Machine$double.eps
  if (fa*fb >= 0) return(list(tau2 = NA_real_, status = 1))
  c <- a; fc <- fa; d <- b - a; e <- d; iter <- 0
  repeat {
    iter <- iter + 1
    if (is.nan(fa) || is.nan(fb)) return(list(tau2 = NA_real_, status = 2))
    if (abs(fc) < abs(fb)) { a <- b; b <- c; c <- a; fa <- fb; fb <- fc; fc <- fa }
    tol1 <- 2*meps*abs(b) + 0.5*tol; xm <- 0.5*(c - b)
    if (abs(xm) <= tol1 || fb == 0) return(list(tau2 = b, status = 0))
    if (abs(e) < tol1 && abs(fa) <= abs(fb)) { d <- xm; e <- d }
    else {
      if (a != c) { q <- fa/fc; r <- fb/fc; s <- fb/fa; p <- s*(2*xm*q*(q - r) - (b - a)*(r - 1)); q <- (q - 1)*(r - 1)*(s - 1) }
      else { s <- fb/fa; p <- 2*xm*s; q <- 1 - s }
      if (p > 0) q <- -q
      p <- abs(p)
      if (2*p < 3*xm*q - abs(tol1*q) && p < abs(0.5*e*q)) { e <- d; d <- p/q } else { d <- xm; e <- d }
    }
    a <- b; fa <- fb
    if (abs(d) > tol1) b <- b + d else b <- b + if (xm < 0) -tol1 else tol1
    fb <- f(b)
    if (fb*(fc/abs(fc)) > 0) { c <- a; fc <- fa; d <- b - a; e <- d }
    if (iter >= maxit) return(list(tau2 = b, status = 3))
  }
}
findRootGrow <- function(u, qa, sn, A, k, lower, mupper, maxit2, tol) {
  f <- function(t) fxr(t, u, qa, sn, A, k)
  lo <- lower; hi <- max(2*lower, 10*(1 + qa/(k - 1)))
  while (hi < mupper) { v <- f(hi); if (!(v < 0)) break; lo <- hi; hi <- hi*100 }
  zeroin(f, lo, min(hi, mupper), tol, maxit2)
}
pchip_end <- function(h0, h1, d0, d1) { d <- ((2*h0 + h1)*d0 - h0*d1)/(h0 + h1); if (d*d0 <= 0) d <- 0 else if (d0*d1 <= 0 && abs(d) > abs(3*d0)) d <- 3*d0; d }
pchip_slopes <- function(x, y) {
  n <- length(x); d <- numeric(n); h <- diff(x); del <- diff(y)/h
  for (k in 2:(n - 1)) if (del[k - 1]*del[k] > 0) { w1 <- 2*h[k] + h[k - 1]; w2 <- h[k] + 2*h[k - 1]; d[k] <- (w1 + w2)/(w1/del[k - 1] + w2/del[k]) } else d[k] <- 0
  d[1] <- pchip_end(h[1], h[2], del[1], del[2]); d[n] <- pchip_end(h[n - 1], h[n - 2], del[n - 1], del[n - 2]); d
}
pchip_eval <- function(x, y, d, u) {
  n <- length(x); j <- sum(x <= u) + 1; j <- min(max(j, 2), n); i <- j - 1
  hh <- x[j] - x[i]; t <- (u - x[i])/hh; t1 <- 1 - t
  (1 + 2*t)*t1^2*y[i] + t*t1^2*hh*d[i] + t^2*(3 - 2*t)*y[j] + t^2*(t - 1)*hh*d[j]
}
rtau2CD_R <- function(n, y, sigma, nodes = 400, table = TRUE, tol = .Machine$double.eps^0.25, upper = 1000, maxit2 = 1000) {
  k <- length(y); p <- runif(n); rnd <- numeric(n)
  s2 <- mean(sigma^2); ss <- sqrt(s2); sn <- sigma/ss; w <- sn^-2; yn <- (y - sum(w*y)/sum(w))/ss
  A <- getA(sn); qa <- max(0, drop(t(yn) %*% A %*% yn))
  if (!(qa > 0)) return(rep(0, n))
  mupper <- max(upper/s2, 1e8, 1e6*qa); tolfine <- min(tol, 1e-10)
  zeroval <- fxr(0, 0, qa, sn, A, k)
  px <- ty <- numeric(0); usetable <- table && is.finite(zeroval) && zeroval < 1
  if (usetable) {
    M <- nodes; j <- 1:(M - 1); pn <- zeroval + (1 - zeroval)*(1 - cos(pi*j/M))*0.5
    for (jj in seq_along(pn)) {
      r <- findRootGrow(pn[jj], qa, sn, A, k, 0, mupper, maxit2, tolfine)
      if (r$status != 0 || !is.finite(r$tau2)) break
      xj <- -log1p(-pn[jj]); if (length(px) && !(xj > px[length(px)])) break
      t <- r$tau2; if (length(ty) && log(t + 1) < ty[length(ty)]) t <- exp(ty[length(ty)]) - 1
      px <- c(px, xj); ty <- c(ty, log(t + 1))
    }
    if (length(px) < 4) usetable <- FALSE else dy <- pchip_slopes(px, ty)
  }
  plo <- if (usetable) -expm1(-px[1]) else 0; phi <- if (usetable) -expm1(-px[length(px)]) else -1
  tolx <- if (usetable) tolfine else tol
  for (i in 1:n) {
    u <- p[i]
    if (zeroval >= u) rnd[i] <- 0
    else if (usetable && u >= plo && u <= phi) rnd[i] <- s2*max(0, exp(pchip_eval(px, ty, dy, -log1p(-u))) - 1)
    else { r <- findRootGrow(u, qa, sn, A, k, 0, mupper, maxit2, tolx); rnd[i] <- if (r$status == 1) Inf else if (r$status == 2) NA else s2*r$tau2 }
  }
  rnd
}
bootPI_R <- function(rnd, y, sigma, alpha) {
  k <- length(y); n <- length(rnd)
  w <- sigma^-2; s1 <- sum(w); s2 <- sum(sigma^-4)
  W <- 1/outer(rnd, sigma^2, "+"); wrs <- rowSums(W); mB <- rowSums(sweep(W, 2, y, "*"))/wrs
  vB <- rowSums(W*(matrix(y, n, k, byrow = TRUE) - mB)^2)/(k - 1)/wrs
  rt_ <- rt(n, k - 1); rn_ <- rnorm(n)
  dpt <- mB + rn_*sqrt(rnd) - rt_*sqrt(vB); dpn <- mB - rt_*sqrt(vB)
  qq <- function(x, p) { s <- sort(x); idx <- (n - 1)*p; lo <- floor(idx); hi <- ceiling(idx); h <- idx - lo; if (idx > lo) (1 - h)*s[lo + 1] + h*s[hi + 1] else s[lo + 1] }
  list(lpi = qq(dpt, alpha/2), upi = qq(dpt, 1 - alpha/2), lci = qq(dpn, alpha/2), uci = qq(dpn, 1 - alpha/2))
}
pima_boot_R <- function(y, se, alpha = 0.05, B = 2000, seed = 1, sampling = "table") {
  set.seed(seed)
  rnd <- rtau2CD_R(B, y, se, table = sampling == "table")
  ru <- rnd; ru[is.infinite(ru)] <- 1e200; ru <- ru[!is.na(ru)]
  res <- bootPI_R(ru, y, se, alpha)
  c(res, list(rnd = rnd, tau2h = tau2h_dl(y, se)$tau2h))
}
