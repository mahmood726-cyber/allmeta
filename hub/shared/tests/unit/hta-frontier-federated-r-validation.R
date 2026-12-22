# R reference for HTA frontierMeta.js FederatedMetaAnalysis.
# distributedMA: metafor rma(method = "DL") on site means with variance / n.
# differentiallyPrivateMA: standard error of the inverse-variance mean of site means that each carry
# Laplace(scale = sensitivity / epsilon) noise: closed form, and a 200000-draw simulation of it.
suppressMessages(library(metafor))
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
set.seed(20261218)
out <- character(0)
for (i in 1:40) {
  k <- c(2, 3, 4, 6, 9, 12)[1 + i %% 6]
  n <- round(exp(runif(k, log(20), log(if (i %% 2) 400 else 20000))))
  variance <- runif(k, 0.5, 9) * c(1, 1e-4, 100)[1 + i %% 3]
  tau <- c(0, 0.2, 1)[1 + (i %/% 3) %% 3] * sqrt(mean(variance / n))
  m <- c(0, 5, -120)[1 + i %% 3] + rnorm(k, 0, tau) + rnorm(k, 0, sqrt(variance / n))
  vi <- variance / n
  f <- rma(m, vi, method = "DL")
  eps <- c(0.3, 1, 3)[1 + i %% 3]
  w <- 1 / vi; scale <- 1 / eps; nv <- 2 * scale^2
  se_closed <- sqrt(1 / sum(w) + nv * sum(w^2) / sum(w)^2)
  B <- 200000
  u <- matrix(runif(B * k) - 0.5, B, k)
  lap <- -scale * sign(u) * log(1 - 2 * abs(u))
  ystar <- matrix(rnorm(B * k, 0, rep(sqrt(vi), each = B)), B, k) + lap
  se_sim <- sd(as.vector(ystar %*% w) / sum(w))
  out <- c(out, paste0('{"id":"F', i, '","n":', arr(n), ',"mean":', arr(m), ',"variance":', arr(variance),
    ',"dl":{"b":', num(f$beta[1]), ',"se":', num(f$se), ',"ci":', arr(c(f$ci.lb, f$ci.ub)), ',"tau2":', num(f$tau2), ',"I2":', num(f$I2),
    ',"weights":', arr(weights(f) / 100), '},"dp":{"epsilon":', num(eps), ',"se_closed":', num(se_closed), ',"se_sim":', num(se_sim), '}}'))
}
cat('{"reference":"metafor ', as.character(packageVersion("metafor")), ' rma(method=DL); closed form and 200000-draw simulation for the Laplace-noise SE; R ', as.character(getRversion()), '","cases":[\n', sep = "")
cat(paste(out, collapse = ",\n")); cat("\n]}\n")
