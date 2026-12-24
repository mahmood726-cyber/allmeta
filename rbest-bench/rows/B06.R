library(RBesT)
set.seed(1); x<-rnorm(2000); mixfit(x,type='norm',Nc=3,Niter.max=3)  # no 'Maximum number of iterations reached' warning
