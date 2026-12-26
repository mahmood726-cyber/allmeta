# R reference for HTA frontierMeta.js PopulationAdjustment.
# maicAnalysis: method-of-moments weights (Signorovitch 2010) by optim BFGS as in NICE DSU TSD18
#   Appendix D, effective sample size, weighted mean, and its sandwich (HC0) standard error.
# stcAnalysis: the lm coefficients the page returns.
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
set.seed(20261223); out <- c()
for (i in 1:24) {
  n <- c(60, 150, 400)[1 + i %% 3]; p <- 1 + i %% 3
  X <- cbind(age = rnorm(n, 60, 9), male = rbinom(n, 1, 0.55), bmi = rnorm(n, 27, 4))[, 1:p, drop = FALSE]
  y <- 1 + 0.03 * X[, 1] + rnorm(n, 0, c(1, 0.02, 30)[1 + i %% 3]) + (if (p > 1) 0.4 * X[, 2] else 0)
  target <- colMeans(X) + c(2.5, 0.08, 1)[1:p] * c(1, -1, 0.3)[1 + i %% 3]
  Xc <- sweep(X, 2, target)
  # NICE DSU TSD18 Appendix D: method-of-moments weights by BFGS
  objfn <- function(a1) sum(exp(Xc %*% a1)); gradfn <- function(a1) colSums(sweep(Xc, 1, exp(Xc %*% a1), "*"))
  o <- optim(rep(0, p), objfn, gradfn, method = "BFGS", control = list(reltol = 1e-15, maxit = 5000))
  w <- as.numeric(exp(Xc %*% o$par)); wn <- w / sum(w) * n
  ess <- sum(w)^2 / sum(w^2); m <- sum(w * y) / sum(w)
  se_sand <- sqrt(sum(w^2 * (y - m)^2)) / sum(w)             # sandwich (HC0) SE of the weighted mean, as TSD18 uses
  trt <- rbinom(n, 1, 0.5); y2 <- y + 0.5 * sd(y) * trt; fit <- lm(y2 ~ trt + X)
  agg_mean <- m - 0.3 * sd(y); agg_se <- sd(y) / sqrt(200)
  out <- c(out, paste0('{"id":"P', i, '","covs":["', paste(colnames(X), collapse = '","'), '"],"X":[', paste(apply(X, 2, arr), collapse = ","), '],"y":', arr(y), ',"trt":', arr(trt), ',"y2":', arr(y2), ',"lm":', arr(coef(fit)), ',"r2":', num(summary(fit)$r.squared), ',"target":', arr(target),
    ',"agg_mean":', num(agg_mean), ',"agg_se":', num(agg_se), ',"w":', arr(wn), ',"ess":', num(ess), ',"mean":', num(m), ',"se_sandwich":', num(se_sand),
    ',"diff":', num(m - agg_mean), ',"diff_se":', num(sqrt(se_sand^2 + agg_se^2)), ',"balance":', arr(colSums(w * X) / sum(w)), '}'))
}
cat('{"reference":"base R ', as.character(getRversion()), ' optim BFGS following NICE DSU TSD18 Appendix D; sandwich (HC0) standard error of the weighted mean","cases":[\n', sep = ""); cat(paste(out, collapse = ",\n")); cat("\n]}\n")
