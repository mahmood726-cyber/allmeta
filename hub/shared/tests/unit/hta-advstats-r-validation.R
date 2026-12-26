# R reference for HTA Pro advancedStatistics.js (MetaRegression, MultiStateMarkov), livingHTA.js (pooled analysis,
# normal quantile) and gradeAutomation.js (optimal information size, normal quantile).
# Run: Rscript hta-advstats-r-validation.R > hta-advstats-r-validation.json   (R >= 4.3, metafor >= 4.6)
#
# References
#   meta-regression : metafor::rma(yi, vi, mods = X, method = "REML" / "DL" / "ML") on unit-spread data with a tight
#                     stopping rule; results are returned in the data's own unit (three units are used).
#   pooled analysis : metafor::rma(yi, vi, method = "DL").
#   multi-state     : exact state occupancy of the Markov chain (powers of the transition matrix).
#   information size: 2 * ceiling((z_{1-a/2} + z_power)^2 (pC qC + pI qI) / (pC - pI)^2), pI = pC (1 - RRR).
suppressMessages(library(metafor))
set.seed(20261217)
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
ctl <- list(threshold = 1e-13, maxiter = 5000, stepadj = 0.5)

# ---------------- meta-regression ----------------
units <- c(1, 0.01, 100)
mreg <- character(0)
for (i in 1:45) {
  k <- sample(6:25, 1); p <- if (i <= 30) sample(1:2, 1) else 0
  v <- runif(k, 0.01, 0.3)^sample(c(1, 2), 1) + 1e-3
  X <- if (p > 0) matrix(rnorm(k * p), k, p) else NULL
  tau <- sample(c(0, 0.05, 0.3, 0.8), 1)
  y <- 0.2 + (if (p > 0) drop(X %*% rep(0.3, p)) else 0) + rnorm(k, 0, sqrt(v + tau^2))
  u <- units[(i %% 3) + 1]
  one <- function(method) {
    m <- if (p > 0) rma(y, v, mods = X, method = method, control = ctl) else rma(y, v, method = method, control = ctl)
    sprintf('{"beta":%s,"se":%s,"tau2":%s,"QE":%s,"QM":%s,"pQM":%s}', arr(coef(m) * u), arr(m$se * u), num(m$tau2 * u^2), num(m$QE),
            num(if (p > 0) m$QM else NA), num(if (p > 0) m$QMp else NA))
  }
  mreg <- c(mreg, sprintf('{"id":"M%02d","p":%d,"yi":%s,"vi":%s,"X":[%s],"REML":%s,"DL":%s,"ML":%s}', i, p, arr(y * u), arr(v * u^2),
    if (p > 0) paste(apply(X, 1, arr), collapse = ",") else "", one("REML"), one("DL"), one("ML")))
}

# ---------------- pooled analysis (livingHTA) ----------------
pool <- character(0)
for (i in 1:30) {
  k <- sample(2:20, 1); v <- runif(k, 0.005, 0.4); tau <- sample(c(0, 0.1, 0.5), 1)
  y <- rnorm(k, 0.3, sqrt(v + tau^2)); m <- rma(y, v, method = "DL")
  pool <- c(pool, sprintf('{"id":"P%02d","yi":%s,"vi":%s,"mu":%s,"se":%s,"tau2":%s,"I2":%s,"Q":%s}', i, arr(y), arr(v), num(coef(m)), num(m$se), num(m$tau2), num(m$I2), num(m$QE)))
}

# ---------------- multi-state Markov chain: exact occupancy ----------------
msm <- character(0)
for (pp in list(c(0.10, 0.02, 0.15), c(0.30, 0.10, 0.40), c(0.05, 0.01, 0.05), c(0.45, 0.45, 0.60))) {
  P <- matrix(c(1 - pp[1] - pp[2], pp[1], pp[2], 0, 1 - pp[3], pp[3], 0, 0, 1), 3, byrow = TRUE)
  s <- c(1, 0, 0); occ <- list(s)
  for (t in 1:20) { s <- drop(s %*% P); occ[[t + 1]] <- s }
  occ <- do.call(rbind, occ)
  msm <- c(msm, sprintf('{"p":%s,"H":%s,"S":%s,"D":%s}', arr(pp), arr(occ[, 1]), arr(occ[, 2]), arr(occ[, 3])))
}

# ---------------- normal quantile, optimal information size ----------------
pq <- c(1e-10, 1e-6, 0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.8, 0.9, 0.95, 0.975, 0.99, 0.995, 0.999, 1 - 1e-6)
g <- expand.grid(pC = c(0.02, 0.1, 0.2, 0.35, 0.6), rrr = c(0.1, 0.2, 0.25, 0.3, 0.5), alpha = c(0.05, 0.01), power = c(0.8, 0.9))
g$pI <- g$pC * (1 - g$rrr)
g$raw <- (qnorm(1 - g$alpha / 2) + qnorm(g$power))^2 * (g$pC * (1 - g$pC) + g$pI * (1 - g$pI)) / (g$pC - g$pI)^2
g$ois <- 2 * ceiling(g$raw)

cat('{"r_version":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '",\n"metaRegression":[\n', paste(mreg, collapse = ",\n"),
    '\n],\n"pooled":[\n', paste(pool, collapse = ",\n"), '\n],\n"multiState":[\n', paste(msm, collapse = ",\n"),
    '\n],\n"p":', arr(pq), ',"qnorm":', arr(qnorm(pq)),
    ',\n"ois":{"pC":', arr(g$pC), ',"rrr":', arr(g$rrr), ',"alpha":', arr(g$alpha), ',"power":', arr(g$power), ',"raw":', arr(g$raw), ',"total":', arr(g$ois), '}}\n', sep = "")
