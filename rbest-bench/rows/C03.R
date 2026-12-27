library(RBesT)
p1 <- mixnorm(c(1,-1,0.3), sigma=1); p2 <- mixnorm(c(1,-1,0.3), sigma=1); dec <- decision2S(0.975,0,FALSE); oc2S(p1,p2,20,20,dec,family=gaussian('log'),sigma1=1,sigma2=1)
