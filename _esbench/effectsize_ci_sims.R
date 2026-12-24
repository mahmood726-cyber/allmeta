# Coverage simulations for the interval rows of the effectsize register (C006, C009, C010, C016, C017, C059, C003).
# Usage: Rscript effectsize_ci_sims.R out.csv [reps]
args <- commandArgs(TRUE); outfile <- if (length(args)) args[1] else "effectsize_ci_sims.csv"
reps <- if (length(args) > 1) as.integer(args[2]) else 1500L
suppressPackageStartupMessages(library(effectsize))
Q <- function(expr) suppressWarnings(suppressMessages(force(expr)))
rows <- list()
add <- function(scenario, truth, M) { # M: reps x 3 (est, lo, hi)
  M <- M[stats::complete.cases(M), , drop = FALSE]
  rows[[length(rows) + 1]] <<- data.frame(scenario = scenario, truth = truth, mean_est = mean(M[, 1]),
    coverage = mean(M[, 2] <= truth & M[, 3] >= truth), below = mean(M[, 3] < truth), above = mean(M[, 2] > truth),
    zero_width = mean(M[, 3] == M[, 2]), est_outside = mean(M[, 1] < M[, 2] | M[, 1] > M[, 3]), samples = nrow(M))
  cat(sprintf("%-55s truth %.3f cover %.3f\n", scenario, truth, rows[[length(rows)]]$coverage))
}
g <- function(r) c(r[[if (is.numeric(r[[1]])) 1 else 2]][1], r$CI_low[1], r$CI_high[1])
# repeated-measures d
for (m in c("rm", "av", "z", "b", "d")) for (delta in c(0, 0.5, 1.5)) for (n in c(12, 40)) {
  rho <- 0.8; set.seed(100); L <- chol(matrix(c(1, rho, rho, 1), 2))
  truth <- if (m == "z") delta / sqrt(2 * (1 - rho)) else delta
  M <- t(replicate(reps, { z <- matrix(rnorm(2 * n), n) %*% L; Q(g(rm_d(z[, 1] + delta, z[, 2], method = m, adjust = FALSE, verbose = FALSE))) }))
  add(sprintf("rm_d %s n=%d rho=.8 delta=%.1f", m, n, delta), truth, M)
}
# Cramer's V
for (sc in list(c(3, 50, 0.3), c(4, 60, 0.25), c(2, 50, 0.3), c(5, 100, 0.2), c(5, 60, 0.4), c(5, 400, 0.2))) for (adj in c(TRUE, FALSE)) {
  k <- sc[1]; n <- sc[2]; lam <- sc[3]; P <- (1 - lam) / k^2 + lam * diag(k) / k; set.seed(200)
  M <- t(replicate(reps, { tab <- matrix(rmultinom(1, n, as.vector(P)), k); if (any(rowSums(tab) == 0) || any(colSums(tab) == 0)) return(c(NA, NA, NA))
    Q(g(cramers_v(tab, adjust = adj, alternative = "two.sided"))) }))
  add(sprintf("cramers_v %dx%d n=%d adjust=%s two-sided", k, k, n, adj), lam, M)
}
# ANOVA effect sizes from F
for (sc in list(c(2, 27, 0), c(2, 27, 6), c(2, 27, 15), c(4, 25, 15), c(4, 10, 10), c(1, 38, 4), c(3, 196, 10))) for (f in c("F_to_eta2", "F_to_epsilon2", "F_to_omega2")) {
  df1 <- sc[1]; df2 <- sc[2]; ncp <- sc[3]; set.seed(300); truth <- ncp / (ncp + df1 + df2 + 1); FUN <- get(f)
  M <- t(replicate(reps, Q(g(FUN(rf(1, df1, df2, ncp), df1, df2, alternative = "two.sided")))))
  add(sprintf("%s 95%% two-sided df=%d,%d ncp=%g", f, df1, df2, ncp), truth, M)
}
# rank-biserial and Pr(superiority)
set.seed(400); tr <- 2 * pnorm(sqrt(2)) - 1
add("rank_biserial n=10/10 d=2", tr, t(replicate(reps, Q(g(rank_biserial(rnorm(10, 2), rnorm(10)))))))
add("rank_biserial n=30/30 d=2", tr, t(replicate(reps, Q(g(rank_biserial(rnorm(30, 2), rnorm(30)))))))
add("rank_biserial n=8/8 d=0", 0, t(replicate(reps, Q(g(rank_biserial(rnorm(8), rnorm(8)))))))
add("p_superiority parametric one-sample n=40 mu=1", pnorm(1), t(replicate(reps, Q(g(p_superiority(rnorm(40, 1)))))))
add("p_superiority parametric two-sample n=20/20 d=1", pnorm(1 / sqrt(2)), t(replicate(reps, Q(g(p_superiority(rnorm(20, 1), rnorm(20)))))))
add("cohens_d n=10/10 d=.8", 0.8, t(replicate(reps, Q(g(cohens_d(rnorm(10, 0.8), rnorm(10)))))))
add("hedges_g n=5/5 d=.8", 0.8, t(replicate(reps, Q(g(hedges_g(rnorm(5, 0.8), rnorm(5)))))))
out <- do.call(rbind, rows); out$effectsize_version <- as.character(packageVersion("effectsize"))
write.csv(out, outfile, row.names = FALSE)
