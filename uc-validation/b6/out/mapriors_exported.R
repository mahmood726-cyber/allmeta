# Deterministic page model reproduced by RBesT gMAP (MCMC results vary; the seed below makes a rerun of this script identical).
library(RBesT)
set.seed(20261104)  # gMAP takes its MCMC seed from R
d <- data.frame(study = seq_len(8), r = c(23,12,19,9,39,6,9,10), n = c(107,44,51,39,139,20,78,35))
fit <- gMAP(cbind(r, n - r) ~ 1 | study, data = d, family = binomial, tau.dist = "HalfNormal", tau.prior = 1, beta.prior = matrix(c(0, 2), nrow = 1))
map_prior <- automixfit(fit)
robust_prior <- robustify(map_prior, weight = 0.2, mean = 0.5)
summary(map_prior)
summary(robust_prior)
qmix(robust_prior, c(0.025, 0.5, 0.975))
ess(robust_prior, method = "moment")
ess(robust_prior, method = "morita")
ess(robust_prior, method = "elir")
