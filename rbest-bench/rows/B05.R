library(RBesT)
mixfit(rnorm(30), type='norm', Nc=1)  # assertion error N + Nc >= Ninit; mixfit(rnorm(30), type='norm', Nc=1, Ninit=10) # unused argument
