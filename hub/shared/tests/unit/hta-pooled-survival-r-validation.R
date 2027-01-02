# Independent implementation of the supplied mathematical specification.
# Synthetic verification scenarios, not clinical data. Base R + jsonlite only.
# Hardcode disclosure: static = scenario inputs, seed, WTP grid, draw count;
# dynamic = survival/state arrays, sampled parameters, outcomes and summaries.
suppressPackageStartupMessages(library(jsonlite))
set.seed(20261231)

model <- function(s, draw = list()) {
  get <- function(k, v) if (is.null(draw[[k]])) v else draw[[k]]
  h <- s$settings; n <- round(h$horizon/h$cycle)
  stopifnot(abs(h$horizon/h$cycle-n) <= 1e-9, n > 0,
            s$target %in% c('pfs','os'), h$counting %in% c('life-table','beginning','end'))
  t <- (0:n)*h$cycle
  w <- switch(h$counting, 'life-table' = c(.5, rep(1,n-1), .5),
              beginning = c(rep(1,n),0), end = c(0,rep(1,n)))
  surv <- function(curve) {
    if (curve$dist == 'exponential') exp(-curve$rate*t)
    else {stopifnot(curve$dist == 'weibull'); exp(-(t/curve$scale)^curve$shape)}
  }
  pc <- surv(s$pfs); oc <- surv(s$os); pi <- pc; oi <- oc
  hr <- exp(get('logEffect',s$effect$logEst))
  if (s$target == 'pfs') pi <- pc^hr else oi <- oc^hr
  dc <- (1+h$discountCosts)^(-t); dq <- (1+h$discountQalys)^(-t)
  arm <- function(p,o,drug) {
    state <- list(pfs = pmin(p,o), prog = o-pmin(p,o), dead = 1-o)
    cost <- sum(w*dc*h$cycle*(state$pfs*(get('cPfs',s$costs$pfs)+drug) +
                              state$prog*get('cProg',s$costs$prog))) +
      sum(dc[-1]*s$costs$death*pmax(diff(state$dead),0))
    qaly <- sum(w*dq*h$cycle*(state$pfs*get('uPfs',s$utilities$pfs) +
                               state$prog*get('uProg',s$utilities$prog)))
    py <- sum(w*h$cycle*state$pfs); gy <- sum(w*h$cycle*state$prog)
    list(state=state,cost=cost,qaly=qaly,ly=sum(w*dq*h$cycle*o),
         pfsYears=py,progYears=gy,lifeYears0=py+gy)
  }
  a <- arm(pi,oi,get('drugInt',s$costs$drugInt))
  b <- arm(pc,oc,get('drugComp',s$costs$drugComp))
  out <- list(sPfsInt=pi,sOsInt=oi,sPfsComp=pc,sOsComp=oc,stateInt=a$state,stateComp=b$state)
  for (k in c('cost','qaly','ly','pfsYears','progYears','lifeYears0')) {
    out[[paste0(k,'Int')]] <- a[[k]]; out[[paste0(k,'Comp')]] <- b[[k]]
  }
  out$dC <- a$cost-b$cost; out$dQ <- a$qaly-b$qaly
  out
}
base <- list(effect=list(measure='HR',logEst=log(.7),se=.18,tau2=.04),target='pfs',
  pfs=list(dist='weibull',scale=3,shape=1.3),os=list(dist='weibull',scale=6,shape=1.3),
  costs=list(drugInt=900,drugComp=300,pfs=1200,prog=4000,death=2500),
  utilities=list(pfs=.85,prog=.55),
  settings=list(horizon=5,cycle=1/12,counting='life-table',discountCosts=.035,discountQalys=.035),
  uncertainty=list(drugInt=0,drugComp=0,cPfs=0,cProg=0,uPfs=0,uProg=0))
# Full crossing of target, distribution family/shape, and counting: 24 cases.
det_specs <- list()
for (target in c('pfs','os')) for (family in 1:4) for (count in c('life-table','beginning','end')) {
  i <- length(det_specs)+1; s <- base; s$target <- target
  if (family == 1) {s$pfs <- list(dist='exponential',rate=.3); s$os <- list(dist='exponential',rate=.12)}
  else {s$pfs$shape <- s$os$shape <- c(.7,1,2)[family-1]}
  s$settings$counting <- count
  s$settings$cycle <- c(1/12,1/4,1)[(i-1)%%3+1]
  s$settings$horizon <- c(1,5,10,20)[(i-1)%%4+1]
  s$settings$discountCosts <- c(0,.035,.06)[(i-1)%%3+1]
  s$settings$discountQalys <- c(0,.035,.015)[(i-1)%%3+1]
  s$effect$logEst <- log(c(.7,1,1.6)[(i-1)%%3+1])
  if (s$effect$logEst == 0) s$costs$drugInt <- s$costs$drugComp
  if (i%%2 == 0) s$costs$death <- 0
  det_specs[[i]] <- s
}
# Extra controls break grid correlations and exercise crossing/min explicitly.
s <- base; s$target <- 'os'; s$effect$logEst <- log(5); det_specs[[25]] <- s
s <- base; s$pfs$scale <- 10; det_specs[[26]] <- s
s <- base; s$pfs <- list(dist='exponential',rate=.3); s$os <- list(dist='exponential',rate=.1)
s$settings <- list(horizon=1,cycle=1,counting='life-table',discountCosts=.06,discountQalys=.015)
det_specs[[27]] <- s
for (j in 1:6) {
  s <- det_specs[[c(1,4,7,10,13,22)[j]]]
  s$settings$counting <- 'life-table'; s$settings$cycle <- c(1/4,1,1/12)[(j-1)%%3+1]
  det_specs[[length(det_specs)+1]] <- s
}
det <- lapply(det_specs,function(s) list(spec=s,expected=model(s)))

sample_parameter <- function(m,se,beta=FALSE) {
  if (se == 0) return(m)
  stopifnot(is.finite(se),se>0,m>0)
  if (beta) {
    stopifnot(m<1,se^2<m*(1-m)); k <- m*(1-m)/se^2-1
    rbeta(1,m*k,(1-m)*k)
  } else rgamma(1,shape=m^2/se^2,scale=se^2/m)
}
psa <- lapply(1:4,function(i) {
  s <- base
  if (i == 2) s$target <- 'os'
  if (i == 3) {s$pfs <- list(dist='exponential',rate=.3); s$os <- list(dist='exponential',rate=.12)}
  if (i == 4) s$effect$logEst <- log(.98)
  s$uncertainty <- list(drugInt=180,drugComp=0,cPfs=240,cProg=800,uPfs=.04,uProg=.06)
  means <- list(drugInt=s$costs$drugInt,drugComp=s$costs$drugComp,cPfs=s$costs$pfs,
                cProg=s$costs$prog,uPfs=s$utilities$pfs,uProg=s$utilities$prog)
  sd <- if (i==3) sqrt(s$effect$se^2+s$effect$tau2) else s$effect$se
  draws <- lapply(1:500,function(j) {
    d <- list(logEffect=rnorm(1,s$effect$logEst,sd))
    for (k in names(means)) d[[k]] <- sample_parameter(means[[k]],s$uncertainty[[k]],k %in% c('uPfs','uProg'))
    d
  })
  out <- lapply(draws,function(d) model(s,d)); dc <- vapply(out,`[[`,0,'dC'); dq <- vapply(out,`[[`,0,'dQ')
  w <- c(0,5000,20000,30000,50000,100000); inb <- lapply(w,function(k) k*dq-dc)
  list(spec=s,draws=draws,wtp=w,dC=dc,dQ=dq,meanDC=mean(dc),meanDQ=mean(dq),
       icer=if(mean(dq)==0) NULL else mean(dc)/mean(dq),
       ceac=vapply(inb,function(x) mean(x>=0),0),meanInb=vapply(inb,mean,0),
       evpi=vapply(inb,function(x) mean(pmax(x,0))-max(mean(x),0),0))
})
# Self-tests: there are THREE states per arm, not four states.
for (z in det) {
  e <- z$expected
  for (arm in c('Int','Comp')) {
    st <- e[[paste0('state',arm)]]; os <- e[[paste0('sOs',arm)]]
    stopifnot(all(st$pfs<=os),all(st$prog>=0),max(abs(st$pfs+st$prog+st$dead-1))<1e-14)
  }
  if (z$spec$effect$logEst==0) stopifnot(e$dC==0,e$dQ==0,identical(e$stateInt,e$stateComp))
}
s <- det_specs[[1]]; s$settings$counting <- 'beginning'; s$settings$horizon <- 10
n <- round(s$settings$horizon/s$settings$cycle); r <- s$os$rate; cl <- s$settings$cycle
stopifnot(abs(model(s)$lifeYears0Comp-cl*(-expm1(-r*cl*n))/(-expm1(-r*cl)))<1e-12)
s <- det_specs[[27]]; e <- model(s)
for (arm in c('Int','Comp')) {
  p <- exp(-.3*if(arm=='Int') .7 else 1); o <- exp(-.1)
  drug <- s$costs[[paste0('drug',arm)]]
  cost <- .5*(1200+drug)+.5/1.06*(p*(1200+drug)+(o-p)*4000)+(1-o)*2500/1.06
  qaly <- .5*.85+.5/1.015*(p*.85+(o-p)*.55)
  stopifnot(abs(e[[paste0('cost',arm)]]-cost)<1e-10,abs(e[[paste0('qaly',arm)]]-qaly)<1e-14)
}
stopifnot(any(det[[25]]$expected$sOsInt<det[[25]]$expected$sPfsInt),
          all(det[[26]]$expected$sPfsComp[-1]>det[[26]]$expected$sOsComp[-1]))
cat(toJSON(list(R=R.version.string,det=det,psa=psa),digits=NA,auto_unbox=TRUE,null='null'))
