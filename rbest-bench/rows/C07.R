library(RBesT)
b <- decision2S_boundary(mixgamma(c(1,10,10),param='mn'), mixgamma(c(1,10,10),param='mn'), 10, 10, decision2S(0.99, 1.5, FALSE)); b(0:5)
