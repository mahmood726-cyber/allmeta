library(RBesT)
m<-gMAP(cbind(r,n-r)~1|study,data=AS,family=binomial,tau.dist='HalfNormal',tau.prior=1,beta.prior=2); mixfit(m,Nc=2)  # vs mixfit(sample(as.vector(...)))
