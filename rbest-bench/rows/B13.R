library(RBesT)
x<-c(rep(0,200),rnorm(800)); mixfit(x,type='norm',Nc=2)
