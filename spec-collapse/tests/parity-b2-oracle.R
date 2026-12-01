args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==1)
suppressPackageStartupMessages(library(metafor))
versions <- c(metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta')))
print(versions)
stopifnot(versions[['metafor']]=='5.2.1')
dir.create(args[1],recursive=TRUE,showWarnings=FALSE)
writeLines(paste(names(versions),versions),file.path(args[1],'versions.txt'))
y <- c(.1,.3,.5,.2,.9,.4,1.1,.05)
v <- c(.2,.25,.18,.3,.22,.28,.35,.15)^2
cases <- list()
add <- function(id,y,v,opts=list()) {
  f <- do.call(rma.uni,c(list(yi=y,vi=v,method='DL'),opts))
  cases[[id]] <<- list(y=y,v=v,options=opts,expected=list(mu=as.numeric(f$b),se=f$se,ciLo=f$ci.lb,ciHi=f$ci.ub,tau2=f$tau2,k=f$k))
}
for(nm in c('heterogeneous','homogeneous','pair','identical')) {
  yy <- switch(nm,heterogeneous=y,homogeneous=c(.1,.11,.09,.1),pair=c(-.3,.8),identical=rep(.1,4))
  vv <- switch(nm,heterogeneous=v,homogeneous=c(.2,.3,.15,.25)^2,pair=c(.1,.4)^2,identical=rep(.04,4))
  for(test in c('knha','adhoc')) add(paste(nm,test,sep='-'),yy,vv,list(test=test))
}
for(level in c(80,90,99,.95,.05,1,0,100,-1,101)) {
  id <- paste0('level-',level)
  tryCatch(add(id,y,v,list(level=level,test='knha')),error=function(e) cases[[id]] <<- list(error=conditionMessage(e),level=level))
}
add('variance',y,v)
add('subset',y,v,list(subset=c(1,3,6)))
for(nm in c('duplicate','exclude','zero','outofbounds','mixed','empty','fractional')) {
  s <- switch(nm,duplicate=c(1,1,3),exclude=c(-2,-4),zero=c(0,1,3),outofbounds=c(1,99),mixed=c(-1,2),empty=0,fractional=c(1.9,3.1))
  tryCatch(add(paste0('subset-',nm),y,v,list(subset=s)),error=function(e) cases[[paste0('subset-',nm)]] <<- list(error=conditionMessage(e),subset=s))
}
for(t in c(0,.07,2,-.1)) add(paste0('tau-',t),y,v,list(tau2=t,test='knha'))
add('combined',y,v,list(tau2=.04,test='adhoc',level=90,subset=c(1,3,6)))
tryCatch(add('single-knha',.1,.04,list(test='knha')),error=function(e) cases[['single-knha']] <<- list(error=conditionMessage(e)))
for(nm in c('zero','negative','missing')) {
  vv <- v; vv[2] <- switch(nm,zero=0,negative=-.1,missing=NA_real_)
  tryCatch(add(paste0('variance-',nm),y,vv),error=function(e) cases[[paste0('variance-',nm)]] <<- list(error=conditionMessage(e)))
}
jsonlite::write_json(cases,file.path(args[1],'oracle.json'),auto_unbox=TRUE,digits=16,pretty=TRUE,na='null')
# Default R fitted objects retain their old intervals after a source option changes.
level <- 95
mf <- rma.uni(y,v,method='DL',level=level)
mt <- meta::metagen(y,sqrt(v),method.tau='DL',level.ma=level/100)
old <- c(mf$ci.lb,mt$lower.random)
level <- 80
stopifnot(identical(old,c(mf$ci.lb,mt$lower.random)))
writeLines('metafor and meta fitted objects retain stale intervals when source level changes; callers must refit.',file.path(args[1],'advantage.txt'))
