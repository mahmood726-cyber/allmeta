library(RBesT)
fit <- gMAP(cbind(r, n-r) ~ 1 | study, family=binomial, data=AS, tau.dist='HalfNormal', tau.prior=1, beta.prior=2, REdist='t'); fit$fit.data$use_s2z  # 1, yet control is adapt_delta=0.95 and Stan's s2z is off
