# A fitted R object is a snapshot; changing its source vector does not invalidate it.
suppressPackageStartupMessages(library(bayesmeta))
stopifnot(as.character(packageVersion('bayesmeta'))=='3.5')
y<-c(.2,-.3,.7); sigma<-c(.1,.2,.4)
fit<-bayesmeta(y,sigma,mu.prior=c(NA,NA),tau.prior=function(t) dhalfnormal(t,scale=.5))
before<-fit$cond.moment(tau=.2)[1,'mean']
y[1]<-10
after<-fit$cond.moment(tau=.2)[1,'mean']
stopifnot(identical(before,after))
jsonlite::write_json(list(version=as.character(packageVersion('bayesmeta')),
  description='Changing source y after fitting leaves the old R fit available without an invalidation warning.',
  before=unname(before),after=unname(after),changedInput=y),
  'bayesian-ma/tests/fixtures/parity-advantage.json',auto_unbox=TRUE,digits=17,pretty=TRUE)
cat('Source y changed; stored fit unchanged:',before,'->',after,'\n')
