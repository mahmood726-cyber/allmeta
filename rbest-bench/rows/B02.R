library(RBesT)
set.seed(1); x<-c(rnorm(500),20); f<-mixfit(x,type='norm',Nc=1); logLik(f); sum(dmix(f,x,log=TRUE))
