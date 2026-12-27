library(RBesT)
library(RBesT)
g <- mixgamma(c(1, 6, 3), likelihood = 'exp')
c(moment = ess(g,'moment'), morita = ess(g,'morita'), elir = ess(g,'elir'))
