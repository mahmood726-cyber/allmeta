library(RBesT)
p <- mixnorm(c(1,0,1), sigma=1); decision2S(0.9, 0, TRUE, link='log')(p, p)  # same as link='identity'
