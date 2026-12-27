library(RBesT)
library(RBesT)
m <- mixbeta(c(1, 10, 1 + 1e-8))
ess(m, 'elir')   # package value ~1.0000034 (by emulation); exact is 11.00000001
ess(mixbeta(c(1, 10, 1.01)), 'elir')  # ~11.01, i.e. a+b
