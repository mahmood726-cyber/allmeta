library(RBesT)
p <- mixbeta(c(1,1,1)); b <- decision2S_boundary(p,p,20,20,decision2S(0.5,-0.9,lower.tail=FALSE)); b(0:20)  # decision is TRUE for every y1,y2
