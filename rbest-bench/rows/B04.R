library(RBesT)
set.seed(1); x<-c(rbeta(600,8,32),rbeta(400,30,30)); f<-mixfit(x,type='beta',Nc=2,constrain_gt1=FALSE); logLik(f)  # compare with exact M-step
