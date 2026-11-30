library(metafor)
stopifnot(as.character(packageVersion('metafor')) == '5.2.1')
cat('metafor', as.character(packageVersion('metafor')), '\n')
writeLines(deparse(metafor:::gosh.rma), '_cx/gosh-r-source.txt')
yi <- c(-0.7, 0.1, 0.9, -0.2)
vi <- c(0.04, 0.09, 0.16, 0.0625)
records <- list()
for (method in c('FE','DL')) {
  fit <- rma(yi, vi, method=method)
  g <- gosh(fit, progbar=FALSE)
  records[[method]] <- list(res=g$res, incl=g$incl)
  capture.output(print(g), file=paste0('_cx/print-',method,'.txt'))
}
two <- gosh(rma(yi[1:2], vi[1:2], method='DL'), progbar=FALSE)
small <- gosh(rma(yi,vi,method='DL'), subsets=7, seed=42, progbar=FALSE)
repeat.small <- gosh(rma(yi,vi,method='DL'), subsets=7, seed=42, progbar=FALSE)
stopifnot(identical(small$incl, repeat.small$incl))
prob <- lapply(c(2,4,16,100), function(k) dbinom(1:k,k,.5)/(1-2^-k))
names(prob) <- c('2','4','16','100')
large <- gosh(rma(rep(yi,4),rep(vi,4),method='DL'), subsets=80,seed=42,progbar=FALSE)
jsonlite::write_json(list(version=as.character(packageVersion('metafor')),yi=yi,vi=vi,large=list(res=large$res,incl=large$incl),
  records=records,two=list(res=two$res,incl=two$incl),small=list(res=small$res,incl=small$incl),
  seedRepeat=identical(small$incl,repeat.small$incl),prob=prob),
  'gosh/tests/fixtures/p30-oracle.json', digits=17, pretty=TRUE, auto_unbox=TRUE, dataframe='rows')

# Accepted/refused input evidence, restricted to the existing positive-SE interface.
edge <- list()
for (n in c(1,2,2.5,3.5,15,16)) {
 edge[[as.character(n)]] <- tryCatch(nrow(gosh(rma(yi,vi,method='DL'),subsets=n,seed=42,progbar=FALSE)$res), error=function(e) conditionMessage(e))
}
jsonlite::write_json(edge,'gosh/tests/fixtures/p30-inputs.json',auto_unbox=TRUE,pretty=TRUE)
