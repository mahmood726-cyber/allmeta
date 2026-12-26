library(RBesT)
library(RBesT)
robustify(mixgamma(c(1,2,4)), 0.1, mean = 0)
robustify(mixnorm(c(1,0,1), sigma=1), 0.1, mean = 0, n = 0)
