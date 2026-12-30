library(RBesT)
library(RBesT)
m <- mixbeta(c(0.5, 0.01, 0.02), c(0.5, 50, 50))
ess(m, 'morita')   # expected warning, none given
