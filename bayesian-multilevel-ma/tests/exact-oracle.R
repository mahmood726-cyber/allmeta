# Deterministic (non-Monte-Carlo) reference for the Bayesian three-level model, independent of the app's algebra
# (VALIDATION_PROTOCOL.md Part 2), plus the metafor REML parity values (Part 1).
# Independence from the app: the marginal likelihood is the full multivariate normal N(y; m0 1, s0^2 11' + Sigma)
# evaluated by Cholesky (no Sherman-Morrison, mu not profiled), posterior moments of mu and of mu + u_c come from
# generic Gaussian conditioning on that full covariance, and the 2-D integral uses a fixed tensor Gauss-Legendre panel
# rule (32 panels x 16 nodes per dimension, Golub-Welsch nodes) rather than adaptive Gauss-Kronrod; the same rule at
# 24 x 12 gives the reported grid_error. SD quantiles: bisection on the marginal CDF, integrated inside the cut panel
# through its Legendre expansion. Mixture quantiles: bisection on the exact normal-mixture CDF. (Amendment A3.)
# Usage: Rscript --vanilla exact-oracle.R corpus.json exact-oracle.json [fitKeys]
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) >= 2)
suppressPackageStartupMessages(library(metafor))
corpus <- jsonlite::fromJSON(args[1], simplifyVector = TRUE)$corpus
priors <- list(
  P1 = list(m0 = 0, s0 = 10, type = "halfnormal", scale = 0.5, df = NA),
  P2 = list(m0 = 0, s0 = 10, type = "halfcauchy", scale = 0.5, df = NA),
  P3 = list(m0 = 0, s0 = 1, type = "halft", scale = 1, df = 3),
  P4 = list(m0 = 0, s0 = 10, type = "invgamma", shape = 2, scale = 0.05, df = NA))
plan <- list(c("K","P1"), c("A","P1"), c("B","P1"), c("C","P1"), c("S1","P1"), c("S2","P1"), c("K","P2"), c("A","P2"), c("K","P3"), c("A","P3"), c("K","P4"), c("A","P4"), c("B","P4"), c("C","P4"))
if (length(args) >= 3) plan <- Filter(function(p) paste(p, collapse = "_") %in% strsplit(args[3], "+", fixed = TRUE)[[1]], plan)
lprior <- function(pr, s) { z <- s / pr$scale
  switch(pr$type, halfnormal = dnorm(s, 0, pr$scale, log = TRUE) + log(2), halfcauchy = dcauchy(s, 0, pr$scale, log = TRUE) + log(2),
         halft = dt(z, pr$df, log = TRUE) + log(2) - log(pr$scale),
         invgamma = pr$shape * log(pr$scale) - lgamma(pr$shape) - (pr$shape + 1) * log(s^2) - pr$scale / s^2 + log(2 * s)) }
vtyp <- function(v) { w <- 1 / v; k <- length(v); (k - 1) * sum(w) / (sum(w)^2 - sum(w^2)) }

refFit <- function(rows, pr) {
  y <- rows$y; v <- rows$v; n <- length(y); cl <- factor(rows$cluster, levels = unique(rows$cluster))
  Z <- model.matrix(~ cl - 1); one <- rep(1, n); zc <- Z[, 1]; vt <- vtyp(v)
  core <- function(sb, sw) {
    V <- pr$s0^2 * tcrossprod(one) + sb^2 * tcrossprod(Z) + diag(sw^2 + v, n)
    R <- chol(V); r <- y - pr$m0
    a <- backsolve(R, r, transpose = TRUE)
    ll <- -0.5 * n * log(2 * pi) - sum(log(diag(R))) - 0.5 * sum(a^2)
    cm <- pr$s0^2 * one; cc <- pr$s0^2 * one + sb^2 * zc
    bm <- backsolve(R, cm, transpose = TRUE); bc <- backsolve(R, cc, transpose = TRUE)
    list(ll = ll, mMu = pr$m0 + sum(bm * a), vMu = pr$s0^2 - sum(bm^2),
         mC = pr$m0 + sum(bc * a), vC = pr$s0^2 + sb^2 - sum(bc^2))
  }
  lpost <- function(sb, sw) core(sb, sw)$ll + lprior(pr, sb) + lprior(pr, sw)
  op <- optim(c(log(0.2), log(0.2)), function(p) -lpost(exp(p[1]), exp(p[2])), control = list(reltol = 1e-12, maxit = 5000))
  L0 <- -op$value; mb <- exp(op$par[1]); mw <- exp(op$par[2])
  cb <- max(mb, 0.02); cw <- max(mw, 0.02)
  map <- function(u, c) c * u / (1 - u); jac <- function(u, c) c / (1 - u)^2
  # Tensor Gauss-Legendre panels on the compactified square (u in (0,1) per dimension, P panels x m nodes each).
  # Two resolutions; the fine one is reported and |fine - coarse| is the error estimate.
  glNodes <- function(m) { b <- seq_len(m - 1) / sqrt(4 * seq_len(m - 1)^2 - 1); J <- matrix(0, m, m)
    J[cbind(1:(m - 1), 2:m)] <- b; J[cbind(2:m, 1:(m - 1))] <- b; e <- eigen(J, symmetric = TRUE)
    o <- order(e$values); list(x = e$values[o], w = 2 * e$vectors[1, o]^2) }
  grid1 <- function(P, m) { g <- glNodes(m); u <- c(); w <- c(); pan <- c(); x <- c()
    for (p in 1:P) { a <- (p - 1) / P; b <- p / P; u <- c(u, (a + b) / 2 + (b - a) / 2 * g$x); w <- c(w, (b - a) / 2 * g$w); pan <- c(pan, rep(p, m)); x <- c(x, g$x) }
    list(u = u, w = w, pan = pan, x = x, P = P, m = m, gw = g$w) }
  evalGrid <- function(P, m) {
    G <- grid1(P, m); nu <- length(G$u)
    sbv <- map(G$u, cb); swv <- map(G$u, cw)
    lf <- mMu <- vMu <- mC <- vC <- matrix(NA_real_, nu, nu)
    for (i in 1:nu) for (j in 1:nu) {
      cr <- core(sbv[i], swv[j])
      lf[i, j] <- cr$ll + lprior(pr, sbv[i]) + lprior(pr, swv[j]) - L0
      mMu[i, j] <- cr$mMu; vMu[i, j] <- cr$vMu; mC[i, j] <- cr$mC; vC[i, j] <- cr$vC
    }
    f <- exp(lf) * outer(jac(G$u, cb), jac(G$u, cw))
    f[!is.finite(f)] <- 0
    W <- f * outer(G$w, G$w)
    list(G = G, sb = sbv, sw = swv, f = f, W = W, Z = sum(W), mMu = mMu, vMu = vMu, mC = mC, vC = vC)
  }
  legP <- function(n, x) { P <- matrix(0, length(x), n + 2); P[, 1] <- 1; if (n + 2 >= 2) P[, 2] <- x
    for (k in 2:(n + 1)) P[, k + 1] <- ((2 * k - 1) * x * P[, k] - (k - 1) * P[, k - 1]) / k; P }
  # marginal CDF of the SD on dimension d (1 = sb, 2 = sw) at u-value uq, using the Legendre expansion inside the panel
  sdCdfU <- function(E, d, uq) {
    G <- E$G; g <- if (d == 1) as.numeric(E$f %*% G$w) else as.numeric(t(E$f) %*% G$w)
    P <- G$P; m <- G$m; pq <- min(P, floor(uq * P) + 1); a <- (pq - 1) / P; b <- pq / P
    full <- sum((G$w * g)[G$pan < pq])
    idx <- which(G$pan == pq); xq <- (2 * uq - a - b) / (b - a)
    Pn <- legP(m - 1, G$x[idx]); Pq <- legP(m, xq)
    part <- 0
    for (n in 0:(m - 1)) { cn <- (2 * n + 1) / 2 * sum(G$gw * g[idx] * Pn[, n + 1])
      In <- if (n == 0) xq + 1 else (Pq[, n + 2] - Pq[, n]) / (2 * n + 1); part <- part + cn * In }
    (full + (b - a) / 2 * part) / E$Z
  }
  sdQuant <- function(E, d, p) { lo <- 0; hi <- 1; for (it in 1:200) { mid <- (lo + hi) / 2; if (sdCdfU(E, d, mid) < p) lo <- mid else hi <- mid; if (hi - lo < 1e-14) break }
    u <- (lo + hi) / 2; c0 <- if (d == 1) cb else cw; c0 * u / (1 - u) }
  mixQ <- function(w, m, s, p) { mu <- sum(w * m); sd0 <- sqrt(sum(w * (s^2 + m^2)) - mu^2); lo <- mu - 40 * sd0; hi <- mu + 40 * sd0
    for (it in 1:200) { mid <- (lo + hi) / 2; if (sum(w * pnorm((mid - m) / s)) < p) lo <- mid else hi <- mid; if (hi - lo < 1e-13) break }; (lo + hi) / 2 }
  summarise <- function(E) {
    w <- as.numeric(E$W) / E$Z; keep <- w > 1e-16; w <- w[keep] / sum(w[keep])
    SB <- rep(E$sb, times = length(E$sw))[keep]; SW <- rep(E$sw, each = length(E$sb))[keep]
    mM <- as.numeric(E$mMu)[keep]; sM <- sqrt(as.numeric(E$vMu)[keep]); mCv <- as.numeric(E$mC)[keep]; sCv <- sqrt(as.numeric(E$vC)[keep])
    sNew <- sqrt(sM^2 + SB^2 + SW^2); sOld <- sqrt(sCv^2 + SW^2)
    muMean <- sum(w * mM)
    o <- list(mu_mean = muMean, mu_sd = sqrt(sum(w * (sM^2 + mM^2)) - muMean^2),
      sb_mean = sum(w * SB), sw_mean = sum(w * SW), icc_mean = sum(w * SB^2 / (SB^2 + SW^2)), i2b_mean = sum(w * SB^2 / (SB^2 + SW^2 + vt)),
      mu_q025 = mixQ(w, mM, sM, .025), mu_q500 = mixQ(w, mM, sM, .5), mu_q975 = mixQ(w, mM, sM, .975),
      pnew_q025 = mixQ(w, mM, sNew, .025), pnew_q975 = mixQ(w, mM, sNew, .975),
      pold_q025 = mixQ(w, mCv, sOld, .025), pold_q975 = mixQ(w, mCv, sOld, .975))
    for (d in 1:2) for (p in c(.025, .5, .975)) o[[sprintf("%s_q%03d", c("sb", "sw")[d], round(p * 1000))]] <- sdQuant(E, d, p)
    o
  }
  t0 <- Sys.time()
  coarse <- summarise(evalGrid(24, 12))
  fine <- summarise(evalGrid(32, 16))
  out <- fine
  out$grid_error <- sapply(names(fine), function(q) abs(fine[[q]] - coarse[[q]]))
  out$seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  out$mode <- c(mb, mw); out$mapScale <- c(cb, cw)
  out
}

remlFit <- function(rows) {
  d <- data.frame(y = rows$y, v = rows$v, cluster = rows$cluster, es = ave(seq_along(rows$y), rows$cluster, FUN = seq_along))
  r <- rma.mv(y, v, random = ~ 1 | cluster/es, data = d, method = "REML")
  p <- predict(r)
  list(mu = as.numeric(coef(r)), se = r$se, sigma2 = r$sigma2, logLik = as.numeric(logLik(r)),
       ci = c(r$ci.lb, r$ci.ub), pi = c(p$pi.lb, p$pi.ub), k = r$k,
       profileCI = tryCatch({ ci <- confint(r); list(sigma2.1 = unname(ci[[1]]$random[1, ]), sigma2.2 = unname(ci[[2]]$random[1, ])) }, error = function(e) conditionMessage(e)))
}

remls <- list()
for (ds in c("K", "A", "B", "C", "S1", "S2")) remls[[ds]] <- remlFit(as.data.frame(corpus[[ds]]))
fits <- list()
for (pl in plan) { key <- paste(pl, collapse = "_"); cat(key, "... "); fits[[key]] <- refFit(as.data.frame(corpus[[pl[1]]]), priors[[pl[2]]]); cat(round(fits[[key]]$seconds), "s\n") }
jsonlite::write_json(list(
  versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor"))),
  priors = priors, reml = remls, exact = fits), args[2], digits = NA, auto_unbox = TRUE, pretty = TRUE)
cat("DONE\n")
