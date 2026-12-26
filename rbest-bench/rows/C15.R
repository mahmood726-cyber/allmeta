library(RBesT)
p1 <- mixnorm(rob=c(0.2,0,2), inf=c(0.8,2,2), sigma=5); b <- decision2S_boundary(p1,p1,50,50,decision2S(0.5,1.5,TRUE)); y1c <- b(0); dec <- decision2S(0.5,1.5,TRUE); dec(postmix(p1,m=y1c+1e-3,n=50), postmix(p1,m=0,n=50)); dec(postmix(p1,m=y1c-1e-3,n=50), postmix(p1,m=0,n=50))
