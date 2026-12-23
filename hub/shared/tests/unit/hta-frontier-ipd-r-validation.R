# HTA Pro IPDMetaAnalysis (frontierMeta.js) reference: lm / glm with fixed study intercepts (one-stage),
# per-study lm / glm then metafor rma REML (two-stage). Prints JSON.
num <- function(x) { if (length(x) == 0 || is.null(x)) return("null"); ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g")) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")
suppressMessages(library(metafor))
set.seed(20261216)
out <- character(0)
for (i in 1:60) {
  binary <- i %% 2 == 0
  k <- sample(2:8, 1); ncov <- c(0, 0, 1, 2)[1 + i %% 4]
  scale <- c(1, 1, 1e-3, 1e4)[1 + (i %/% 4) %% 4]
  n_k <- sample(12:60, k, replace = TRUE)
  study <- rep(paste0("S", 1:k), n_k); N <- length(study)
  trt <- rbinom(N, 1, 0.5)
  for (s in unique(study)) { idx <- which(study == s); if (length(unique(trt[idx])) < 2) trt[idx[1:2]] <- c(0, 1) }
  x1 <- round(rnorm(N, 50, 10), 1); x2 <- round(runif(N), 3)
  a <- rnorm(k)[as.integer(factor(study, levels = paste0("S", 1:k)))]; te <- rnorm(k, 0.5, 0.3)[as.integer(factor(study, levels = paste0("S", 1:k)))]
  lin <- a + te * trt + 0.02 * (x1 - 50) + 0.5 * x2
  if (binary) { y <- rbinom(N, 1, plogis(lin - 0.3))
    for (s in unique(study)) for (g in 0:1) { idx <- which(study == s & trt == g); if (length(unique(y[idx])) < 2) { y[idx[1]] <- 0; y[idx[2]] <- 1 } }
  } else y <- signif((lin + rnorm(N)) * scale, 8)
  d <- data.frame(study, trt, y, x1, x2)
  covs <- c("x1", "x2")[seq_len(ncov)]
  f <- as.formula(paste("y ~ trt", if (ncov) paste("+", paste(covs, collapse = "+")) else "", "+ factor(study)"))
  if (binary) { m <- glm(f, family = binomial, data = d, control = glm.control(epsilon = 1e-13, maxit = 100)); co <- summary(m)$coefficients; crit <- qnorm(0.975); pcol <- 4; s2 <- NA
  } else { m <- lm(f, data = d); co <- summary(m)$coefficients; crit <- qt(0.975, m$df.residual); s2 <- summary(m)$sigma^2 }
  nm <- c("trt", covs)
  one <- sprintf('"one":{"names":%s,"est":%s,"se":%s,"ci":%s,"p":%s,"sigma2":%s,"logLik":%s,"aic":%s,"bic":%s}', sarr(nm), arr(co[nm, 1]), arr(co[nm, 2]),
    arr(co["trt", 1] + c(-1, 1) * crit * co["trt", 2]), num(co["trt", 4]), num(s2), num(as.numeric(logLik(m))), num(AIC(m)), num(BIC(m)))
  yi <- vi <- numeric(k)
  for (j in 1:k) { ds <- d[d$study == paste0("S", j), ]
    if (binary) { ms <- glm(y ~ trt, family = binomial, data = ds, control = glm.control(epsilon = 1e-13, maxit = 100)) } else ms <- lm(y ~ trt, data = ds)
    yi[j] <- coef(ms)[2]; vi[j] <- vcov(ms)[2, 2] }
  sc <- sqrt(mean(vi)); r <- rma(yi / sc, vi / sc^2, method = "REML", control = list(threshold = 1e-13, maxiter = 10000, stepadj = 0.5))
  two <- sprintf('"two":{"yi":%s,"vi":%s,"mu":%s,"se":%s,"ci":%s,"p":%s,"tau2":%s,"Q":%s,"Qp":%s,"I2ht":%s}', arr(yi), arr(vi), num(r$beta[1] * sc), num(r$se * sc),
    arr(c(r$ci.lb, r$ci.ub) * sc), num(r$pval), num(r$tau2 * sc^2), num(r$QE), num(r$QEp), num(max(0, (r$QE - (k - 1)) / r$QE * 100)))
  out <- c(out, sprintf('{"id":"I%d","binary":%s,"covs":%s,"study":%s,"trt":%s,"y":%s,"x1":%s,"x2":%s,%s,%s}', i, tolower(binary), if (ncov) sarr(covs) else "[]",
    sarr(study), arr(trt), arr(y), arr(x1), arr(x2), one, two))
}
cat('{"r":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","cases":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
