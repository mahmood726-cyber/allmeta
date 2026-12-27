library(RBesT)
X<-matrix(c(rep(0.5,20),rep(0.51,20)),ncol=1); RBesT:::knn(X,K=3,init=list(mu=matrix(c(0.5,0.6,0.9),ncol=1),p=rep(1/3,3)))$center
