library(RBesT)
p <- mixbeta(c(1,1,1)); dec <- decision2S(pc=c(0.5,0.5), qc=c(-0.15,0.10), lower.tail=c(FALSE,TRUE)); oc <- oc2S(p,p,20,20,dec); oc(0.1,0.05); oc(0.2,0.2)
