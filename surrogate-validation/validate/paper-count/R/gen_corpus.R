# Seeded corpus: 96 grid + 17 edge configurations. Writes corpus.json (inputs only; no reference values).
suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(TRUE); out <- if (length(args)) args[1] else "corpus.json"
mk <- function(id, kind, s, f, se) list(id = id, kind = kind, s = as.numeric(s), f = as.numeric(f), se = as.numeric(se))
cfg <- list(); n <- 0L
for (r2 in c(0.9, 0.5, 0)) for (k in c(5L, 30L)) for (sep in c("homog", "heterog")) for (rho in c(0, 0.6)) for (rep in 1:4) {
  n <- n + 1L; set.seed(520000L + n)
  se <- if (sep == "homog") rep(0.10, k) else exp(runif(k, log(0.03), log(0.30)))
  s_true <- rnorm(k); beta <- 1
  f_true <- if (r2 > 0) beta * s_true + rnorm(k, 0, sqrt(beta^2 * (1 - r2) / r2)) else rnorm(k)
  s_se <- rep(0.10, k)
  z1 <- rnorm(k); z2 <- rho * z1 + sqrt(1 - rho^2) * rnorm(k)
  s <- s_true * 0.3 + s_se * z1; f <- f_true * 0.3 + se * z2
  cfg[[n]] <- mk(sprintf("grid_r%02d_k%02d_%s_rho%s_rep%d", round(r2 * 10), k, sep, rho, rep), "grid", s, f, se)
}
stopifnot(length(cfg) == 96L)
edge <- function(id, s, f, se) cfg[[length(cfg) + 1L]] <<- mk(id, "edge", s, f, se)
set.seed(520999)
edge("e01_two_trials", c(-0.2, -0.5), c(-0.1, -0.4), c(0.1, 0.1))
edge("e02_three_a", c(-0.2, -0.5, -0.8), c(-0.1, -0.35, -0.7), c(0.1, 0.12, 0.09))
edge("e03_three_b", c(-0.7, -0.1, -0.4), c(-0.2, -0.3, -0.1), c(0.2, 0.2, 0.2))
edge("e04_three_c", c(0.1, 0.4, 0.9), c(0.5, 0.2, 0.3), c(0.05, 0.3, 0.1))
edge("e05_zero_var_surrogate", rep(-0.2, 5), c(-0.31, -0.12, -0.25, -0.02, -0.40), c(0.08, 0.10, 0.12, 0.09, 0.11))
edge("e06_constant_final", c(-0.2, -0.5, -0.8, -0.1, -0.6), rep(-0.3, 5), c(0.08, 0.10, 0.12, 0.09, 0.11))
edge("e07_constant_both", rep(0.3, 4), rep(-0.3, 4), rep(0.1, 4))
edge("e08_slope_zero", c(-0.4, -0.2, 0, 0.2, 0.4), rep(c(0.1, -0.1), length.out = 5) * c(1, 1, 1, 1, 1), rep(0.1, 5))
edge("e09_large_offset", 1000 + c(-0.2, -0.5, -0.8, -0.1, -0.6), c(-0.1, -0.35, -0.7, -0.05, -0.5), rep(0.1, 5))
edge("e10_very_precise", c(-0.2, -0.5, -0.8, -0.1, -0.6), c(-0.1, -0.35, -0.7, -0.05, -0.5), rep(1e-4, 5))
edge("e11_adj_exceeds_one", c(-1, -0.5, 0, 0.5, 1), c(-2.1, -1.1, 0.05, 1.0, 2.2), rep(0.05, 5))
edge("e12_tied_surrogate", c(-0.2, -0.2, -0.5, -0.5, -0.8), c(-0.1, -0.3, -0.35, -0.45, -0.7), rep(0.1, 5))
edge("e13_k200", rnorm(200, 0, 0.3), rnorm(200, 0, 0.3), runif(200, 0.05, 0.2))
edge("e14_negative_slope", c(0.2, 0.5, 0.8, 0.1, 0.6), c(-0.1, -0.35, -0.7, -0.05, -0.5), rep(0.1, 5))
edge("e15_small_scale", c(-2, -5, -8, -1, -6) * 1e-3, c(-1, -3.5, -7, -0.5, -5) * 1e-3, rep(1e-3, 5))
edge("e16_wide_se", c(-0.2, -0.5, -0.8, -0.1, -0.6), c(-0.1, -0.35, -0.7, -0.05, -0.5), c(0.01, 1, 0.02, 2, 0.05))
edge("e17_exact_line", c(-0.2, -0.5, -0.8, -0.1, -0.6), 0.9 * c(-0.2, -0.5, -0.8, -0.1, -0.6) + 0.02, rep(0.1, 5))
stopifnot(length(cfg) == 113L)
write(toJSON(cfg, auto_unbox = TRUE, digits = NA), out)
cat("wrote", length(cfg), "configurations to", out, "\n")
