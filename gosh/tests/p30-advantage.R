library(metafor)
stopifnot(as.character(packageVersion('metafor'))=='5.2.1')
x <- rma(c(-.7,.1,.9,-.2),c(.04,.09,.16,.0625),method='DL')
set.seed(123)
before <- .Random.seed
g <- gosh(x,subsets=7,seed=42,progbar=FALSE)
stopifnot(!identical(before,.Random.seed))
cat('metafor 5.2.1: gosh(seed=42) changes the session-global .Random.seed.\n')
