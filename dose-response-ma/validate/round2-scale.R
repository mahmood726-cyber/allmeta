# Offline reference generator. Synthetic coefficient/variance boundary cases.
# Run from repo root: Rscript --vanilla dose-response-ma/validate/round2-scale.R
library(jsonlite)
suppressPackageStartupMessages(library(metafor))
cases <- list(
  list(id='tiny', y=c(-2e-5,0,4e-5), v=rep(1e-10,3)),
  list(id='huge10', y=c(-2e5,0,4e5), v=rep(1e10,3)),
  list(id='huge150', y=c(-2e75,0,4e75), v=rep(1e150,3)),
  list(id='dominant', y=c(0,10), v=c(1e-20,1)),
  list(id='unequal_two', y=c(-.2,.8), v=c(.04,.09)),
  list(id='zero', y=c(.2,.2,.2), v=rep(.04,3)))
cases <- lapply(cases,function(c) {
  scale <- max(sqrt(c$v),abs(c$y-c$y[1])); y <- (c$y-c$y[1])/scale; v <- c$v/scale/scale
  # Exact REML: two studies, or equal within-study variances.
  t <- if(length(y)==2) max(0,((y[1]-y[2])^2-sum(v))/2) else max(0,var(y)-v[1])
  w <- 1/(v+t)
  c$expected <- list(mu=sum(w*y)/sum(w)*scale+c$y[1],se=sqrt(1/sum(w))*scale,tau2=t*scale*scale)
  raw <- function(y,v) tryCatch({r<-rma.uni(yi=y,vi=v,method='REML');list(mu=as.numeric(r$b),se=r$se,tau2=r$tau2)},error=function(e)list(error=conditionMessage(e)))
  c$metafor_raw <- suppressWarnings(raw(c$y,c$v))
  c$metafor_scaled <- suppressWarnings(raw(y,v))
  c
})
write_json(list(R=R.version.string,metafor=as.character(packageVersion('metafor')),cases=cases),
 'dose-response-ma/validate/round2-scale.json',auto_unbox=TRUE,pretty=TRUE,digits=NA)
