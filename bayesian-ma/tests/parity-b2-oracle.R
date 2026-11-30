# Run from repository root; synthetic numerical test cases, not clinical data.
if(nzchar(Sys.getenv('P47_R_LIB'))) .libPaths(c(.libPaths(),Sys.getenv('P47_R_LIB')))
suppressPackageStartupMessages(library(bayesmeta))
suppressPackageStartupMessages(library(metafor))
library(jsonlite)
stopifnot(as.character(packageVersion('bayesmeta'))=='3.5', as.character(packageVersion('metafor'))=='5.2.1')
methods <- c('DL','HE','HS','HSk','SJ','EB')
inputs <- list(list(y=c(.2,-.3,.7),se=c(.1,.2,.4)),list(y=c(1,1,1),se=c(.2,.3,.4)),
 list(y=c(-2,0,3,1),se=c(.5,1,.25,2)),list(y=c(.1,.11),se=c(.4,.4)),
 list(y=c(-1,1),se=c(.1,.1)),list(y=c(12,11,10),se=c(.01,.04,.1)))
cases <- lapply(inputs,function(x) {
 b <- bayesmeta(x$y,x$se,mu.prior=c(.4,1.3),tau.prior=function(t) dhalfnormal(t,scale=.5))
 grid <- c(0,.01,.2,.7,1.5)
 fits <- setNames(lapply(methods,function(m) {
  f<-rma.uni(yi=x$y,sei=x$se,method=m)
  list(tau2=f$tau2,mean=unname(coef(f)[1]),se=f$se,lower=f$ci.lb,upper=f$ci.ub,z=f$zval)
 }),methods)
 list(y=x$y,se=x$se,grid=grid,curve=unname(b$cond.moment(tau=grid)),I2=b$I2(grid),fits=fits)
})
validation <- list()
for(m in methods) for(s in list(c(.1,0,.4),c(.1,-.2,.4))) {
 key<-paste(m,paste(s,collapse=','),sep=':')
 validation[[key]]<-tryCatch({f<-rma.uni(yi=c(.2,-.3,.7),sei=s,method=m);list(accepted=TRUE,tau2=f$tau2)},error=function(e)list(accepted=FALSE,message=conditionMessage(e)))
}
b<-bayesmeta(c(.2,.3),c(.1,.2),tau.prior=function(t) dhalfnormal(t,scale=.5)); before<-b$cond.moment(tau=.2); y<-c(8,9); after<-b$cond.moment(tau=.2)
single<-setNames(lapply(methods,function(m){f<-rma.uni(yi=1,sei=.2,method=m);list(tau2=f$tau2,mean=unname(coef(f)[1]),se=f$se)}),methods)
out<-list(versions=list(bayesmeta=as.character(packageVersion('bayesmeta')),metafor=as.character(packageVersion('metafor'))),cases=cases,validation=validation,single=single,negativeTau=list(moment=unname(b$cond.moment(tau=-.2)),I2=b$I2(-.2)),staleFit=list(before=unname(before),after=unname(after)))
write_json(out,'bayesian-ma/tests/fixtures/parity-b2-oracle.json',digits=17,auto_unbox=TRUE,pretty=TRUE)
cat('bayesmeta',out$versions$bayesmeta,'metafor',out$versions$metafor,'cases',length(cases),'\n')
print(validation)
