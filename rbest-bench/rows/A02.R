library(RBesT)
library(RBesT)
for (ab in list(c(2,3), c(30,70), c(300,700), c(1.2,1.1))) print(ess(mixbeta(c(1,ab[1],ab[2])), 'elir') - sum(ab))
