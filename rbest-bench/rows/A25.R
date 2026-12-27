library(RBesT)
library(RBesT)
r1 <- robustify(mixnorm(c(1,0,1)), 0.1, mean = 0, sigma = 2)
sigma(r1)        # NULL
r2 <- robustify(mixnorm(c(1,0,1), sigma = 5), 0.1, mean = 0, sigma = 2)
c(sigma(r2), r2[3, 'robust'])
