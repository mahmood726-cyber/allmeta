# multivariate-ma: estimators (REML, ML, MM, VC), BLUPs, random-effect deviations and residuals
# R >= 4.6 with mvmeta, mixmeta, metafor. Level 95%.
# g_floor_active: FALSE  (TRUE when mvmeta's sqrt(.Machine$double.eps) eigenvalue floor raised an eigenvalue of the MM or VC between-study covariance)
library(mvmeta); library(mixmeta); library(metafor)
y1 <- c(0.47, 0.2, 0.4, 0.26, 0.56)
v1 <- c(0.0075, 0.0057, 0.0021, 0.0029, 0.0148)
y2 <- c(-0.32, -0.6, -0.12, -0.31, -0.39)
v2 <- c(0.0077, 0.0008, 0.0014, 0.0015, 0.0304)
cv <- c(0.003, 0.0009, 0.0007, 0.0009, 0.0072)
k <- length(y1); level <- 95
Y <- cbind(o1 = y1, o2 = y2); Svech <- cbind(v1, cv, v2)
S <- lapply(seq_len(k), function(i) matrix(c(v1[i], cv[i], cv[i], v2[i]), 2))
# Between-study covariances: the page's REML and ML estimates, full precision (column-major).
G_REML <- matrix(c(0.01173302531124633, 0.01191596341189918, 0.01191596341189918, 0.032651332311619305), 2, 2)
G_ML <- matrix(c(0.007001998501092458, 0.00946066480784861, 0.00946066480784861, 0.02614451730808722), 2, 2)
# Cross-check (optional): re-fit in R. At a covariance boundary the optimiser can stop slightly elsewhere.
# print(mvmeta(Y ~ 1, S = S, method = "reml")$Psi - G_REML); print(mvmeta(Y ~ 1, S = S, method = "ml")$Psi - G_ML)
# An mvmeta object at a given G: GLS means at S + G; blup() reads only Psi, coefficients and vcov from it.
at_G <- function(G) {
  fg <- mvmeta(Y ~ 1, S = lapply(S, function(s) s + G), method = "fixed")
  o <- mvmeta(Y ~ 1, S = S, method = "mm"); o$Psi <- G; o$coefficients[] <- as.numeric(coef(fg)); o$vcov[] <- unname(vcov(fg))
  list(means = fg, obj = o)
}
mlLogLik <- function(G) { mu <- as.numeric(coef(at_G(G)$means))
  sum(sapply(seq_len(k), function(i) { V <- S[[i]] + G; r <- Y[i, ] - mu; -0.5 * (as.numeric(determinant(V, logarithm = TRUE)$modulus) + drop(crossprod(r, solve(V, r)))) - log(2 * pi) })) }
fits <- list(REML = at_G(G_REML), ML = if (!is.null(G_ML)) at_G(G_ML),
             MM = list(obj = mvmeta(Y ~ 1, S = S, method = "mm")), VC = list(obj = mvmeta(Y ~ 1, S = S, method = "vc")))
for (m in names(fits)) {
  f <- fits[[m]]; if (is.null(f)) next; o <- f$obj; cat("\n====", m, "\n"); print(o$Psi)
  print(summary(if (is.null(f$means)) o else f$means, ci.level = level / 100)$coefficients)
  if (m == "ML") print(c(ML.logLik = mlLogLik(G_ML)))
  if (m %in% c("MM", "VC")) print(c(negeigen = o$negeigen)); if (m == "VC") print(c(niter = o$niter, converged = o$converged))
  print(mvmeta::blup(o, se = TRUE, pi = TRUE, vcov = TRUE, pi.level = level / 100))
  mx <- mixmeta(Y, Svech, method = "reml"); mx$Psi <- o$Psi; mx$coefficients[] <- as.numeric(coef(o))
  print(mixmeta::blup(mx, type = "residual", se = TRUE))  # random-effect deviations
}
rho <- if (all(diag(G_REML) > 0)) max(-1, min(1, G_REML[1, 2] / (sqrt(G_REML[1, 1]) * sqrt(G_REML[2, 2])))) else 0
long <- data.frame(study = rep(seq_len(k), each = 2), outcome = factor(rep(c("o1", "o2"), k)), yi = as.vector(t(Y)))
r1 <- rma.mv(yi, bldiag(S), mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN", data = long, tau2 = diag(G_REML), rho = rho)
print(cbind(raw = residuals(r1, type = "response"), pearson = residuals(r1, type = "pearson")))
print(rstandard(r1)); print(rstandard(r1, cluster = study)$cluster)  # standardized residuals, per-study X2
