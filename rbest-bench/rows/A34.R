library(RBesT)
library(RBesT)
g <- mixgamma(c(1, 1, 0.01))
ess(g, 'morita', eps = 1e-4); ess(g, 'morita', eps = 1e-10)
