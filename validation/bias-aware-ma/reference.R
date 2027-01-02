# Independent base-R reference for shared/bias-aware-ma.js (arXiv:2610.32183, Theorems 1, 2, 4, 5, 6).
# Uses only base R (pnorm, qnorm, pchisq with ncp, uniroot, MASS::ginv) and brute-force enumeration of all sign vectors.
# Run in webR (see README.md). Writes reference.json next to this script when run with outfile set, else prints.
zeta <- 0.05
signs <- function(J) { n <- 2^J; m <- matrix(0, n, J); for (j in 1:J) m[, j] <- ifelse(bitwAnd(0:(n - 1), 2^(j - 1)) > 0, 1, -1); m }
fq <- function(x, z) uniroot(function(L) pnorm(L - x) - pnorm(-L - x) - (1 - z), c(0, abs(x) + 12), tol = 1e-14)$root
pairwise <- function(y, se, z = zeta) {
  J <- length(y); w <- 1 / se^2; sw <- sum(w); lam <- w / sw
  est <- sum(lam * y); sefe <- sqrt(1 / sw); t <- est / sefe
  Q <- sum(w * (y - est)^2); df <- J - 1
  tau2 <- max(0, (Q - df) / (sw - sum(w^2) / sw))
  S <- signs(J); lamb <- min((S %*% lam)^2)
  ncp1 <- J * (1 - lamb)
  pQ <- function(b) 1 - pchisq(Q, df, ncp = ncp1 * b^2)
  ps <- function(b) pnorm(abs(t) - sqrt(J) * b) - pnorm(-abs(t) - sqrt(J) * b) - (1 - z)
  bmax <- if (abs(t) <= qnorm(1 - z / 2)) 0 else uniroot(function(b) -ps(b) , c(0, abs(t) / sqrt(J) + 5), tol = 1e-14)$root
  # ps is the coverage-type expression: p-value of (7) is 1 - pnorm(|t| - sqrt(J) b) + pnorm(-|t| - sqrt(J) b)
  pv <- function(b) 1 - pnorm(abs(t) - sqrt(J) * b) + pnorm(-abs(t) - sqrt(J) * b)
  bmax <- if (abs(t) <= qnorm(1 - z / 2)) 0 else uniroot(function(b) pv(b) - z, c(0, abs(t) / sqrt(J) + 5), tol = 1e-14)$root
  bmin <- if (pQ(0) >= z) 0 else uniroot(function(b) pQ(b) - z, c(0, 50), tol = 1e-14)$root
  L <- fq(sqrt(J) * bmin, z)
  list(J = J, est = est, se = sefe, t = t, Q = Q, df = df, pQ0 = pQ(0), tau2 = tau2, minSq = lamb,
       bmax = bmax, bmaxApprox = abs(t) / sqrt(J), bmin = bmin, bminApprox = sqrt(tau2) / (sqrt(J) * sefe),
       optLo = est - sefe * L, optHi = est + sefe * L, optP = pv(bmin),
       ci1 = est - sefe * fq(sqrt(J) * 1, z), ci1hi = est + sefe * fq(sqrt(J) * 1, z), pQ1 = pQ(1), pQ_half = pQ(0.5))
}
network <- function(tr1, tr2, y, se, K, z = zeta) {
  J <- length(y); C <- matrix(0, J, K); for (j in 1:J) { C[j, tr2[j]] <- 1; C[j, tr1[j]] <- -1 }
  w <- 1 / se^2; W <- diag(w, J)
  A <- t(C) %*% W %*% C; Sig <- MASS::ginv(A)
  mu <- as.vector(Sig %*% t(C) %*% W %*% y)
  res <- y - as.vector(C %*% mu); Q <- sum(w * res^2); dfq <- J - K + 1
  H <- W %*% C %*% Sig %*% t(C) %*% W
  tau2 <- if (dfq > 0) max(0, (Q - dfq) / sum(diag(W - H))) else NA
  D <- diag(sqrt(diag(C %*% Sig %*% t(C))), J)
  S <- signs(J)
  mq <- function(M) max(rowSums((S %*% M) * S))
  Mq <- D %*% (W - H) %*% D; Mg <- D %*% H %*% D
  ncpQ <- J / (K - 1) * mq(Mq); sup2 <- mq(Mg) / (K - 1)
  pQ <- function(b) 1 - pchisq(Q, dfq, ncp = ncpQ * b^2)
  bmin <- if (dfq <= 0) NA else if (pQ(0) >= z) 0 else uniroot(function(b) pQ(b) - z, c(0, 50), tol = 1e-14)$root
  Tg <- as.numeric(t(mu) %*% A %*% mu)
  pG <- function(b) 1 - pchisq(Tg, K - 1, ncp = J * b^2 * sup2)
  bG <- if (pG(0) >= z) 0 else uniroot(function(b) pG(b) - z, c(0, 50), tol = 1e-14)$root
  cs <- list()
  for (i in 1:(K - 1)) for (j in (i + 1):K) {
    d <- rep(0, K); d[j] <- 1; d[i] <- -1
    sed <- sqrt(as.numeric(t(d) %*% Sig %*% d)); est <- sum(d * mu); t <- est / sed
    a <- as.vector(W %*% C %*% Sig %*% d)
    kap <- sum(abs(a) * sqrt(diag(C %*% Sig %*% t(C)))) / (sqrt(K - 1) * sed)
    sc <- sqrt(J) * kap
    pv <- function(b) 1 - pnorm(abs(t) - sc * b) + pnorm(-abs(t) - sc * b)
    bm <- if (abs(t) <= qnorm(1 - z / 2)) 0 else uniroot(function(b) pv(b) - z, c(0, abs(t) / sc + 5), tol = 1e-14)$root
    Lc <- fq(sc * 0.5, z)
    cs[[length(cs) + 1]] <- list(i = i - 1, j = j - 1, est = est, se = sed, kappa = kap, bmax = bm, bmaxApprox = abs(t) / sc, lo_b05 = est - sed * Lc, hi_b05 = est + sed * Lc)
  }
  list(J = J, K = K, mu = mu, Q = Q, df = dfq, tau2 = tau2, ncpQ = ncpQ, bmin = bmin, T = Tg, sup2 = sup2, bG = bG, pG0 = pG(0), contrasts = cs)
}
# ---- serializer -------------------------------------------------------------------------------------------------
js <- function(x) {
  if (is.list(x)) {
    if (!is.null(names(x))) paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")
    else paste0("[", paste(sapply(x, js), collapse = ","), "]")
  } else if (length(x) == 1 && is.na(x)) "null"
  else if (length(x) == 1) sprintf("%.15g", x)
  else paste0("[", paste(sprintf("%.15g", x), collapse = ","), "]")
}
sets <- list(
  ex8 = list(y = c(-0.3, -0.5, -0.1, -0.7, -0.4, 0.1, -0.6, -0.35), se = c(0.1, 0.15, 0.2, 0.12, 0.18, 0.25, 0.14, 0.11)),
  ex8flip = list(y = -c(-0.3, -0.5, -0.1, -0.7, -0.4, 0.1, -0.6, -0.35), se = c(0.1, 0.15, 0.2, 0.12, 0.18, 0.25, 0.14, 0.11)),
  two = list(y = c(0.2, 0.9), se = c(0.1, 0.25)),
  homog = list(y = c(0.30, 0.28, 0.33, 0.31, 0.29), se = c(0.05, 0.06, 0.07, 0.05, 0.08)),
  null6 = list(y = c(0.2, -0.3, 0.1, 0.4, -0.2, 0.05), se = c(0.3, 0.25, 0.35, 0.4, 0.3, 0.28)),
  het12 = list(y = c(-0.9, -0.2, -1.1, 0.3, -0.6, -0.05, -0.8, -1.4, 0.1, -0.5, -0.7, -0.3), se = c(0.2, 0.3, 0.25, 0.35, 0.15, 0.4, 0.22, 0.3, 0.5, 0.18, 0.27, 0.33)),
  equal5 = list(y = c(0.4, 0.5, 0.6, 0.3, 0.45), se = rep(0.1, 5))
)
out <- list(pairwise = lapply(sets, function(s) c(list(y_in = s$y, se_in = s$se), pairwise(s$y, s$se))))
nets <- list(
  # 4 treatments (0..3 -> 1..4), 8 independent two-arm comparisons with several loops
  n4 = list(t1 = c(1, 1, 2, 1, 3, 2, 3, 1), t2 = c(2, 3, 3, 4, 4, 4, 2, 2), y = c(-0.3, -0.5, -0.15, -0.8, -0.25, -0.45, 0.05, -0.2), se = c(0.12, 0.2, 0.15, 0.25, 0.18, 0.22, 0.3, 0.1), K = 4),
  # indirect-only: A-0 and B-0, no direct A-B (Remark 9): treatments 1=0,2=A,3=B
  star3 = list(t1 = c(1, 1, 1, 1, 1), t2 = c(2, 2, 3, 3, 3), y = c(-0.4, -0.55, -0.1, -0.25, -0.05), se = c(0.15, 0.2, 0.12, 0.18, 0.22), K = 3),
  # heterogeneous: loop A-B-C strongly inconsistent so Q is large
  n4het = list(t1 = c(1, 1, 2, 1, 3, 2, 3, 1), t2 = c(2, 3, 3, 4, 4, 4, 2, 2), y = c(-0.9, -0.2, 0.6, -0.8, -0.05, -1.1, 0.5, -0.2), se = c(0.12, 0.2, 0.15, 0.25, 0.18, 0.22, 0.3, 0.1), K = 4),
  # reference change: same data as n4 with treatments relabelled (4 becomes the reference)
  n4rel = list(t1 = c(4, 4, 1, 4, 2, 1, 2, 4), t2 = c(1, 2, 2, 3, 3, 3, 1, 1), y = c(-0.3, -0.5, -0.15, -0.8, -0.25, -0.45, 0.05, -0.2), se = c(0.12, 0.2, 0.15, 0.25, 0.18, 0.22, 0.3, 0.1), K = 4)
)
out$network <- lapply(nets, function(s) c(list(t1 = s$t1, t2 = s$t2, y_in = s$y, se_in = s$se), network(s$t1, s$t2, s$y, s$se, s$K)))
cat("BEGIN_JSON\n", js(out), "\nEND_JSON\n", sep = "")
