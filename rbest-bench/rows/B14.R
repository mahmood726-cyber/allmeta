library(RBesT)
set.seed(1); X<-cbind(rnorm(500),rnorm(500,5)); RBesT:::EM_msmm(X,Nc=2,verbose=FALSE)$center
