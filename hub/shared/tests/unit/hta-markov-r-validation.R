# HTA Pro Markov cohort engine (HTA/src/engine/markov.js): independent R reference.
#
# Reference = an independent R implementation of the discrete-time cohort Markov model
# (state vector x transition matrix, written with base-R matrix algebra), with the three
# state-membership counting conventions as heemod 1.0 documents them:
#   "life-table" (trapezoidal: half weight at t = 0 and t = N), "beginning" (t = 0..N-1), "end" (t = 1..N),
# discounting (1 + r)^-(t), t in years, and the incremental cost-effectiveness ratio
# as dampack::calculate_icers defines it for two strategies.  heemod itself cannot be loaded in
# the bundled webR (its dependencies are not all present), so this is NOT the heemod package:
# it is base R written from the published definition (Sonnenberg & Beck 1993; Briggs, Claxton,
# Sculpher 2006, ch. 2; heemod vignette "counting methods").
#
# Run:  Rscript hta-markov-r-validation.R > hta-markov-r-validation.json   (R >= 4.0, base only)
set.seed(20261215)
num <- function(x) { if (length(x) == 0) return("[]"); s <- formatC(x, digits = 17, format = "g"); s[!is.finite(x)] <- "null"; s }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")

weights <- function(method, N) {
  w <- rep(1, N + 1)
  if (method == "trapezoidal") { w[1] <- 0.5; w[N + 1] <- 0.5 }
  if (method == "end") w[1] <- 0
  if (method %in% c("start", "none")) w[N + 1] <- 0
  w
}
# Pfun(t) returns the transition matrix applied between cycle t and t + 1
cohort <- function(init, Pfun, cost, util, lyw, N, cl, drc, drq, method) {
  x <- init / sum(init); w <- weights(method, N)
  tc <- 0; tq <- 0; tl <- 0
  for (t in 0:N) {
    dc <- if (drc > 0) (1 + drc)^(-(t * cl)) else 1
    dq <- if (drq > 0) (1 + drq)^(-(t * cl)) else 1
    tc <- tc + sum(x * cost) * cl * w[t + 1] * dc
    tq <- tq + sum(x * util) * cl * w[t + 1] * dq
    tl <- tl + sum(x * lyw) * cl * w[t + 1] * dq
    if (t < N) x <- as.vector(x %*% Pfun(t))
  }
  list(tc = tc, tq = tq, tl = tl, final = x)
}
rP <- function(k, absorbing) {
  P <- matrix(rgamma(k * k, shape = runif(1, 0.3, 2)), k, k)
  if (runif(1) < 0.4) P[sample(k * k, floor(k * k / 3))] <- 0
  diag(P) <- diag(P) + 0.1
  P <- P / rowSums(P)
  if (absorbing) { P[k, ] <- 0; P[k, k] <- 1 }
  P
}
methods <- c("trapezoidal", "start", "end", "none")
out <- character(0)

# ---- A: time-homogeneous models, 2..7 states -------------------------------------------------
for (i in 1:240) {
  k <- sample(2:7, 1); absorbing <- runif(1) < 0.7
  P <- rP(k, absorbing)
  init <- if (runif(1) < 0.5) c(1, rep(0, k - 1)) else { v <- rgamma(k, 1); v / sum(v) }
  scale <- 10^sample(c(-3, 0, 2, 4, 7), 1)
  cost <- round(runif(k, 0, 5) * scale, 6); util <- round(runif(k, -0.2, 1), 4)
  if (absorbing) { cost[k] <- 0; util[k] <- 0 }
  cl <- sample(c(1, 0.5, 0.25, 1 / 12, 2), 1); N <- sample(c(1, 2, 3, 10, 40, 120, 480), 1)
  drc <- sample(c(0, 0.015, 0.03, 0.035, 0.06, 0.12), 1); drq <- sample(c(0, 0.015, 0.035, 0.05), 1)
  m <- sample(methods, 1)
  r <- cohort(init, function(t) P, cost, util, rep(1, k), N, cl, drc, drq, m)
  out <- c(out, sprintf('{"type":"A","id":"A%d","k":%d,"P":%s,"init":%s,"cost":%s,"util":%s,"cycle_length":%s,"cycles":%d,"drc":%s,"drq":%s,"hcc":"%s","total_costs":%s,"total_qalys":%s,"life_years":%s,"final":%s}',
    i, k, mat(P), arr(init), arr(cost), arr(util), num(cl), N, num(drc), num(drq), m, num(r$tc), num(r$tq), num(r$tl), arr(r$final)))
}

# ---- B: age-dependent three-state model, two strategies, ICER ---------------------------------
# healthy -> diseased  p_prog * rr (rr = 1 comparator, rr_trt intervention)
# healthy -> dead      p_dh * (1 + f * (age - a0));  diseased -> dead  p_dd * (1 + f * (age - a0))
# stay = complement; dead absorbing (life-year weight 0)
for (i in 1:120) {
  a0 <- sample(c(40, 50, 60, 70), 1); f <- runif(1, 0, 0.03)
  p_prog <- runif(1, 0.01, 0.25); p_dh <- runif(1, 0.001, 0.03); p_dd <- runif(1, 0.02, 0.15)
  rr <- runif(1, 0.3, 1.3)
  c_h <- round(runif(1, 0, 2000), 2); c_d <- round(runif(1, 500, 20000), 2); c_trt <- round(runif(1, 0, 6000), 2)
  u_h <- round(runif(1, 0.7, 1), 3); u_d <- round(runif(1, 0.2, 0.7), 3)
  cl <- sample(c(1, 0.5, 0.25), 1); N <- sample(c(5, 10, 20, 30), 1)
  drc <- sample(c(0, 0.03, 0.035), 1); drq <- sample(c(0, 0.015, 0.035), 1); m <- sample(methods, 1)
  mk <- function(rrv) function(t) {
    age <- a0 + t * cl; g <- 1 + f * (age - a0)
    hd <- p_prog * rrv; hx <- p_dh * g; dx <- p_dd * g
    matrix(c(1 - hd - hx, hd, hx, 0, 1 - dx, dx, 0, 0, 1), 3, 3, byrow = TRUE)
  }
  r0 <- cohort(c(1, 0, 0), mk(1), c(c_h, c_d, 0), c(u_h, u_d, 0), c(1, 1, 0), N, cl, drc, drq, m)
  r1 <- cohort(c(1, 0, 0), mk(rr), c(c_h + c_trt, c_d, 0), c(u_h, u_d, 0), c(1, 1, 0), N, cl, drc, drq, m)
  dC <- r1$tc - r0$tc; dE <- r1$tq - r0$tq
  out <- c(out, sprintf('{"type":"B","id":"B%d","a0":%s,"f":%s,"p_prog":%s,"p_dh":%s,"p_dd":%s,"rr":%s,"c_h":%s,"c_d":%s,"c_trt":%s,"u_h":%s,"u_d":%s,"cycle_length":%s,"cycles":%d,"drc":%s,"drq":%s,"hcc":"%s","comp":%s,"int":%s,"inc_costs":%s,"inc_qalys":%s,"icer":%s}',
    i, num(a0), num(f), num(p_prog), num(p_dh), num(p_dd), num(rr), num(c_h), num(c_d), num(c_trt), num(u_h), num(u_d), num(cl), N, num(drc), num(drq), m,
    arr(c(r0$tc, r0$tq, r0$tl)), arr(c(r1$tc, r1$tq, r1$tl)), num(dC), num(dE), num(dC / dE)))
}
cat('{"generator":"hta-markov-r-validation.R","r_version":"', R.version.string, '","cases":[\n', paste(out, collapse = ",\n"), "\n]}\n", sep = "")
