library(RBesT)
library(RBesT)
ms <- mixgamma(c(1, 0.5, 2))
ess(ms, 'elir')   # finite negative number, no warning
mx <- mixgamma(c(1, 0.5, 2), likelihood = 'exp')
ess(mx, 'elir')   # -0.5, negative ESS, no warning
