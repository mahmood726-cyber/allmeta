# Run from repository root. Deterministic synthetic numerical fixtures, not research data.
suppressPackageStartupMessages(library(bayesmeta))
stopifnot(as.character(packageVersion('bayesmeta')) == '3.5',
          as.character(packageVersion('metafor')) == '5.2.1')
library(jsonlite)
cases <- list()
for (i in 1:3) {
  y <- list(c(.2,-.3,.7), c(-2,0,3,1), c(12,11,10))[[i]]
  se <- list(c(.1,.2,.4), c(.5,1,.25,2), c(.01,.04,.1))[[i]]
  n <- seq_along(y)*12.5
  for (flat in c(TRUE,FALSE)) {
    prior <- if(flat) c(NA,NA) else c(.4,1.3)
    b <- bayesmeta(y,se,mu.prior=prior,tau.prior=function(t) dhalfnormal(t,scale=.5))
    for(tau in c(0,.2,1.5)) {
      m <- b$cond.moment(tau=tau)
      levels <- c(.5,.8,.95,.99)
      ps <- c(0,1e-10,.001,.025,.5,.975,.999,1-1e-10,1)
      cases[[length(cases)+1]] <- list(y=y,se=se,n=n,flat=flat,mu0=.4,priorSD=1.3,tau=tau,
        mean=unname(m[1,'mean']),sd=unname(m[1,'sd']), levels=levels,
        intervals=lapply(levels,function(l) unname(m[1,'mean']+m[1,'sd']*qnorm(c((1-l)/2,(1+l)/2)))),
        probabilities=ps,quantiles=as.character(m[1,'mean']+m[1,'sd']*qnorm(ps)),
        exponentiated=exp(m[1,'mean']+m[1,'sd']*qnorm(c(.5,.025,.975))),
        forest=unname(forestplot.escalc(metafor::escalc(yi=y,vi=se^2),plot=FALSE)$data),
        ratioForest=unname(forestplot.bayesmeta(b,exponentiate=TRUE,plot=FALSE)$data[seq_along(y),]),
        uisd=unname(uisd(n,se)), individual=unname(uisd(n,se,individual=TRUE)))
    }
  }
}
capture <- function(expr) tryCatch({force(expr); list(accepted=TRUE)},error=function(e) list(accepted=FALSE,message=conditionMessage(e)))
validation <- list(
 scalarFlat=capture(bayesmeta(c(.2,.3),c(.1,.2),mu.prior=NA)),
 zeroSE=capture(bayesmeta(c(.2,.3),c(.1,0))),
 negativeSE=capture(bayesmeta(c(.2,.3),c(.1,-.2))),
 zeroN=capture(uisd(c(10,0),c(.1,.2))),
 negativeN=capture(uisd(c(10,-1),c(.1,.2))),
 fractionalN=capture(uisd(c(10,1.5),c(.1,.2))),
 signedUISD=capture(uisd(c(10,2),c(.1,-.2))))
# The audited post.interval(mu.level) is marginal, NOT conditional; retain evidence.
integrated <- b$post.interval(mu.level=.95,method='central')
out <- list(versions=list(bayesmeta=as.character(packageVersion('bayesmeta')),metafor=as.character(packageVersion('metafor'))),
  scope='Conditional normal moments at fixed tau; post.interval is marginal and is not the interval oracle.',
  integratedExample=integrated,validation=validation,cases=cases)
write_json(out,'bayesian-ma/tests/fixtures/parity-oracle.json',digits=17,auto_unbox=TRUE,pretty=TRUE)
cat('bayesmeta',as.character(packageVersion('bayesmeta')),'metafor',as.character(packageVersion('metafor')),'cases',length(cases),'\n')
print(validation)
