# multivariate-ma: heterogeneity, common-effect fit, fit statistics and further inference
# R >= 4.6 with mvmeta, mixmeta, metafor. Confidence level 95%.
library(mvmeta); library(mixmeta); library(metafor)
y1 <- c(0.47, 0.2, 0.4, 0.26, 0.56)
v1 <- c(0.0075, 0.0057, 0.0021, 0.0029, 0.0148)
y2 <- c(-0.32, -0.6, -0.12, -0.31, -0.39)
v2 <- c(0.0077, 0.0008, 0.0014, 0.0015, 0.0304)
cv <- c(0.003, 0.0009, 0.0007, 0.0009, 0.0072)
k <- length(y1); level <- 95
Y <- cbind(o1 = y1, o2 = y2); Svech <- cbind(v1, cv, v2)
S <- lapply(seq_len(k), function(i) matrix(c(v1[i], cv[i], cv[i], v2[i]), 2))
# Between-study covariance G: the page's bivariate REML estimate, full precision (column-major).
G <- matrix(c(0.01173302531124633, 0.01191596341189918, 0.01191596341189918, 0.032651332311619305), 2, 2)
# Cross-check (optional): re-fit G in R. At a covariance boundary the optimiser can stop slightly elsewhere.
# re <- mvmeta(Y ~ 1, S = S, method = "reml", bscov = "unstr"); print(re$Psi - G)
fe <- mvmeta(Y ~ 1, S = S, method = "fixed")
print(summary(fe, ci.level = level / 100))          # common-effect fit
sm <- summary(mixmeta(Y, Svech, method = "fixed")); print(sm$qstat[c("Q", "df", "pvalue")]); print(sm$i2stat)
rho <- if (all(diag(G) > 0)) G[1, 2] / (sqrt(G[1, 1]) * sqrt(G[2, 2])) else 0
long <- data.frame(study = rep(seq_len(k), each = 2), outcome = factor(rep(c("o1", "o2"), k)), yi = as.vector(t(Y)))
V <- bldiag(S)
m1 <- rma.mv(yi, V, mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN", data = long, tau2 = diag(G), rho = rho, level = level)
print(m1); print(cov2cor(vcov(m1)))                 # random-effects means at the chosen level, correlation of pooled means
print(c(QM = m1$QM, df = m1$QMdf[1], p = m1$QMp))  # omnibus Wald test
print(anova(m1, X = c(1, -1))); print(predict(m1, newmods = c(1, -1)))  # contrast outcome 1 - outcome 2
m2 <- rma.mv(yi, V, mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN", data = long, tau2 = diag(G), rho = rho, test = "t", dfs = k - 1, level = level)
print(predict(m2, newmods = diag(2), tau2.levels = c(1, 2)))  # prediction intervals, t with k - 1 df
# Fit statistics at G (metafor fitstats definitions; 5 parameters: 2 means + 3 between-study covariance parameters).
ll <- as.numeric(logLik(m1)); n <- 2 * k - 2; parms <- 5; mx <- max(n, parms + 2)
fitstat <- c(logLik = ll, deviance = -2 * ll, AIC = -2 * ll + 2 * parms, BIC = -2 * ll + parms * log(n), AICc = -2 * ll + 2 * parms * mx / (mx - parms - 1))
print(fitstat); print(c(parms = parms, df.residual = n))
# Cross-check (optional): metafor's own REML fit and fitstats (a re-fit; may differ slightly at a boundary).
# m3 <- rma.mv(yi, V, mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN", data = long, method = "REML"); print(fitstats(m3))
