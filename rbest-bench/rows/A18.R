library(RBesT)
library(RBesT)
m1 <- mixnorm(c(.5,0,1), c(.5,1,1), sigma = 1)
k <- 1e-4
m2 <- mixnorm(c(.5,0,k), c(.5,k,k), sigma = k)
c(ess(m1,'morita'), ess(m2,'morita'))
