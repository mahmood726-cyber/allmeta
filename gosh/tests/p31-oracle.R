# Synthetic software fixtures, not clinical evidence. Run from repository root.
suppressPackageStartupMessages(library(metafor))
stopifnot(as.character(packageVersion('metafor')) == '5.2.1')
cat('metafor', as.character(packageVersion('metafor')), '\n')
args <- commandArgs(TRUE)
dest <- if(length(args)) args[1] else 'gosh/tests/fixtures/p31-oracle.json'
yi <- c(-.7,.1,.9,-.2); vi <- c(.04,.09,.16,.0625)
summ <- function(x) as.list(c(mean=mean(x),min=min(x),q1=unname(quantile(x,.25)),median=median(x),q3=unname(quantile(x,.75)),max=max(x)))
cases <- list()
for(method in c('FE','DL')) for(k in c(4,15,16,17)) {
 y <- rep(yi,length.out=k); v <- rep(vi,length.out=k)
 fit <- rma(y,v,method=method)
 g <- if(k<=16) gosh(fit,progbar=FALSE) else gosh(fit,subsets=83,seed=42,progbar=FALSE)
 capture.output(print(g),file=paste0('_cx/p31-print-',method,'-',k,'.txt'))
 r <- g$res
 if(method=='DL') r$tau <- sqrt(r$tau2)
 cases[[paste(method,k,sep='-')]] <- list(method=method,yi=y,vi=v,
  incl=if(k==17) g$incl else NULL,
  summary=lapply(r,summ),count=nrow(r))
}
# Above 2^20-1? No: one million is strictly below it, so this is sampling.
g <- gosh(rma(rep(yi,5),rep(vi,5),method='FE'),subsets=1e6,seed=42,progbar=FALSE)
stopifnot(nrow(g$res)==1e6)
capture.output(print(g),file='_cx/p31-print-million.txt')
jsonlite::write_json(list(version=as.character(packageVersion('metafor')),cases=cases,
 million=list(count=nrow(g$res),k=20,requested=1e6),
 scope='Positive finite SE inputs; FE and DL; synthetic fixtures'),dest,
 digits=17,pretty=TRUE,auto_unbox=TRUE,null="null")
cat('Oracle complete: exact k=4,15,16; sampled k=17; million sampled k=20.\n')
