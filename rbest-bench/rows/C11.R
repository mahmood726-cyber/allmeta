library(RBesT)
d <- data.frame(study=1:5, y=c(20,25,30,22,28)); gMAP(y ~ 1 | study, family=poisson, data=d, tau.dist='HalfNormal', tau.prior=1)  # message prints default beta prior sd
