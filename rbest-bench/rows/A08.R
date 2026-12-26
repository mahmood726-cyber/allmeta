library(RBesT)
library(RBesT)
bb <- preddist(mixbeta(c(1, 1, 200)), n = 200)
pmix(bb, 150, lower.tail = FALSE)
sum(dmix(bb, 151:200))   # reference summed directly
pmix(bb, 150, lower.tail = FALSE, log.p = TRUE)
