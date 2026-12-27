library(RBesT)
set.seed(1); x<-c(rbeta(999,2,10),0); f<-mixfit(x,type='beta',Nc=1); f
