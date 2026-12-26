library(RBesT)
fit <- gMAP(cbind(r, n-r) ~ 1 | study, family=binomial, data=AS, tau.dist='HalfNormal', tau.prior=1, beta.prior=2); fit$theta.strat[,'se']
