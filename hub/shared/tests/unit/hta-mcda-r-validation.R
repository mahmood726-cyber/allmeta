# Independent R reference for HTA/src/engine/mcda.js and networkMCDA.js: weighted-sum (additive) MCDA with linear
# partial values, rank-sum weights, dominance, one-way weight sensitivity, SMAA rank acceptability and central
# weights (exact by quadrature for two criteria, 20,000 draws otherwise), probabilistic treatment ranking.
# Base R only; prints JSON. Run: Rscript hta-mcda-r-validation.R > hta-mcda-r-validation.json
set.seed(20261219)
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
nv <- function(V, lo, hi, dirn) { X <- sweep(sweep(V, 2, lo), 2, hi - lo, "/"); X <- pmin(pmax(X, 0), 1); for (j in seq_along(dirn)) if (dirn[j] == "minimize") X[, j] <- 1 - X[, j]; X }
probs <- character(0)
for (s in 1:6) {
  A <- sample(3:6, 1); C <- if (s <= 3) 2 else sample(3:5, 1)
  lo <- round(runif(C, 0, 10), 1); hi <- lo + round(runif(C, 5, 50), 1); dirn <- sample(c("maximize", "minimize"), C, replace = TRUE)
  V <- sapply(1:C, function(j) round(runif(A, lo[j] - 0.1 * (hi[j] - lo[j]), hi[j] + 0.1 * (hi[j] - lo[j])), 2))   # some values outside the scale
  if (s == 4) V[2, ] <- ifelse(dirn == "maximize", pmax(V[1, ] - 1, lo), pmin(V[1, ] + 1, hi))                  # alternative 2 dominated by 1
  w <- runif(C, 0.2, 1); w <- round(w / sum(w), 4); w[C] <- round(1 - sum(w[-C]), 4)
  N <- nv(V, lo, hi, dirn); score <- as.vector(N %*% w); rk <- rank(-score, ties.method = "min")
  domBy <- sapply(1:A, function(i) { d <- which(sapply(1:A, function(j) j != i && all(N[j, ] >= N[i, ] - 1e-12) && any(N[j, ] > N[i, ] + 1e-12))); if (length(d)) d[1] - 1 else -1 })
  ranks <- sample(1:C); rsw <- (C - ranks + 1) / sum(C - ranks + 1)        # rank-sum weights
  tgt <- sample(1:C, 1); sens <- t(sapply(0:20, function(i) { tw <- i / 20; ww <- w / sum(w[-tgt]) * (1 - tw); ww[tgt] <- tw; as.vector(N %*% ww) }))
  # SMAA: weights = independent gamma(shape a_j, scale 1) draws divided by their sum (Dirichlet)
  a <- round(runif(C, 1, 6), 1)
  if (C == 2) {
    g <- (seq_len(20000) - 0.5) / 20000; dens <- dbeta(g, a[1], a[2]) / 20000
    S <- outer(g, N[, 1]) + outer(1 - g, N[, 2]); ord <- t(apply(-S, 1, order))
    racc <- sapply(1:A, function(r) sapply(1:A, function(i) sum(dens[ord[, r] == i])))     # [alt, rank]
    cw1 <- sapply(1:A, function(i) { k <- ord[, 1] == i; if (any(k)) sum(dens[k] * g[k]) / sum(dens[k]) else 0 }); nref <- 0
  } else {
    nref <- 20000; G <- sapply(a, function(x) rgamma(nref, x, 1)); W <- G / rowSums(G); S <- W %*% t(N); ord <- t(apply(-S, 1, order))
    racc <- sapply(1:A, function(r) sapply(1:A, function(i) mean(ord[, r] == i))); cw1 <- rep(NA, A)
  }
  # probabilistic ranking: effects normal(mean = V, sd = SE), then the same scoring with fixed weights
  SE <- sapply(1:C, function(j) round(runif(A, 0.02, 0.15) * (hi[j] - lo[j]), 3)); if (s %% 3 == 0) SE[, 1] <- 0
  M <- 20000; ordp <- matrix(0L, M, A); Sp <- matrix(0, M, A)
  for (i in 1:A) { X <- sapply(1:C, function(j) rnorm(M, V[i, j], SE[i, j])); Sp[, i] <- nv(X, lo, hi, dirn) %*% w }
  ordp <- t(apply(-Sp, 1, order)); prk <- sapply(1:A, function(r) sapply(1:A, function(i) mean(ordp[, r] == i)))
  probs <- c(probs, sprintf('{"lo":%s,"hi":%s,"dir":%s,"values":%s,"weights":%s,"norm":%s,"score":%s,"rank":%s,"dominatedBy":%s,"ranks":%s,"rankSumWeights":%s,"target":%d,"sens":%s,"shape":%s,"racc":%s,"centralW1":%s,"nref":%d,"se":%s,"prank":%s}',
    arr(lo), arr(hi), sarr(dirn), mat(V), arr(w), mat(N), arr(score), arr(rk), arr(domBy), arr(ranks), arr(rsw), tgt - 1, mat(sens), arr(a), mat(racc), arr(cw1), nref, mat(SE), mat(prk)))
}
# two treatments, one criterion, scale far wider than the uncertainty: P(first is best) is a normal probability
ex <- sprintf('{"m":[10,10.6],"se":[0.5,0.4],"pbest":%s}', arr(c(pnorm(0, 0.6, sqrt(0.41)), 1 - pnorm(0, 0.6, sqrt(0.41)))))
cat('{"reference":"base R: additive value model, rank-sum weights, quadrature and 20,000-draw references for the simulations","r_version":"', R.version.string, '",\n"problems":[\n', paste(probs, collapse = ",\n"), '\n],\n"exact2":', ex, '}\n', sep = "")
