## Truthcert1 bootstrap functions (bootstrapMetaAnalysis: DerSimonian-Laird; bcaBootstrapCI: REML), neither reachable
## from the page today. Reference: the boot package's own interval code (boot:::perc.ci, boot:::bca.ci) applied to
## the same resamples. Resampled study indices come from a Park-Miller generator written identically in the test
## (s <- 16807 s mod 2^31-1; index = floor(k s / (2^31-1))), so both sides bootstrap the same resamples.
## Prints truthcert1-bootstrap-r-validation.json.
suppressMessages({library(metafor); library(boot)})
set.seed(20261217)
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
pm_idx <- function(seed, B, k) { s <- seed; out <- matrix(0L, B, k); for (b in 1:B) for (j in 1:k) { s <- (s * 16807) %% 2147483647; out[b, j] <- floor(k * (s / 2147483647)) + 1L }; out }
dl <- function(y, v) { w <- 1 / v; fe <- sum(w * y) / sum(w); Q <- sum(w * (y - fe)^2); t2 <- max(0, (Q - (length(y) - 1)) / (sum(w) - sum(w^2) / sum(w))); W <- 1 / (v + t2); c(sum(W * y) / sum(W), sqrt(1 / sum(W)), t2) }
reml <- function(y, v) { f <- tryCatch(rma(y, v, method = "REML", control = list(maxiter = 1000, stepadj = 0.5)), error = function(e) NULL); if (is.null(f)) NA else as.numeric(f$beta) }
fake <- function(t0, t, k) structure(list(t0 = t0, t = matrix(t), R = length(t), data = 1:k, seed = 1, statistic = function(d, i) 0, sim = "ordinary", stype = "i", strata = rep(1, k), weights = rep(1 / k, k), call = quote(boot(data = 1:k, statistic = f, R = R))), class = "boot")
out <- character(0)
for (i in 1:5) { reml_case <- i > 3; k <- c(8, 12, 20, 7, 10)[i]; B <- if (reml_case) 400 else 2000; seed <- 1000 + i
  v <- round(runif(k, 0.01, 0.25), 4); y <- round(rnorm(k, runif(1, -0.6, 0.6), sqrt(v + runif(1, 0, 0.2))), 4)
  est <- function(yy, vv) if (reml_case) reml(yy, vv) else dl(yy, vv)[1]
  I <- pm_idx(seed, B, k); t0 <- est(y, v); ts <- apply(I, 1, function(ix) est(y[ix], v[ix]))
  jk <- sapply(1:k, function(j) est(y[-j], v[-j])); L <- (k - 1) * (mean(jk) - jk)
  bo <- fake(t0, ts, k); pc <- boot:::perc.ci(ts, 0.95)[4:5]; bc <- boot:::bca.ci(bo, conf = 0.95, index = 1, t0 = t0, t = ts, L = L)[4:5]
  z0 <- qnorm(sum(ts < t0) / B); a <- sum(L^3) / (6 * sum(L^2)^1.5)
  st <- if (reml_case) c(NA, NA) else { se0 <- dl(y, v)[2]; tt <- apply(I, 1, function(ix) { d <- dl(y[ix], v[ix]); (d[1] - t0) / d[2] }); t0 - se0 * as.numeric(quantile(tt, c(0.975, 0.025), type = 7)) }
  out <- c(out, sprintf('{"id":"BS%d","engine":"%s","yi":%s,"vi":%s,"seed":%d,"B":%d,"theta":%s,"n_failed":%d,"se_boot":%s,"percentile":%s,"bca":%s,"z0":%s,"accel":%s,"studentized":%s}',
    i, if (reml_case) "bcaBootstrapCI" else "bootstrapMetaAnalysis", arr(y), arr(v), seed, B, num(t0), sum(is.na(ts)), num(sd(ts)), arr(pc), arr(bc), num(z0), num(a), arr(st)))
}
cat('{"r_version":"', R.version.string, '","boot":"', as.character(packageVersion("boot")), '","metafor":"', as.character(packageVersion("metafor")), '",\n"cases":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
