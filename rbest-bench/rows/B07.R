library(RBesT)
set.seed(1); f<-mixfit(rgamma(500,5,2),type='gamma',Nc=1); likelihood(f); ess(f)
