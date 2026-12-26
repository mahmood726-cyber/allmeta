library(RBesT)
p <- mixbeta(c(1,1,1)); dec <- decision2S(0.5,-0.3,lower.tail=FALSE); oc2S(p,p,20,20,dec,eps=1e-4)(0.2,0.05)
