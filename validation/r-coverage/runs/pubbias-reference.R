args <- commandArgs(TRUE)
d <- args[1]
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
cases <- fromJSON(file.path(d,'inputs.json'),simplifyVector=FALSE)$cases
attempt <- function(fn) {
 w <- character()
 r <- tryCatch(withCallingHandlers(fn(), warning=function(e){w <<- c(w,conditionMessage(e));invokeRestart('muffleWarning')}),error=function(e)list(error=conditionMessage(e)))
 list(result=r,warnings=w)
}
fit <- function(c,method,scaled=FALSE) {
 y <- sapply(c$y,function(x) if(is.null(x)) NA_real_ else x)
 v <- sapply(c$v,function(x) if(is.null(x)) NA_real_ else x)
 if(!is.null(c$rows)) {
  a<-do.call(rbind,lapply(c$rows,unlist))
  e<-escalc(measure='OR',ai=a[,1],bi=a[,2]-a[,1],ci=a[,3],di=a[,4]-a[,3],add=.5,to='only0',drop00=TRUE)
  y<-e$yi;v<-e$vi
 }
 s <- if(scaled) sqrt(median(v,na.rm=TRUE)) else 1
 y<-y/s;v<-v/s^2
 if(method=='begg') {f<-ranktest(y,vi=v);return(list(tau=unname(f$tau),p=unname(f$pval)))}
 if(method=='trimfill') {
  f<-trimfill(rma(y,vi=v,method='REML',control=list(threshold=1e-12,maxiter=10000)))
  return(list(mu=unname(coef(f)[1])*s,se=unname(f$se)*s,tau2=f$tau2*s^2,k0=f$k0))
 }
 f<-regtest(y,vi=v,model=if(method=='egger') 'lm' else 'rma',predictor='sei',method='REML',ret.fit=TRUE,control=list(threshold=1e-12,maxiter=10000))
 o<-list(p=unname(f$pval),stat=unname(f$zval),slope=unname(coef(f$fit)[2]),slope_se=unname(sqrt(vcov(f$fit)[2,2])))
 if(method=='thompson'){o$mu<-unname(coef(f$fit)[1])*s;o$tau2<-f$fit$tau2*s^2}
 o
}
out<-list()
dest<-if(length(args)>1) paste0('pubbias-',args[2],'-',args[3],'-r.json') else 'pubbias-tests-r.json'
for(c in cases) if(is.null(c$pages)&&(length(args)<2||c$id==args[2])) for(m in c('egger','begg','trimfill','thompson')) if(length(args)<3||m==args[3]) {
 out[[length(out)+1]]<-list(case=c$id,method=m,raw=attempt(function()fit(c,m)),scaled=attempt(function()fit(c,m,TRUE)))
 write_json(out,file.path(d,dest),auto_unbox=TRUE,pretty=TRUE,digits=16,na='null')
 cat(c$id,m,'recorded\n')
}
