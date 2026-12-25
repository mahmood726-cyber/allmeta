# Independent base-R check of median-to-mean/uncertainty.js (run in WebR by tests/uncertainty-r-check.cjs, or with Rscript).
# 1. one summary: the bootstrap SE of the Luo mean under the page's fitted power-normal model, B = 4000, own RNG stream.
# 2. one benchmark cell: coverage of Luo mean +/- 1.96 * Wan SD / sqrt(n) for lognormal(0, 1), n = 200, min/median/max, 1500 datasets.
# Arguments are injected by the caller as R variables: n, mn, md, mx (summary), loc, scl, lam (fitted model from the page), js_se, js_mc (page's bootstrap SE and its MC error), js_cov, js_R (page's simulated coverage and its number of datasets). Agreement is judged within 3 combined Monte Carlo standard errors.
set.seed(1)
luo <- function(a, m, b, n) { w <- 4 / (4 + n^0.75); w * (a + b) / 2 + (1 - w) * m }
wan <- function(a, b, n) (b - a) / (2 * qnorm((n - 0.375) / (n + 0.25)))
back <- function(y) if (lam == 0) exp(y) else { t <- lam * y + 1; ifelse(t > 0, t^(1 / lam), NA) }
B <- 15000
est <- numeric(B)
for (b in 1:B) { x <- rep(NA_real_, n); while (anyNA(x)) { i <- is.na(x); x[i] <- back(loc + scl * rnorm(sum(i))) }
  est[b] <- luo(min(x), median(x), max(x), n) }
se_r <- sd(est); k <- mean((est - mean(est))^4) / mean((est - mean(est))^2)^2; mc_r <- se_r * sqrt((k - 1) / (4 * B))
pt <- luo(mn, md, mx, n); naive <- wan(mn, mx, n) / sqrt(n)
cat(sprintf("SE of converted mean: R %.6f (MC error %.4f)  page %.6f (MC error %.4f)  ratio %.4f\n", se_r, mc_r, js_se, js_mc, se_r / js_se))
n2 <- 200; hit <- 0; R <- 1500; tru <- exp(0.5)
for (r in 1:R) { x <- exp(rnorm(n2)); m <- luo(min(x), median(x), max(x), n2); s <- wan(min(x), max(x), n2) / sqrt(n2); hit <- hit + (abs(m - tru) <= 1.959963984540054 * s) }
cat(sprintf("coverage of Luo mean with SD/sqrt(n): R %.3f  page %.3f  diff %.3f\n", hit / R, js_cov, abs(hit / R - js_cov)))
ok1 <- abs(se_r - js_se) < 3 * sqrt(mc_r^2 + js_mc^2); ok2 <- abs(hit / R - js_cov) < 3 * sqrt(0.25 / R + 0.25 / js_R)
cat(if (ok1 && ok2) "MATCH 2/2\n" else sprintf("MISMATCH %d/2\n", ok1 + ok2))
