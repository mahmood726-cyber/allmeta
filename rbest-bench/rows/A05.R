library(RBesT)
library(RBesT)
m <- mixnorm(c(0.5, 0, 1e-4), c(0.5, 2e-4, 1e-4), sigma = 1)
p <- c(0.025, 0.1, 0.5, 0.9, 0.975)
pmix(m, qmix(m, p)) - p
