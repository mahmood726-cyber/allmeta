# Independent REML oracle for the bivariate (Reitsma) model, base R only.
# y_i = (logit TPR, logit FPR), S_i = within-study covariance (delta method, as mada), Psi = L L' with L = [[l11,0],[l21,l22]].
# REML profile log-likelihood (constants dropped; the same function evaluates every candidate Psi, so differences are exact):
#   -0.5 * ( sum log|S_i + Psi| + log|sum (S_i + Psi)^-1| + sum r_i' (S_i + Psi)^-1 r_i ),  r_i = y_i - beta, beta = GLS.
prep <- function(d, corr = 0.5) {
  anyZero <- any(d$TP == 0 | d$FP == 0 | d$FN == 0 | d$TN == 0)
  c0 <- if (anyZero) corr else 0
  tp <- d$TP + c0; fp <- d$FP + c0; fn <- d$FN + c0; tn <- d$TN + c0
  sens <- tp / (tp + fn); fpr <- fp / (fp + tn)
  list(y = cbind(qlogis(sens), qlogis(fpr)),
       S = lapply(seq_along(sens), function(i) diag(c(sens[i] * (1 - sens[i]) / (tp[i] + fn[i]) * (1 / sens[i] + 1 / (1 - sens[i]))^2,
                                                        fpr[i] * (1 - fpr[i]) / (fp[i] + tn[i]) * (1 / fpr[i] + 1 / (1 - fpr[i]))^2))))
}
reml_ll <- function(Psi, P) {
  k <- nrow(P$y); A <- matrix(0, 2, 2); b <- c(0, 0); ld <- 0; Vi <- vector("list", k)
  for (i in 1:k) { V <- P$S[[i]] + Psi; dv <- V[1, 1] * V[2, 2] - V[1, 2]^2
    if (!(dv > 0) || !(V[1, 1] > 0)) return(-1e300)
    W <- matrix(c(V[2, 2], -V[1, 2], -V[1, 2], V[1, 1]), 2) / dv; Vi[[i]] <- W; ld <- ld + log(dv); A <- A + W; b <- b + W %*% P$y[i, ] }
  beta <- solve(A, b); q <- 0
  for (i in 1:k) { r <- P$y[i, ] - beta; q <- q + sum(r * (Vi[[i]] %*% r)) }
  -0.5 * (ld + log(det(A)) + q)
}
psi_of <- function(p) { L <- matrix(c(p[1], p[2], 0, p[3]), 2, byrow = TRUE); L %*% t(L) }
ll_par <- function(p, P) reml_ll(psi_of(p), P)
oracle <- function(P, nstart = 30, seed = 1) {
  set.seed(seed); best <- -Inf; bp <- NULL
  starts <- list(c(0.001, 0, 0.001), c(0.5, 0, 0.5), c(1, 0.5, 1), c(0.05, 0, 0.05))
  for (s in seq_len(nstart)) starts[[length(starts) + 1]] <- c(exp(rnorm(1, -1, 1.2)), rnorm(1, 0, 0.8), exp(rnorm(1, -1, 1.2)))
  for (st in starts) {
    o <- try(optim(st, function(p) -ll_par(p, P), method = "Nelder-Mead", control = list(maxit = 4000, reltol = 1e-14)), silent = TRUE)
    if (inherits(o, "try-error")) next
    o2 <- try(optim(o$par, function(p) -ll_par(p, P), method = "BFGS", control = list(maxit = 2000, reltol = 1e-15)), silent = TRUE)
    if (!inherits(o2, "try-error") && o2$value < o$value) o <- o2
    if (-o$value > best) { best <- -o$value; bp <- o$par }
  }
  list(ll = best, Psi = psi_of(bp))
}
