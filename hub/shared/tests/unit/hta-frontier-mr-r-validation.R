# SPDX-License-Identifier: GPL-3.0-only
# Ported in part or in full from: MendelianRandomization 0.10.0 (GPL-2 | GPL-3).
# Not covered by allmeta's MIT licence. Details: NOTICE.
# R reference for HTA frontierMeta.js MendelianRandomizationMA (ivw, mrEgger, weightedMedian).
# Base R only.  IVW and MR-Egger follow TwoSampleMR (mr_ivw, mr_ivw_fe, mr_egger_regression):
# weighted lm, SE divided by min(1, sigma) (random) or by sigma (fixed), IVW normal, Egger t(n - 2).
# I2_GX and the weighted median are the MendelianRandomization 0.10 formulas; weighted.median and
# weighted.median.boot.se below are copied from that package's R/mr_median-methods.R.
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
weighted.median <- function(theta, weights){
  theta.sorted <- theta[order(theta)]
  weights.sorted <- weights[order(theta)]
  cumsum <- cumsum(weights.sorted) - 0.5*weights.sorted
  cumsum <- cumsum/sum(weights.sorted)
  k <- length(which(cumsum < 0.5))
  ratio <- (0.5 - cumsum[k])/(cumsum[k+1] - cumsum[k])
  theta.sorted[k] + (theta.sorted[k+1] - theta.sorted[k])*ratio
}
weighted.median.boot.se <- function(Bx, By, Bxse, Byse, weights, iter){
  med <- numeric(iter); snps <- length(By)
  for(i in 1:iter){
    Bx.boot <- rnorm(snps, mean = Bx, sd = Bxse)
    By.boot <- rnorm(snps, mean = By, sd = Byse)
    med[i] <- weighted.median(By.boot/Bx.boot, weights)
  }
  sd(med)
}
set.seed(20261217)
out <- character(0)
for (i in 1:48) {
  k <- c(3, 4, 5, 7, 10, 15, 25, 40)[1 + i %% 8]
  theta <- c(0.4, -0.25, 0, 1.2)[1 + (i %/% 8) %% 4]
  bxse <- runif(k, 0.004, 0.012)
  bx <- runif(k, 0.08, 0.3) * (if (i %% 3 == 0) sample(c(-1, 1), k, TRUE) else 1)
  byse <- runif(k, 0.01, 0.04)
  het <- c(0, 0, 0.03, 0.08)[1 + i %% 4]          # 0: no pleiotropy (often under-dispersed)
  by <- theta * bx + rnorm(k, 0, byse) + rnorm(k, 0, het) + (if (i %% 5 == 0) 0.02 else 0)
  if (i %% 6 == 0) by[1] <- by[1] + 0.3          # one gross outlier
  w <- 1 / byse^2
  f <- summary(lm(by ~ -1 + bx, weights = w))
  b <- f$coef[1, 1]
  se_fe <- f$coef[1, 2] / f$sigma; se_re <- f$coef[1, 2] / min(1, f$sigma)
  Q <- f$sigma^2 * (k - 1); Qp <- pchisq(Q, k - 1, lower.tail = FALSE)
  # Egger, oriented to a positive exposure association
  s <- sign(bx); ax <- abs(bx); ay <- by * s
  e <- summary(lm(ay ~ ax, weights = w))
  eb <- e$coef[2, 1]; ese <- e$coef[2, 2] / min(1, e$sigma)
  ei <- e$coef[1, 1]; eise <- e$coef[1, 2] / min(1, e$sigma)
  tq <- qt(0.975, k - 2)
  gQ <- sum((bxse/byse)^-2 * (ax/byse - weighted.mean(ax/byse, w = (bxse/byse)^-2))^2)
  isq <- max(0, (gQ - (k - 1)) / gQ)
  wt <- (bx / byse)^2
  wm <- weighted.median(by / bx, wt)
  wmse <- weighted.median.boot.se(bx, by, bxse, byse, wt, 20000)
  out <- c(out, paste0('{"id":"M', i, '","bx":', arr(bx), ',"bxse":', arr(bxse), ',"by":', arr(by), ',"byse":', arr(byse),
    ',"ivw":{"b":', num(b), ',"se_fe":', num(se_fe), ',"p_fe":', num(2 * pnorm(-abs(b / se_fe))),
    ',"se_re":', num(se_re), ',"p_re":', num(2 * pnorm(-abs(b / se_re))), ',"Q":', num(Q), ',"Qp":', num(Qp), ',"I2":', num(max(0, (Q - (k - 1)) / Q * 100)), '}',
    ',"egger":{"b":', num(eb), ',"se":', num(ese), ',"ci":', arr(eb + c(-1, 1) * tq * ese), ',"p":', num(2 * pt(-abs(eb / ese), k - 2)),
    ',"int":', num(ei), ',"int_se":', num(eise), ',"int_ci":', arr(ei + c(-1, 1) * tq * eise), ',"int_p":', num(2 * pt(-abs(ei / eise), k - 2)), ',"isq_gx":', num(isq), '}',
    ',"wm":{"b":', num(wm), ',"se_boot20000":', num(wmse), '}}'))
}
cat('{"reference":"base R ', as.character(getRversion()), ' lm following TwoSampleMR; MendelianRandomization 0.10 weighted.median, weighted.median.boot.se (20000 draws) and I2_GX formulas","cases":[\n', sep = "")
cat(paste(out, collapse = ",\n")); cat("\n]}\n")
