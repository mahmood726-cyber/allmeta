# Independent base-R reference derived from the supplied model specification.
# Run from repository root; writes the sibling JSON fixture. No JS is read.
# Synthetic verification scenarios, not clinical evidence.
# Hardcode disclosure | static: inputs, seed, WTP, S, tolerances;
#                     | dynamic: traces, outcomes, frontiers, PSA summaries.
frontier <- function(cost, effect, names = paste0('S', seq_along(cost))) {
  n <- length(cost)
  stopifnot(n >= 2, length(effect) == n, length(names) == n,
            !anyDuplicated(names), all(is.finite(c(cost, effect))))
  o <- order(cost, -effect, seq_len(n)); status <- rep('ND', n)
  for (k in 2:n) if (any(effect[o[seq_len(k-1)]] >= effect[o[k]])) status[o[k]] <- 'D'
  repeat {
    f <- o[status[o] == 'ND']
    if (length(f) < 3) break
    slopes <- diff(cost[f])/diff(effect[f])
    drop <- f[which(head(slopes, -1) > tail(slopes, -1)) + 1L]
    if (!length(drop)) break
    status[drop] <- 'ED'
  }
  ic <- dc <- de <- rep(NA_real_, n)
  if (length(f) > 1) {
    dc[f[-1]] <- diff(cost[f]); de[f[-1]] <- diff(effect[f]); ic[f[-1]] <- dc[f[-1]]/de[f[-1]]
  }
  # I() preserves an array in JSON even when only one strategy survives.
  list(status = status, icer = ic, incCost = dc, incEffect = de, frontier = I(names[f]))
}
risk <- function(measure, p, ratio) {
  stopifnot(measure %in% c('HR','RR','OR'), is.finite(p), !is.na(ratio), ratio >= 0)
  if (p <= 0) return(0)
  if (p >= 1) return(if (measure == 'RR') min(1, ratio) else 1)
  if (is.infinite(ratio)) return(1)
  switch(measure, HR = -expm1(ratio*log1p(-p)), RR = min(1,p*ratio),
         OR = if (ratio == 0) 0 else plogis(qlogis(p)+log(ratio)))
}
model <- function(s, draw = list()) {
  get <- function(key, default) {
    if (!key %in% names(draw)) return(default)
    x <- draw[[key]]; stopifnot(is.numeric(x), length(x) > 0, all(is.finite(x))); x
  }
  n <- length(s$strategies); N <- s$settings$horizon
  p <- get('pEvent', s$baseline$pEvent); bg <- get('dBg', s$baseline$dBg)
  dp <- get('dProg', s$baseline$dProg)
  logs <- get('logEffect', vapply(s$strategies[-1], `[[`, 0, 'logEst'))
  drug <- get('drug', vapply(s$strategies, `[[`, 0, 'drug'))
  cw <- get('cWell', s$costs$well); cp <- get('cProg', s$costs$prog)
  uw <- get('uWell', s$utilities$well); up <- get('uProg', s$utilities$prog)
  scalars <- list(p,bg,dp,cw,cp,uw,up,N,s$settings$discountCosts,s$settings$discountQalys)
  stopifnot(all(vapply(scalars,function(x) is.numeric(x) && length(x)==1 && is.finite(x),TRUE)))
  stopifnot(n >= 3, length(logs) == n-1, length(drug) == n,
    N >= 1, N == as.integer(N), all(c(p,bg,dp) >= 0), all(c(p,bg,dp) <= 1), p+bg <= 1,
    s$strategies[[1]]$logEst == 0, s$settings$counting %in% c('life-table','beginning','end'),
    all(c(s$settings$discountCosts,s$settings$discountQalys) > -1))
  pe <- c(p, vapply(exp(logs), function(r) risk(s$effect$measure,p,r), 0))
  capped <- pe+bg > 1; pe[capped] <- 1-bg
  time <- 0:N
  w <- switch(s$settings$counting, 'life-table' = c(.5,rep(1,N-1),.5),
              beginning = as.numeric(time < N), end = as.numeric(time > 0))
  traces <- lapply(pe, function(e) {
    z <- matrix(0,N+1,3); z[1,] <- c(1,0,0)
    P <- rbind(c(1-e-bg,e,bg),c(0,1-dp,dp),c(0,0,1))
    for (t in seq_len(N)) z[t+1,] <- z[t,] %*% P
    stopifnot(max(abs(rowSums(z)-1)) < 1e-12, min(z) >= -1e-14)
    z
  })
  cost <- vapply(seq_len(n), function(j) sum((traces[[j]][,1]*(cw+drug[j])+traces[[j]][,2]*cp)*w/(1+s$settings$discountCosts)^time), 0)
  qaly <- vapply(traces, function(z) sum((z[,1]*uw+z[,2]*up)*w/(1+s$settings$discountQalys)^time), 0)
  list(pe=pe,cost=cost,qaly=qaly,capped=capped,trace=traces,
       frontier=frontier(cost,qaly,vapply(s$strategies, `[[`, '', 'name')))
}
decision <- function(cost,qaly,wtp) {
  ceac <- matrix(0,length(wtp),ncol(cost)); ceaf <- evpi <- numeric(length(wtp)); best <- integer(length(wtp))
  for (k in seq_along(wtp)) {
    nb <- wtp[k]*qaly-cost
    winners <- max.col(nb,ties.method='first'); best[k] <- which.max(colMeans(nb))
    ceac[k,] <- tabulate(winners,ncol(cost))/nrow(cost)
    ceaf[k] <- ceac[k,best[k]]; evpi[k] <- mean(nb[cbind(seq_len(nrow(nb)),winners)])-max(colMeans(nb))
  }
  list(ceac=ceac,ceaf=ceaf,ceafStrategy=best,evpi=evpi)
}
spec <- function(n=3, measure='HR', counting='life-table', horizon=20) {
  list(effect=list(measure=measure),baseline=list(pEvent=.18,dBg=.02,dProg=.18),
       costs=list(well=200,prog=5000),utilities=list(well=.9,prog=.5),
       settings=list(horizon=horizon,counting=counting,discountCosts=.035,discountQalys=.035),
       strategies=lapply(seq_len(n),function(j) list(name=paste0('S',j),drug=(j-1)*1100,logEst=if(j==1) 0 else log(.8^(j-1)))))
}
generate <- function() {
  # Explicit topology controls, then fixed seeded cases including unsorted inputs.
  pairs <- list(list(c(0,1),c(0,1)),list(c(2,1),c(1,2)),list(c(0,2,3),c(0,1,3)),
    list(c(0,1,2),c(0,1,2)),list(c(1,1,2),c(1,2,3)),list(c(0,1,2),c(1,1,1)),
    list(c(1,1,1),c(1,1,1)),list(c(10,-10,0),c(3,1,2)),
    list(c(0,10,11,12,13),c(0,1,2,3,4)),list(c(0,4,7,9,10),0:4),
    list(c(0,1,4,9,16),0:4),list(8:1,1:8),list(c(3,2,1),c(2,2,2)),
    list(c(0,0,0,1),c(0,1,1,2)),list(c(-4,-3,-1,2),c(-3,-2,0,2)),
    list(c(100,0,50),c(10,5,7)),list(c(0,0),c(1,1)),list(c(0,1),c(2,1)))
  set.seed(271828)
  for (i in 1:18) {
    n <- c(2,3,4,5,8)[(i-1)%%5+1]
    pairs[[length(pairs)+1]] <- list(sample(-10:25,n),sample(-5:15,n,replace=TRUE))
  }
  fronts <- lapply(pairs,function(x) {nm<-paste0('S',seq_along(x[[1]])); list(names=nm,cost=x[[1]],effect=x[[2]],expected=frontier(x[[1]],x[[2]],nm))})
  ds <- list()
  for (m in c('HR','RR','OR')) for (ct in c('life-table','beginning','end')) for (k in 1:3) {
    s <- spec(k+2,m,ct,c(1,5,20)[k])
    if(k==1) {s$settings$discountCosts<-0; s$settings$discountQalys<-0}
    if(k==2) s$settings$discountQalys<-.015
    ds[[length(ds)+1]] <- s
  }
  for(m in c('HR','RR','OR')) for(p in c(0,1)) {
    s<-spec(measure=m); s$baseline$pEvent<-p; s$baseline$dBg<-0
    ds[[length(ds)+1]]<-s
  }
  s<-spec(measure='RR'); s$baseline$pEvent<-.8; s$baseline$dBg<-.1
  s$strategies[[2]]$logEst<-log(2); ds[[length(ds)+1]]<-s
  s<-spec(); s$strategies[[3]]$logEst<-log(1.5); ds[[length(ds)+1]]<-s
  det<-lapply(ds,function(s) list(spec=s,expected=model(s)))
  set.seed(20270101)
  psa<-lapply(1:4,function(case) {
    n<-c(3,4,5,4)[case]; s<-spec(n,c('HR','OR','RR','HR')[case]); d<-n-1
    if(case==3) s$strategies[[n]]$logEst<-log(1.35)
    corr<-matrix(.2,d,d); diag(corr)<-1
    if(case==2) corr[1,2]<-corr[2,1]<-.9
    cv<-corr*.2^2
    logs<-sweep(matrix(rnorm(400*d),400,d)%*%chol(cv),2,vapply(s$strategies[-1],`[[`,0,'logEst'),'+')
    logs<-signif(logs,12)
    se<-sqrt((cv^2+outer(diag(cv),diag(cv)))/399)
    stopifnot(all(abs(cov(logs)-cv)<=3*se))
    draws<-lapply(1:400,function(i) {
      z<-list(logEffect=logs[i,])
      # Case 1 exercises absent-key fallback; other cases exercise every override.
      if(case>1) z<-c(z,list(pEvent=runif(1,.12,.24),dBg=runif(1,.01,.03),dProg=runif(1,.13,.23),
        uWell=runif(1,.85,.95),uProg=runif(1,.4,.6),cWell=runif(1,150,250),cProg=runif(1,4000,6000),
        drug=vapply(s$strategies,function(a) a$drug*runif(1,.8,1.2),0)))
      lapply(z,signif,12)
    })
    out<-lapply(draws,function(z) model(s,z)); cost<-do.call(rbind,lapply(out,`[[`,'cost')); qaly<-do.call(rbind,lapply(out,`[[`,'qaly'))
    w<-c(0,5000,20000,30000,50000,100000); dec<-decision(cost,qaly,w)
    list(spec=s,wtp=w,draws=draws,cov=cv,expected=c(list(cost=cost,qaly=qaly,meanCost=colMeans(cost),meanQaly=colMeans(qaly)),dec,
      list(frontierOfMeans=frontier(colMeans(cost),colMeans(qaly),vapply(s$strategies,`[[`,'','name')))))
  })
  # Hand-worked one-year controls independent of the recurrence implementation.
  h<-spec(measure='RR',horizon=1); h$settings$discountCosts<-h$settings$discountQalys<-0
  h$baseline<-list(pEvent=.2,dBg=.1,dProg=.3); h$costs<-list(well=10,prog=100); h$utilities<-list(well=1,prog=.5)
  a<-model(h); stopifnot(abs(a$cost[1]-18.5)<1e-12,abs(a$qaly[1]-.9)<1e-12)
  h$settings$counting<-'beginning'; stopifnot(model(h)$cost[1]==10,model(h)$qaly[1]==1)
  h$settings$counting<-'end'; stopifnot(abs(model(h)$cost[1]-27)<1e-12,abs(model(h)$qaly[1]-.8)<1e-12)
  # Each missing draw key must resolve to exactly its typed counterpart.
  typed<-list(pEvent=h$baseline$pEvent,dBg=h$baseline$dBg,dProg=h$baseline$dProg,
    uWell=h$utilities$well,uProg=h$utilities$prog,cWell=h$costs$well,cProg=h$costs$prog,
    drug=vapply(h$strategies,`[[`,0,'drug'),logEffect=vapply(h$strategies[-1],`[[`,0,'logEst'))
  for(key in names(typed)) stopifnot(identical(model(h),model(h,typed[key])))
  stopifnot(identical(model(h),model(h,typed)))
  # Hand-check discount timing and the two-step transition, including progressed death.
  h$settings$discountCosts<-.1; h$settings$discountQalys<-.2
  stopifnot(abs(model(h)$cost[1]-27/1.1)<1e-12,abs(model(h)$qaly[1]-.8/1.2)<1e-12)
  h$settings$horizon<-2
  stopifnot(max(abs(model(h)$trace[[1]][3,]-c(.49,.28,.23)))<1e-12)
  stopifnot(det[[34]]$expected$capped[2],!det[[34]]$expected$capped[1],
    abs(det[[34]]$expected$pe[2]-.9)<1e-12,det[[35]]$expected$pe[3]>det[[35]]$expected$pe[1])
  for(x in psa) {
    stopifnot(max(abs(rowSums(x$expected$ceac)-1))<1e-12,min(x$expected$evpi)>=-1e-10)
  }
  stopifnot(identical(model(h),model(h,list())),inherits(try(model(h,list(drug=NULL)),silent=TRUE),'try-error'),
    identical(frontier(c(0,2,3),c(0,1,3))$status,c('ND','ED','ND')),
    identical(frontier(rep(1,3),rep(1,3))$status,c('ND','D','D')),
    any(det[[34]]$expected$capped),length(unique(psa[[1]]$expected$ceafStrategy))>1)
  tie<-decision(matrix(0,2,3),matrix(1,2,3),c(0,1))
  stopifnot(all(tie$ceac[,1]==1),all(tie$ceafStrategy==1),all(tie$evpi==0))
  for(m in c('HR','RR','OR')) stopifnot(risk(m,0,2)==0,risk(m,1,.5)==if(m=='RR') .5 else 1)
  list(R=R.version.string,frontier=fronts,det=det,psa=psa)
}
if (sys.nframe() == 0L) {
  fixture<-generate()
  path<-'hub/shared/tests/unit/hta-pooled-multi-r-validation.json'
  writeLines(jsonlite::toJSON(fixture,auto_unbox=TRUE,digits=NA,na='null',null='null'),path,useBytes=TRUE)
  stopifnot(file.info(path)$size<6e6)
  cat('Self-tests PASS; frontier',length(fixture$frontier),'det',length(fixture$det),'PSA',length(fixture$psa),'x 400; bytes',file.info(path)$size,'\n')
}
