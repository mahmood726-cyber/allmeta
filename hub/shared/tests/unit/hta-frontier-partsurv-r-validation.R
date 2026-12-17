# R reference for HTA frontierMeta.js PartitionedSurvival and SurvivalModelAveraging (base R).
# Partitioned survival: Weibull PFS and OS curves; life-years, QALYs and costs by the trapezoid rule
#   (half-cycle correction) and by start-of-cycle counting, discount factor (1 + r)^-t at the cycle
#   start; and the exact discounted life-years by integrate() for comparison.
# Model averaging: weights exp(-delta/2) from BIC or AIC; averaged survival; hazard of the averaged curve.
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
S <- function(t, shape, scale) exp(-(t / scale)^shape)
set.seed(20261224); out <- c()
for (i in 1:24) {
  cyc <- c(1, 0.5, 1 / 12)[1 + i %% 3]; H <- c(5, 10, 20, 40)[1 + i %% 4]; r <- c(0, 0.035, 0.06)[1 + (i %/% 3) %% 3]
  pf <- c(runif(1, 0.7, 1.6), runif(1, 1.5, 8)); os <- c(runif(1, 0.7, 1.6), pf[2] * runif(1, 1.2, 3))
  u <- c(runif(1, 0.6, 0.9), runif(1, 0.3, 0.6)); cst <- c(runif(1, 1000, 9000), runif(1, 500, 6000))
  n <- ceiling(H / cyc - 1e-9); t0 <- (0:(n - 1)) * cyc; t1 <- t0 + cyc; df <- (1 + r)^(-t0)
  tot <- function(hcc) {
    p <- if (hcc) (S(t0, pf[1], pf[2]) + S(t1, pf[1], pf[2])) / 2 else S(t0, pf[1], pf[2])
    o <- if (hcc) (S(t0, os[1], os[2]) + S(t1, os[1], os[2])) / 2 else S(t0, os[1], os[2])
    o <- pmax(o, p); pre <- sum(p * cyc * df); post <- sum((o - p) * cyc * df)
    c(pre, post, pre * u[1] + post * u[2], pre * cst[1] + post * cst[2])
  }
  exact_ly <- integrate(function(t) pmax(S(t, os[1], os[2]), S(t, pf[1], pf[2])) * (1 + r)^(-t), 0, n * cyc, rel.tol = 1e-10, subdivisions = 2000L)$value
  out <- c(out, paste0('{"id":"S', i, '","cycle":', num(cyc), ',"horizon":', H, ',"rate":', num(r), ',"pfs":', arr(pf), ',"os":', arr(os), ',"util":', arr(u), ',"cost":', arr(cst),
    ',"hcc":', arr(tot(TRUE)), ',"nohcc":', arr(tot(FALSE)), ',"exact_ly":', num(exact_ly), '}'))
}
av <- c()
for (i in 1:12) {
  k <- sample(2:5, 1); sh <- runif(k, 0.6, 2); sc <- runif(k, 2, 12); ic <- 400 + cumsum(c(0, runif(k - 1, 0, 6)))[sample(k)]
  w <- exp(-0.5 * (ic - min(ic))); w <- w / sum(w); tt <- c(0.5, 1, 3, 7, 15)
  Sm <- sapply(tt, function(t) sum(w * S(t, sh, sc)))
  hz <- sapply(tt, function(t) sum(w * dweibull(t, sh, sc)) / sum(w * pweibull(t, sh, sc, lower.tail = FALSE)))
  av <- c(av, paste0('{"shape":', arr(sh), ',"scale":', arr(sc), ',"ic":', arr(ic), ',"w":', arr(w), ',"t":', arr(tt), ',"S":', arr(Sm), ',"h":', arr(hz), '}'))
}
cat('{"reference":"base R ', as.character(getRversion()), '","cases":[\n', sep = ""); cat(paste(out, collapse = ",\n")); cat('\n],"averaging":[\n'); cat(paste(av, collapse = ",\n")); cat("\n]}\n")
