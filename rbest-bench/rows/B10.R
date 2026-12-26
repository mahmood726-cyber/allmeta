library(RBesT)
set.seed(1); x<-rbeta(2000,2,8); a<-mixfit(x,'beta',Nc=3,eps=2); b<-mixfit(rev(x),'beta',Nc=3,eps=2); logLik(a); logLik(b)
