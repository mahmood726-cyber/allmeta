# Run: Rscript --vanilla tipping-point-r-validation.R output.json
# Real source datasets from metadat; subset explicitly labelled. No invented studies.
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
fit <- function(y,v,tau,d) {
  r <- rma(y,v,tau2=tau,test="z")
  if(d < 1) r <- suppressWarnings(selmodel(r,type="stepfun",steps=.025,delta=c(1,d),
    control=list(optimizer="optim",optmethod="BFGS",optCtrl=list(reltol=1e-13,maxit=2000))))
  c(mu=unname(r$b[1]),se=unname(r$se[1]),lo=unname(r$ci.lb[1]),hi=unname(r$ci.ub[1]))
}
tip <- function(fun,from,range,target) {
  base <- fun(from)
  if(base["lo"]<=target && base["hi"]>=target) return(list(status="already",value=from,direction="none"))
  edge <- if(base["lo"]>target) "lo" else "hi"
  f <- function(x) unname(fun(x)[edge]-target)
  hits <- list()
  for(end in range) {
    if(end==from) next
    grid <- seq(from,end,length.out=257); vals <- vapply(grid,f,0.0)
    ix <- which(head(vals,-1)*tail(vals,-1)<=0)
    if(length(ix)) {
      j <- ix[1]; root <- uniroot(f,sort(grid[c(j,j+1)]),tol=1e-10)$root
      hits[[length(hits)+1]] <- list(status="found",value=root,direction=if(end<from) "decrease" else "increase")
    }
  }
  if(!length(hits)) return(list(status="none",value=NA_real_,direction="none"))
  hits[[which.min(vapply(hits,function(h)abs(h$value-from),0.0))]]
}
b <- escalc(measure="RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg)
h <- dat.hackshaw1998
datasets <- list(bcg=b,hackshaw=h,hackshaw5=h[1:5,])
cases <- lapply(names(datasets),function(id) {
  dat <- datasets[[id]]; y <- dat$yi; v <- dat$vi
  tau <- rma(y,v,method="REML",test="z")$tau2
  # Cache R fits because root searches and dense grids share many values.
  cache <- new.env()
  f <- function(t,d) {
    key <- paste(format(t,digits=17),format(d,digits=17))
    if(!exists(key,cache,inherits=FALSE)) assign(key,fit(y,v,t,d),cache)
    get(key,cache)
  }
  tg <- seq(0,3*tau,length.out=101); dg <- seq(1,.05,length.out=101)
  baseline <- f(tau,1); mcid <- unname(baseline["mu"]*.5)
  list(id=id,source=if(id=="bcg") "metadat::dat.bcg; escalc RR" else if(id=="hackshaw") "metadat::dat.hackshaw1998" else "metadat::dat.hackshaw1998 rows 1:5",
    labels=as.character(dat$author),yi=y,vi=v,tau2=tau,mcid=mcid,
    tauGrid=lapply(tg,function(t)c(list(value=t),as.list(f(t,1)))),
    selectionGrid=lapply(dg,function(d)c(list(value=d),as.list(f(tau,d)))),
    mcidRange=c(min(0,y-qnorm(.975)*sqrt(v),mcid)-.1,max(0,y+qnorm(.975)*sqrt(v),mcid)+.1),
    mcidTip=tip(function(m)c(lo=unname(baseline["lo"]-m),hi=unname(baseline["hi"]-m)),mcid,
      c(min(0,y-qnorm(.975)*sqrt(v),mcid)-.1,max(0,y+qnorm(.975)*sqrt(v),mcid)+.1),0),
    tips=lapply(c(0,mcid),function(target)list(target=target,
      tau=tip(function(t)f(t,1),tau,c(0,3*tau),target),
      selection=tip(function(d)f(tau,d),1,c(.05,1),target))))
})
writeLines(toJSON(list(reference=list(R=R.version.string,metafor=as.character(packageVersion("metafor")),
  metadat=as.character(packageVersion("metadat")),convention="Fixed tau2 and fixed delta; positive one-sided p<.025; conditional observed-information Wald CI"),cases=cases),
  auto_unbox=TRUE,digits=16,na="null",pretty=TRUE),commandArgs(TRUE)[1],useBytes=TRUE)
