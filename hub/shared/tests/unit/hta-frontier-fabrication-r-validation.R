# R reference for HTA frontierMeta.js DataFabricationDetection (GRIM, GRIMMER, SPRITE, statcheck)
# GRIM / GRIMMER: rsprite2 0.2.1 (GRIM_test, GRIMMER_test; source file R/core-functions.R, sourced
# with trivial stand-ins for the checkmate argument checks).
# SPRITE feasibility: independent base-R dynamic programme over (total, sum of squares),
# itself checked against full enumeration for n <= 5.
# statcheck p values: stats::pt, stats::pf.
RS <- Sys.getenv("RSPRITE2_SRC", "/host/cran/rsprite2/R/core-functions.R")  # git clone --depth 1 https://github.com/cran/rsprite2
assert_count <- assert_number <- assert_logical <- assert_int <- assert_numeric <- function(...) invisible(TRUE)
rSprite.dust <- 1e-12; rSprite.huge <- 1e15
source(RS)
num <- function(x) ifelse(is.na(x), "null", formatC(x, digits = 15, format = "g"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
barr <- function(x) paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]")
set.seed(20261215)

## ---------- GRIM ----------
G <- 600
g_n <- sample(2:150, G, TRUE); g_d <- sample(1:3, G, TRUE, prob = c(.25, .5, .25))
g_mean <- numeric(G); g_ok <- logical(G)
for (i in 1:G) {
  if (i %% 2 == 0) { x <- sample(1:7, g_n[i], TRUE); g_mean[i] <- round(mean(x), g_d[i]) }
  else g_mean[i] <- round(runif(1, 1, 7), g_d[i])
  g_ok[i] <- suppressWarnings(GRIM_test(g_mean[i], g_n[i], m_prec = g_d[i]))
}

## ---------- GRIMMER ----------
M <- 900
m_n <- integer(M); m_d <- integer(M); m_mean <- numeric(M); m_sd <- numeric(M); m_ok <- logical(M); m_real <- logical(M)
for (i in 1:M) {
  d <- sample(1:2, 1, prob = c(.25, .75)); n <- if (d == 1) sample(2:9, 1) else sample(2:99, 1)
  hi <- sample(c(5, 7, 10, 100), 1)
  x <- sample(0:hi, n, TRUE); mu <- round(mean(x), d); s <- round(sd(x), d)
  kind <- i %% 3
  if (kind == 1) s <- round(max(0, s + sample(c(-3:-1, 1:3), 1) * 10^-d), d)  # re-round: rsprite2 compares with ==
  if (kind == 2) { mu <- round(runif(1, 0, hi), d); s <- round(runif(1, 0, hi / 2), d) }
  m_n[i] <- n; m_d[i] <- d; m_mean[i] <- mu; m_sd[i] <- s; m_real[i] <- kind == 0
  m_ok[i] <- isTRUE(suppressWarnings(GRIMMER_test(mu, s, n, m_prec = d, sd_prec = d)))  # NA (no candidate with a real SD) counts as FALSE
}

## ---------- SPRITE (exact feasibility on a bounded whole-number scale) ----------
reach_matrix <- function(n, R) {           # rows: total 0..nR, cols: sum of squares 0..nR^2
  Tm <- n * R; Sm <- n * R * R
  M0 <- matrix(FALSE, Tm + 1, Sm + 1); M0[1, 1] <- TRUE
  for (j in 1:n) {
    N1 <- matrix(FALSE, Tm + 1, Sm + 1)
    for (v in 0:R) {
      v2 <- v * v
      N1[(v + 1):(Tm + 1), (v2 + 1):(Sm + 1)] <- N1[(v + 1):(Tm + 1), (v2 + 1):(Sm + 1)] | M0[1:(Tm + 1 - v), 1:(Sm + 1 - v2)]
    }
    M0 <- N1
  }
  M0
}
# check the dynamic programme against full enumeration
for (cfg in list(c(2, 6), c(3, 4), c(4, 6), c(5, 4))) {
  n <- cfg[1]; R <- cfg[2]
  g <- as.matrix(expand.grid(rep(list(0:R), n)))
  E <- matrix(FALSE, n * R + 1, n * R * R + 1); E[cbind(rowSums(g) + 1, rowSums(g^2) + 1)] <- TRUE
  stopifnot(identical(E, reach_matrix(n, R)))
}
scales <- list(c(1, 5), c(1, 7), c(0, 10))
ns <- c(2, 3, 4, 5, 7, 10, 13, 20, 28, 40)
s_n <- s_min <- s_max <- s_d <- s_mean <- s_sd <- c(); s_ok <- c()
for (sc in scales) for (n in ns) {
  lo <- sc[1]; R <- sc[2] - sc[1]
  RM <- reach_matrix(n, R); idx <- which(RM, arr.ind = TRUE)
  Tt <- idx[, 1] - 1; X <- idx[, 2] - 1
  mus <- Tt / n + lo; sds <- sqrt(pmax(0, (X - Tt^2 / n) / (n - 1)))
  for (k in 1:24) {
    d <- if (k %% 4 == 0) 1 else 2
    x <- sample(lo:sc[2], n, TRUE, prob = if (k %% 2) NULL else rev(seq_len(R + 1))^2)
    mu <- round(mean(x), d); s <- round(sd(x), d)
    kind <- k %% 3
    if (kind == 1) s <- round(max(0, s + sample(c(-4:-1, 1:4), 1) * 10^-d), d)
    if (kind == 2) { mu <- round(runif(1, lo, sc[2]), d); s <- round(runif(1, 0, R / 1.5), d) }
    half <- 0.5 * 10^-d + 1e-12
    ok <- any(abs(mus - mu) <= half & abs(sds - s) <= half)
    s_n <- c(s_n, n); s_min <- c(s_min, lo); s_max <- c(s_max, sc[2]); s_d <- c(s_d, d)
    s_mean <- c(s_mean, mu); s_sd <- c(s_sd, s); s_ok <- c(s_ok, ok)
  }
}

## ---------- statcheck ----------
K <- 80
t_t <- round(runif(K, -8, 8), 3); t_df <- sample(c(1:30, 45, 60, 120, 200, 500), K, TRUE)
t_p <- 2 * pt(-abs(t_t), t_df)
f_F <- round(exp(runif(K, log(0.05), log(40))), 3); f_df1 <- sample(1:8, K, TRUE); f_df2 <- sample(c(2:40, 80, 150, 400), K, TRUE)
f_p <- pf(f_F, f_df1, f_df2, lower.tail = FALSE)

cat("{\n")
cat('"reference": "rsprite2 0.2.1 GRIM_test/GRIMMER_test; base-R exact dynamic programme (checked against full enumeration) for SPRITE feasibility; stats::pt/pf; R ', as.character(getRversion()), '",\n', sep = "")
cat('"grim": {"n":', arr(g_n), ',"decimals":', arr(g_d), ',"mean":', arr(g_mean), ',"ok":', barr(g_ok), '},\n')
cat('"grimmer": {"n":', arr(m_n), ',"decimals":', arr(m_d), ',"mean":', arr(m_mean), ',"sd":', arr(m_sd), ',"real":', barr(m_real), ',"ok":', barr(m_ok), '},\n')
cat('"sprite": {"n":', arr(s_n), ',"min":', arr(s_min), ',"max":', arr(s_max), ',"decimals":', arr(s_d), ',"mean":', arr(s_mean), ',"sd":', arr(s_sd), ',"ok":', barr(s_ok), '},\n')
cat('"t": {"t":', arr(t_t), ',"df":', arr(t_df), ',"p":', arr(t_p), '},\n')
cat('"F": {"F":', arr(f_F), ',"df1":', arr(f_df1), ',"df2":', arr(f_df2), ',"p":', arr(f_p), '}\n')
cat("}\n")
