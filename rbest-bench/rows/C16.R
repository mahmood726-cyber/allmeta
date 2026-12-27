library(RBesT)
p <- mixnorm(c(1,-1.5,0.1), sigma=2); oc2S(p,p,10,10,decision2S(0.975,0,FALSE),family=binomial())(-1.5,-1.5)
