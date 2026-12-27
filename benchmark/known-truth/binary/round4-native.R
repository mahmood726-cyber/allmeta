args <- commandArgs(TRUE)
suppressPackageStartupMessages({library(metafor);library(meta)})
cat('VERSIONS',as.character(packageVersion('metafor')),as.character(packageVersion('meta')),R.version.string,'\n')
d <- read.csv(args[1])
na <- rep(NA_real_,3)
safe <- function(expr) tryCatch(suppressWarnings(expr),error=function(e) NULL)
triple <- function(v) {if(length(v)!=3L||any(!is.finite(v))) na else as.numeric(v)}
for(x in split(d,d$key)){
 if(sum(x$e1+x$e0)==0){
  ans <- list(rma_default=na,metabin_common=na,metabin_random=na,metabin_random_hk=na)
 }else{
  r <- safe(rma(measure='OR',ai=e1,n1i=n1,ci=e0,n2i=n0,data=x))
  m <- safe(metabin(e1,n1,e0,n0,data=x,sm='OR'))
  h <- safe(metabin(e1,n1,e0,n0,data=x,sm='OR',method.random.ci='HK'))
  ans <- list(rma_default=if(is.null(r)) na else c(as.numeric(r$beta)[1],r$ci.lb[1],r$ci.ub[1]),
    metabin_common=if(is.null(m)) na else c(m$TE.common,m$lower.common,m$upper.common),
    metabin_random=if(is.null(m)) na else c(m$TE.random,m$lower.random,m$upper.random),
    metabin_random_hk=if(is.null(h)) na else c(h$TE.random,h$lower.random,h$upper.random))
 }
 for(n in names(ans))cat(x$id[1],x$rep[1],n,formatC(triple(ans[[n]]),digits=12,format='g'),'\n')
 flush(stdout())
 if(x$rep[1]==100L)cat('DONE',x$id[1],'\n',file=stderr())
}
