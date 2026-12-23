# Benefit-risk page (shared/benefit-risk-v1.js): MCDA scores, SMAA and EVPI against R.
#
# No R package is used for the reference: CRAN 'smaa' takes ready-made draws and has no value
# functions, normal measurements or EVPI. This is an independent R implementation, written from
# the published definitions (linear partial values, weighted sum, rank acceptability with ties
# sharing the best rank as smaa::smaa.ranks does, EVPI = E[max V] - max E[V]). Three parts:
#   exact  : the true (infinite-draw) answer by numerical integration (stats::integrate), which
#            the page's Monte Carlo must reach within its sampling error.
#            kind "normal"   - several criteria, entered endpoints far outside the data, so each
#                              total value is exactly normal;
#            kind "censored" - one criterion whose entered endpoints cut the draws off, so the
#                              value is a censored normal with point masses at 0 and 1.
#   replay : the page's own random numbers (mulberry32 + Box-Muller) regenerated in R, so every
#            output is compared to rounding error.
#   det    : analyses with no SE (scores, ranks, default ranges, ties, zero and negative weights).
# Run:  Rscript benefit-risk-smaa-r-validation.R > benefit-risk-smaa-r-validation.json
set.seed(20261215)
num <- function(x) { x <- as.numeric(x); s <- formatC(x, digits = 17, format = "g"); s[!is.finite(x)] <- "null"; trimws(s) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
strs <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")

norm_w <- function(w) { p <- pmax(0, w); if (sum(p) > 0) p / sum(p) else rep(1 / length(w), length(w)) }
ranges <- function(type, worst, best, M) {
  C <- length(type)
  for (j in 1:C) if (!(is.finite(worst[j]) && is.finite(best[j]))) {
    lo <- min(M[, j]); hi <- max(M[, j]); if (lo == hi) { lo <- lo - 0.5; hi <- hi + 0.5 }
    if (type[j] == "harm") { worst[j] <- hi; best[j] <- lo } else { worst[j] <- lo; best[j] <- hi }
  }
  list(worst = worst, best = best)
}
pv <- function(x, wo, be) if (be == wo) rep(0.5, length(x)) else pmin(1, pmax(0, (x - wo) / (be - wo)))
det_scores <- function(type, w, worst, best, M) {
  r <- ranges(type, worst, best, M); wn <- norm_w(w)
  v <- sapply(1:nrow(M), function(k) sum(sapply(1:ncol(M), function(j) wn[j] * pv(M[k, j], r$worst[j], r$best[j]))))
  list(value = v, rank = sapply(v, function(x) 1 + sum(v > x)))
}
head_json <- function(id, type, w, worst, best, M, S)
  paste0('"id":"', id, '","type":', strs(type), ',"w":', arr(w), ',"worst":', arr(worst), ',"best":', arr(best),
         ',"mean":', mat(M), ',"se":', mat(S))
int <- function(f, lo, hi) integrate(f, lo, hi, rel.tol = 1e-13, abs.tol = 0, subdivisions = 2000L, stop.on.error = FALSE)$value

N_MC <- 100000
out <- character(0)

# ---------------- exact, kind "normal" ----------------
ex <- character(0)
for (i in 1:60) {
  K <- sample(2:4, 1); C <- sample(1:4, 1)
  type <- sample(c("benefit", "harm"), C, replace = TRUE)
  w <- round(runif(C, 0.1, 3), 2); if (C > 1 && i %% 7 == 0) w[1] <- 0
  scale <- 10^sample(-1:2, C, replace = TRUE)
  base <- runif(C, -2, 5) * scale
  M <- sapply(1:C, function(j) signif(base[j] + scale[j] * runif(K, -0.6, 0.6) * (if (i %% 5 == 0) 0.15 else 1), 6)); dim(M) <- c(K, C)
  S <- sapply(1:C, function(j) signif(scale[j] * runif(K, 0.05, 0.7), 5)); dim(S) <- c(K, C)
  if (C > 1 && i %% 4 == 0) S[sample(K, 1), 2] <- 0             # a cell with no uncertainty
  lo <- sapply(1:C, function(j) min(M[, j] - 12 * S[, j])); hi <- sapply(1:C, function(j) max(M[, j] + 12 * S[, j]))
  worst <- signif(ifelse(type == "harm", hi, lo), 6); best <- signif(ifelse(type == "harm", lo, hi), 6)
  if (i %% 9 == 0) { t1 <- worst[1]; worst[1] <- best[1]; best[1] <- t1 }   # endpoints entered against the type label
  wn <- norm_w(w); d <- det_scores(type, w, worst, best, M)
  mu <- d$value                                                    # no draw reaches an endpoint, so E[V] = V(mean)
  sg <- sapply(1:K, function(k) sqrt(sum((wn * S[k, ] / (best - worst))^2)))
  L <- min(mu - 14 * sg); U <- max(mu + 14 * sg)
  pb <- sapply(1:K, function(k) int(function(x) dnorm(x, mu[k], sg[k]) * sapply(x, function(z) prod(pnorm(z, mu[-k], sg[-k]))), mu[k] - 14 * sg[k], mu[k] + 14 * sg[k]))
  racc <- t(sapply(1:K, function(k) sapply(1:K, function(r) int(function(x) dnorm(x, mu[k], sg[k]) * sapply(x, function(z) {
    q <- pnorm(z, mu[-k], sg[-k], lower.tail = FALSE)             # each rival's chance of beating z
    pb0 <- 1; for (p in q) pb0 <- c(pb0 * (1 - p), 0) + c(0, pb0 * p)   # Poisson-binomial: number of rivals above
    pb0[r] }), mu[k] - 14 * sg[k], mu[k] + 14 * sg[k]))))
  emax <- sum(sapply(1:K, function(k) int(function(x) x * dnorm(x, mu[k], sg[k]) * sapply(x, function(z) prod(pnorm(z, mu[-k], sg[-k]))), mu[k] - 14 * sg[k], mu[k] + 14 * sg[k])))
  ks <- which.max(mu)
  e2 <- sum(sapply(setdiff(1:K, ks), function(j) { dl <- mu[j] - mu[ks]; ta <- sqrt(sg[j]^2 + sg[ks]^2); (dl^2 + ta^2) * pnorm(dl / ta) + dl * ta * dnorm(dl / ta) }))
  ex <- c(ex, paste0('{', head_json(paste0("N", i), type, w, worst, best, M, S), ',"kind":"normal","seed":', 1000 + i,
    ',"det":', arr(d$value), ',"rank":', arr(d$rank), ',"mu":', arr(mu), ',"sd":', arr(sg), ',"sd_mc":', arr(sg / sqrt(2 * N_MC)),
    ',"pbest":', arr(pb), ',"racc":', mat(racc), ',"evpi":', num(emax - max(mu)), ',"evpi_mc":', num(sqrt((K - 1) * e2 / N_MC)), '}'))
}
# ---------------- exact, kind "censored" ----------------
for (i in 1:40) {
  K <- sample(2:3, 1); type <- sample(c("benefit", "harm"), 1)
  M <- matrix(signif(runif(K, 2, 8), 5), K, 1); S <- matrix(signif(runif(K, 0.5, 3), 4), K, 1)
  a <- signif(runif(1, 1, 4.5), 4); b <- signif(runif(1, 5.5, 9), 4)
  worst <- if (type == "harm") b else a; best <- if (type == "harm") a else b
  d <- det_scores(type, 1.7, worst, best, M)
  m <- (M[, 1] - worst) / (best - worst); s <- S[, 1] / abs(best - worst)   # latent value scale
  p0 <- pnorm(0, m, s); p1 <- pnorm(1, m, s, lower.tail = FALSE)
  mom <- function(k, p) int(function(v) v^p * dnorm(v, m[k], s[k]), 0, 1) + p1[k]
  mu <- sapply(1:K, mom, p = 1); m2 <- sapply(1:K, mom, p = 2); m3 <- sapply(1:K, mom, p = 3); m4 <- sapply(1:K, mom, p = 4)
  sg <- sqrt(m2 - mu^2)
  c4 <- m4 - 4 * mu * m3 + 6 * mu^2 * m2 - 3 * mu^4                    # fourth central moment
  pb <- sapply(1:K, function(k) int(function(v) dnorm(v, m[k], s[k]) * sapply(v, function(z) prod(pnorm(z, m[-k], s[-k]))), 0, 1) +
                 p1[k] + p0[k] * prod(p0[-k]))                          # ties at an endpoint share the best rank
  emax <- int(function(v) 1 - sapply(v, function(z) prod(pnorm(z, m, s))), 0, 1)
  ex <- c(ex, paste0('{', head_json(paste0("C", i), type, 1.7, worst, best, M, S), ',"kind":"censored","seed":', 5000 + i,
    ',"det":', arr(d$value), ',"rank":', arr(d$rank), ',"mu":', arr(mu), ',"sd":', arr(sg), ',"sd_mc":', arr(sqrt((c4 - sg^4) / N_MC) / (2 * sg)),
    ',"pbest":', arr(pb), ',"racc":null,"evpi":', num(emax - max(mu)), ',"evpi_mc":', num(2 * max(sg) / sqrt(N_MC)), '}'))
}

# ---------------- replay of the page's generator ----------------
M32 <- 4294967296
xr <- function(a, b) bitwXor(a %/% 65536, b %/% 65536) * 65536 + bitwXor(a %% 65536, b %% 65536)
imul <- function(a, b) ((a %% 65536) * b + (((a %/% 65536) * (b %% 65536)) %% 65536) * 65536) %% M32
orlo <- function(a, m) (a %/% 65536) * 65536 + bitwOr(a %% 65536, m)
mulberry32 <- function(seed, n) {
  a <- (seed + imul(1:n, 1831565813)) %% M32
  t <- imul(xr(a, a %/% 32768), orlo(a, 1))
  t <- xr((t + imul(xr(t, t %/% 128), orlo(t, 61))) %% M32, t)
  xr(t, t %/% 16384) / M32
}
rp <- character(0)
for (i in 1:40) {
  K <- sample(2:5, 1); C <- sample(1:4, 1); iters <- 3000; seed <- c(0, 1, 12345, 4294967295, sample(1e9, 1))[1 + i %% 5]
  type <- sample(c("benefit", "harm"), C, replace = TRUE); w <- round(runif(C, 0, 3), 2)
  if (i %% 8 == 0) w[1] <- -1                                         # negative weight counts as zero
  M <- matrix(signif(runif(K * C, 0, 10), 4), K, C); S <- matrix(signif(runif(K * C, 0.2, 4), 3), K, C)
  S[runif(K * C) < 0.2] <- 0
  if (i %% 6 == 0) { M[2, ] <- M[1, ]; S[1, ] <- 0; S[2, ] <- 0 }     # two identical, certain treatments: a tie in every draw
  worst <- best <- rep(NA_real_, C)
  for (j in 1:C) {
    if (all(S[, j] == 0) && runif(1) < 0.7) next                      # no SE on this criterion: leave the default range
    a <- signif(runif(1, 0, 4), 3); b <- signif(runif(1, 6, 10), 3)    # entered endpoints that cut some draws off
    if (type[j] == "harm") { worst[j] <- b; best[j] <- a } else { worst[j] <- a; best[j] <- b }
  }
  r <- ranges(type, worst, best, M); wn <- norm_w(w); d <- det_scores(type, w, worst, best, M)
  cells <- which(t(S) > 0); nS <- length(cells); need <- 2 * iters * nS
  U <- if (need > 0) mulberry32(seed, need + 64) else numeric(0); U <- U[U != 0]
  Z <- if (nS > 0) matrix(sqrt(-2 * log(U[seq(1, need, 2)])) * cos(2 * pi * U[seq(2, need, 2)]), nrow = iters, byrow = TRUE) else matrix(0, iters, 0)
  V <- matrix(0, iters, K); col <- 0
  for (k in 1:K) for (j in 1:C) {
    x <- if (S[k, j] > 0) { col <- col + 1; M[k, j] + S[k, j] * Z[, col] } else rep(M[k, j], iters)
    V[, k] <- V[, k] + wn[j] * pv(x, r$worst[j], r$best[j])
  }
  better <- sapply(1:K, function(k) rowSums(V > V[, k]))
  racc <- t(sapply(1:K, function(k) tabulate(better[, k] + 1, K) / iters))
  mv <- colMeans(V)
  rp <- c(rp, paste0('{', head_json(paste0("R", i), type, w, worst, best, M, S), ',"iters":', iters, ',"seed":', num(seed),
    ',"det":', arr(d$value), ',"rank":', arr(d$rank), ',"range_worst":', arr(r$worst), ',"range_best":', arr(r$best), ',"wn":', arr(wn),
    ',"pbest":', arr(racc[, 1]), ',"racc":', mat(racc), ',"mv":', arr(mv),
    ',"sdv":', arr(sqrt(colMeans(sweep(V, 2, mv)^2))), ',"evpi":', num(max(0, mean(apply(V, 1, max)) - max(mv))), '}'))
}

# ---------------- no SE: scores and ranks ----------------
dt <- character(0)
for (i in 1:60) {
  K <- sample(2:6, 1); C <- sample(1:5, 1)
  type <- sample(c("benefit", "harm"), C, replace = TRUE); w <- round(runif(C, 0, 5), 2)
  if (i %% 6 == 0) w[] <- 0                                           # all zero: equal weights
  if (i %% 7 == 0) w[1] <- -2
  M <- matrix(round(runif(K * C, -5, 20), sample(0:2, 1)), K, C)
  if (i %% 5 == 0) M[, 1] <- M[1, 1]                                  # every treatment equal on a criterion: range +-0.5
  if (i %% 4 == 0) M[2, ] <- M[1, ]                                   # tied treatments
  worst <- best <- rep(NA_real_, C)
  if (i %% 3 == 0) { worst[1] <- 0; best[1] <- 10; if (type[1] == "harm") { worst[1] <- 10; best[1] <- 0 } }   # entered endpoints clamp scores
  if (i %% 10 == 0) { worst[1] <- 3; best[1] <- 3 }                   # equal entered endpoints: value 0.5
  r <- ranges(type, worst, best, M); d <- det_scores(type, w, worst, best, M)
  dt <- c(dt, paste0('{', head_json(paste0("D", i), type, w, worst, best, M, matrix(0, K, C)),
    ',"det":', arr(d$value), ',"rank":', arr(d$rank), ',"range_worst":', arr(r$worst), ',"range_best":', arr(r$best), ',"wn":', arr(norm_w(w)),
    ',"pbest":', arr(as.numeric(d$rank == 1)), '}'))
}
cat('{"reference":"independent base-R implementation (stats::integrate; generator replay)","r_version":"', R.version.string, '","n_mc":', N_MC,
    ',\n"exact":[\n', paste(ex, collapse = ",\n"), '\n],\n"replay":[\n', paste(rp, collapse = ",\n"), '\n],\n"det":[\n', paste(dt, collapse = ",\n"), '\n]}\n', sep = "")
