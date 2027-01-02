library(RBesT)
set.seed(1); x<-c(rbeta(600,8,32),rbeta(400,30,30)); f<-mixfit(x,type='beta',Nc=2,eps=2); length(attr(f,'traceLli')); tail(diff(attr(f,'traceLli')),1)  # run with a larger Neps/eps=6 and compare parameters
