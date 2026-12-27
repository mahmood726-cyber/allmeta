library(RBesT)
fit <- gMAP(cbind(r, n-r) ~ 1 | study, family=binomial, data=AS, tau.dist='HalfNormal', tau.prior=1, beta.prior=2); pr <- predict(fit, data.frame(study='new'), type='link'); m <- mixfit(pr, Nc=1); sigma(m[[1]])
