library(RBesT)
d <- data.frame(study=1:4, y=c(1000.1,999.9,1000.05,999.95), se=0.05, w=100); gMAP(cbind(y,se) ~ 1 | study, weights=w, family=gaussian, data=d, tau.dist='HalfNormal', tau.prior=0.5)
