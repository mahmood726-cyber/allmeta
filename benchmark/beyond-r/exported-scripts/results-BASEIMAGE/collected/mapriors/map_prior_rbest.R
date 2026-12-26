# Deterministic page model reproduced by RBesT gMAP (MCMC results vary; the seed below makes a rerun of this script identical).
library(RBesT)
set.seed(20261104)  # gMAP takes its MCMC seed from R
d <- data.frame(study = seq_len(8), r = c(15,22,18,25,12,30,20,28), n = c(80,120,95,150,70,175,110,160))
fit <- gMAP(cbind(r, n - r) ~ 1 | study, data = d, family = binomial, tau.dist = "HalfNormal", tau.prior = 1, beta.prior = matrix(c(0, 2), nrow = 1))
map_prior <- automixfit(fit)
robust_prior <- robustify(map_prior, weight = 0.2, mean = 0.5)
summary(map_prior)
summary(robust_prior)
qmix(robust_prior, c(0.025, 0.5, 0.975))
ess(robust_prior, method = "moment")
ess(robust_prior, method = "morita")
ess(robust_prior, method = "elir")
