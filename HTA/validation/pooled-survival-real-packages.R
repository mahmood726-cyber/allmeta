# Reads JSON only; never sources the generator or JavaScript.
# Run from repository root; stdout is the report. Optional args: fixture, result path.
# Disclosure table: static | adapters, analytical error bounds, numeric tolerances;
# dynamic | fixture inputs, package results, comparisons, counts, negative control.
# API evidence (also inspected installed methods):
# https://hesim-dev.github.io/hesim/reference/params_surv.html
# https://hesim-dev.github.io/hesim/reference/PsmCurves.html
# https://hesim-dev.github.io/hesim/reference/Psm.html
# https://hesim-dev.github.io/hesim/reference/StateVals.html
main <- function() {
  suppressPackageStartupMessages(library(jsonlite))
  args <- commandArgs(TRUE)
  fixture <- if(length(args)) args[1] else 'hub/shared/tests/unit/hta-pooled-survival-r-validation.json'
  result <- if(length(args)>1) args[2] else 'HTA/validation/pooled-survival-real-packages-result.json'
  rows <- list(); controls <- list(); versions <- list()
  rec <- function(name,pkg,status,diff=NA_real_,reason='',control=FALSE) {
    x <- list(check=name,package=pkg,status=status,scaledDifference=diff,reason=reason)
    if(control) controls[[length(controls)+1]] <<- x else rows[[length(rows)+1]] <<- x
    cat(sprintf('%-10s %-5s %-48s %.8g %s\n',pkg,status,name,diff,reason))
    invisible(status)
  }
  cmp <- function(got,expected,tol=1e-10) {
    got <- unlist(got); expected <- unlist(expected)
    stopifnot(is.numeric(got),is.numeric(expected),length(got)>0,length(got)==length(expected),
              all(is.finite(got)),all(is.finite(expected)),all(is.finite(tol)),all(tol>0))
    max(abs(got-expected)/tol)
  }
  check <- function(name,pkg,expr,reason='',control=FALSE) {
    tryCatch({v <- force(expr); stopifnot(length(v)==1,is.finite(v),v>=0)
      rec(name,pkg,if(v<=1) 'PASS' else 'FAIL',v,reason,control)
    },error=function(e) rec(name,pkg,'FAIL',reason=conditionMessage(e),control=control))
  }
  cat(R.version.string,'\nFixture:',fixture,'\nSynthetic verification scenarios; no clinical estimates.\n')
  pkgs <- c('jsonlite','stats','survival','flexsurv','hesim','dampack','BCEA')
  have <- setNames(vapply(pkgs,function(p) {
    versions[[p]] <<- tryCatch(as.character(packageVersion(p)),error=function(e) 'unavailable')
    tryCatch({suppressPackageStartupMessages(loadNamespace(p)); cat(p,versions[[p]],'loads\n'); TRUE},
      error=function(e) {rec('package load',p,'FAIL',reason=conditionMessage(e)); FALSE})
  },TRUE),pkgs)
  cat('heemod: SKIPPED (does not load here: Application Control blocks mvnfast.dll; not circumvented)\n')
  rec('deliberately not loaded','heemod','SKIP',reason='Application Control blocks mvnfast.dll; not circumvented')
  cat('CONVENTIONS: stats::pexp/pweibull are the standard exp/Weibull functions used by flexsurv; they are not flexsurv exports.\n')
  cat('CONVENTIONS: Weibull PH scale a=HR/scale^shape; log(a) shifts by log(HR). AFT scale instead divides by HR^(1/shape).\n')
  cat('CONVENTIONS: hesim discounts continuously; supplying log1p(r) reproduces (1+r)^(-t). trapz/riemann_left/riemann_right match life-table/beginning/end.\n')
  cat('CONVENTIONS: hesim crossing rule retains raw PFS, clamps progressed occupancy to zero, and uses 1-max(PFS,OS) for death; fixture uses min(PFS,OS) and 1-OS. Crossing cases are not convention-equivalent.\n')
  cat('RMST BOUND: each smooth interval contributes h^3 sup|Ssecond|/12. For S=exp(-a*t^b), bound by exp(-a*l^b)*(a*b*abs(b-1)*max(t^(b-2))+(a*b)^2*max(t^(2*b-2))).\n')
  cat('At a singular origin use the monotonic trapezoid bound h*(S(0)-S(h))/2. Add 1e-10 for floating arithmetic. No tolerance fitted to observed differences.\n')
  cat('PRECISION DIAGNOSIS: installed rmst_weibull delegates to rmst_generic numerical integration. Its default numerical precision (errors of 4e-8 to 8e-7 years) missed a first 1e-9 threshold; that check now allows 1e-6 years, while the exact value is held to 1e-9 by the incomplete-gamma identity. Fixture trapezoid bounds are unchanged.\n')
  cat('Ambiguities: three states per arm (not four); requested fit round trip superseded by distribution/RMST-only instruction. PSA case 3 uses prediction SD, other cases use se.\n')
  # Parameterize continuous survival independently of the fixture generator.
  pars <- function(s,endpoint,arm) {
    x <- s[[endpoint]]; hr <- if(arm=='Int' && s$target==endpoint) exp(s$effect$logEst) else 1
    if(x$dist=='exponential') list(b=1,a=x$rate*hr,dist='exponential')
    else list(b=x$shape,a=hr/x$scale^x$shape,dist='weibull')
  }
  grid <- function(s) {
    n <- round(s$settings$horizon/s$settings$cycle)
    stopifnot(abs(n-s$settings$horizon/s$settings$cycle)<=1e-9)
    (0:n)*s$settings$cycle
  }
  curve <- function(s,endpoint,arm,t=grid(s)) {
    x <- s[[endpoint]]; p <- pars(s,endpoint,arm)
    if(x$dist=='exponential') stats::pexp(t,rate=p$a,lower.tail=FALSE)
    else if(arm=='Int' && s$target==endpoint) flexsurv::pweibullPH(t,shape=p$b,scale=p$a,lower.tail=FALSE)
    else stats::pweibull(t,shape=x$shape,scale=x$scale,lower.tail=FALSE)
  }
  curves_diff <- function(z) {
    got <- list()
    for(arm in c('Int','Comp')) for(ep in c('pfs','os')) {
      k <- paste0(if(ep=='pfs') 'sPfs' else 'sOs',arm)
      got[[k]] <- curve(z$spec,ep,arm)
    }
    cmp(got,z$expected[names(got)])
  }
  trap_bound <- function(p,t) {
    a <- p$a; b <- p$b; total <- 0
    for(j in 2:length(t)) {
      l <- t[j-1]; r <- t[j]; h <- r-l
      if(l==0 && b<2 && b!=1) total <- total+h*(-expm1(-a*h^b))/2
      else {
        powmax <- function(e) max(l^e,r^e)
        term1 <- if(b==1) 0 else a*b*abs(b-1)*powmax(b-2)
        m <- exp(-a*l^b)*(term1+(a*b)^2*powmax(2*b-2))
        total <- total+h^3*m/12
      }
    }
    total+1e-10
  }
  make_psm <- function(s) {
    hd <- hesim::hesim_data(strategies=data.frame(strategy_id=1:2),patients=data.frame(patient_id=1),
                           states=data.frame(state_id=1:2))
    input <- hesim::expand(hd,by=c('strategies','patients')); input$intercept <- 1; input$new <- c(1,0)
    param <- function(ep) {
      x <- s[[ep]]; shift <- if(s$target==ep) s$effect$logEst else 0
      if(x$dist=='exponential') hesim::params_surv(list(rate=data.frame(intercept=log(x$rate),new=shift)),dist='exp')
      else hesim::params_surv(list(shape=data.frame(intercept=log(x$shape)),
            scale=data.frame(intercept=-x$shape*log(x$scale),new=shift)),dist='weibullPH')
    }
    curves <- hesim::create_PsmCurves(hesim::params_surv_list(pfs=param('pfs'),os=param('os')),input_data=input)
    val <- function(tbl) hesim::create_StateVals(hesim::stateval_tbl(tbl,dist='fixed'),n=1,hesim_data=hd)
    u <- val(data.frame(state_id=1:2,est=c(s$utilities$pfs,s$utilities$prog)))
    cost <- val(data.frame(strategy_id=c(1,1,2,2),state_id=c(1,2,1,2),
                   est=c(s$costs$pfs+s$costs$drugInt,s$costs$prog,s$costs$pfs+s$costs$drugComp,s$costs$prog)))
    p <- hesim::Psm$new(survival_models=curves,utility_model=u,cost_models=list(total=cost))
    p$sim_survival(grid(s)); p$sim_stateprobs(); p
  }
  cached <- function(expr) tryCatch(force(expr),error=function(e) e)
  use <- function(x) {if(inherits(x,'error')) stop(conditionMessage(x)); x}
  tryCatch({
    fx <- fromJSON(fixture,simplifyVector=FALSE)
    stopifnot(length(fx$det)>=24,length(fx$psa)==4)
    for(i in seq_along(fx$det)) {
      z <- fx$det[[i]]; s <- z$spec; e <- z$expected; tag <- paste('det',i)
      check(paste(tag,'four survival curves'),'flexsurv',curves_diff(z))
      if(s$settings$counting=='life-table') {
        for(arm in c('Int','Comp')) for(ep in c('pfs','os')) {
          p <- pars(s,ep,arm); o <- pars(s,'os',arm)
          # All current fixture pairs have a common shape: min is another Weibull.
          if(ep=='pfs') {stopifnot(p$b==o$b); p$a <- max(p$a,o$a)}
          key <- paste0(if(ep=='pfs') 'pfsYears' else 'lifeYears0',arm)
          tt <- grid(s); bound <- trap_bound(p,tt)
          check(paste(tag,arm,ep,'quadrature vs gamma identity'),'stats',{
            exact <- p$a^(-1/p$b)/p$b*gamma(1/p$b)*
                     pgamma(p$a*s$settings$horizon^p$b,shape=1/p$b)
            num <- integrate(function(t) exp(-p$a*t^p$b),0,s$settings$horizon,
                             rel.tol=1e-11,abs.tol=1e-11)$value
            cmp(num,exact,1e-9)
          })
          check(paste(tag,arm,ep,'RMST vs quadrature'),'flexsurv',{
            rm <- if(p$b==1) flexsurv::rmst_exp(s$settings$horizon,rate=p$a)
                  else flexsurv::rmst_weibull(s$settings$horizon,shape=p$b,scale=p$a^(-1/p$b))
            num <- integrate(function(t) exp(-p$a*t^p$b),0,s$settings$horizon,rel.tol=1e-11,abs.tol=1e-11)$value
            cmp(rm,num,1e-6)   # flexsurv integrates with stats::integrate defaults; measured error 4e-8..8e-7 years, a package precision limit. The exact value is checked at 1e-9 just above (incomplete gamma).
          },reason='1e-6 years: rmst_weibull uses package-default numerical integration; exactness is checked by the incomplete-gamma identity at 1e-9')
          check(paste(tag,arm,ep,'RMST vs fixture area'),'flexsurv',{
            rm <- if(p$b==1) flexsurv::rmst_exp(s$settings$horizon,rate=p$a)
                  else flexsurv::rmst_weibull(s$settings$horizon,shape=p$b,scale=p$a^(-1/p$b))
            cmp(rm,e[[key]],bound)
          },reason=paste('derived absolute trapezoid bound',format(bound,digits=12)))
        }
      } else rec(paste(tag,'RMST vs fixture areas'),'flexsurv','SKIP',reason='beginning/end areas are not trapezoids')
      p <- cached(make_psm(s))
      crossed <- any(curve(s,'pfs','Int')>curve(s,'os','Int')+1e-14) ||
                 any(curve(s,'pfs','Comp')>curve(s,'os','Comp')+1e-14)
      if(crossed) {
        check(paste(tag,'documented alternate crossing rule'),'hesim',{
          pp <- use(p); st <- as.data.frame(pp$stateprobs_); got <- expected <- numeric()
          for(a in 1:2) {
            pf <- curve(s,'pfs',c('Int','Comp')[a]); os <- curve(s,'os',c('Int','Comp')[a])
            alt <- list(pf,pmax(os-pf,0),1-pmax(pf,os))
            for(k in 1:3) {
              zz <- st[st$strategy_id==a & st$state_id==k,]; zz <- zz[order(zz$t),]
              got <- c(got,zz$prob); expected <- c(expected,alt[[k]])
            }
          }
          cmp(got,expected)
        },reason='package behavior check, NOT validation of fixture min-rule')
        for(what in c('state probabilities','QALYs and life-years','total costs'))
          rec(paste(tag,what),'hesim','SKIP',reason='crossed curves: hesim retains raw PFS; fixture clips PFS to OS')
        next
      }
      check(paste(tag,'state probabilities'),'hesim',{
        pp <- use(p); st <- as.data.frame(pp$stateprobs_); got <- expected <- numeric()
        for(a in 1:2) for(k in 1:3) {
          zz <- st[st$strategy_id==a & st$state_id==k,]; zz <- zz[order(zz$t),]
          stopifnot(nrow(zz)==length(grid(s))); got <- c(got,zz$prob)
          expected <- c(expected,unlist(e[[paste0('state',c('Int','Comp')[a])]][[c('pfs','prog','dead')[k]]]))
        }
        cmp(got,expected)
      })
      method <- switch(s$settings$counting,'life-table'='trapz',beginning='riemann_left',end='riemann_right')
      check(paste(tag,'QALYs and life-years'),'hesim',{
        pp <- use(p); pp$sim_qalys(dr=log1p(s$settings$discountQalys),integrate_method=method)
        zz <- as.data.frame(pp$qalys_)
        got <- unlist(lapply(1:2,function(a) c(sum(zz$qalys[zz$strategy_id==a]),sum(zz$lys[zz$strategy_id==a]))))
        cmp(got,unlist(e[c('qalyInt','lyInt','qalyComp','lyComp')]),1e-9)
      },reason='continuous dr=log1p(annual rate); exact discount-factor mapping')
      if(s$costs$death!=0) rec(paste(tag,'total costs'),'hesim','SKIP',
        reason='cohort starting costs accrue at t=0, not on each later death increment; no matching death-entry convention')
      else check(paste(tag,'total costs'),'hesim',{
        pp <- use(p); pp$sim_costs(dr=log1p(s$settings$discountCosts),integrate_method=method)
        zz <- as.data.frame(pp$costs_)
        cmp(vapply(1:2,function(a) sum(zz$costs[zz$strategy_id==a]),0),unlist(e[c('costInt','costComp')]),1e-7)
      },reason='zero death cost; dr=log1p(annual rate)')
    }
    for(i in seq_along(fx$psa)) {
      q <- fx$psa[[i]]; dc <- unlist(q$dC); dq <- unlist(q$dQ); w <- unlist(q$wtp); tag <- paste('psa',i)
      stopifnot(length(q$draws)==500,length(dc)==500,length(dq)==500)
      ps <- cached(dampack::make_psa_obj(cost=data.frame(Comp=rep(0,500),Int=dc),
        effectiveness=data.frame(Comp=rep(0,500),Int=dq),
        parameters=data.frame(logEffect=vapply(q$draws,function(d) d$logEffect,0)),strategies=c('Comp','Int')))
      check(paste(tag,'ICER of means'),'dampack',{
        ic <- as.data.frame(dampack::calculate_icers(c(0,mean(dc)),c(0,mean(dq)),c('Comp','Int')))
        cmp(ic$ICER[ic$Strategy=='Int'],q$icer,1e-8*max(1,abs(q$icer)))
      })
      check(paste(tag,'CEAC'),'dampack',{
        ce <- dampack::ceac(wtp=w,psa=use(ps))
        cmp(vapply(w,function(k) ce$Proportion[ce$Strategy=='Int' & ce$WTP==k],0),q$ceac,1e-12)
      })
      check(paste(tag,'EVPI'),'dampack',{
        el <- dampack::calc_exp_loss(use(ps),wtp=w)
        got <- vapply(w,function(k) {x <- el[el$WTP==k,]; stopifnot(nrow(x)==2); min(x$Expected_Loss)},0)
        cmp(got,q$evpi,1e-6)
      })
      b <- cached(BCEA::bcea(e=cbind(Comp=0,Int=dq),c=cbind(Comp=0,Int=dc),ref=2,
                            interventions=c('Comp','Int'),Kmax=max(w),k=w))
      check(paste(tag,'ICER of means'),'BCEA',cmp(as.numeric(use(b)$ICER),q$icer,1e-8*max(1,abs(q$icer))))
      check(paste(tag,'CEAC'),'BCEA',{bb <- use(b); cmp(as.numeric(bb$ceac[match(w,bb$k)]),q$ceac,1e-12)})
      check(paste(tag,'EVPI'),'BCEA',{bb <- use(b); cmp(as.numeric(bb$evi[match(w,bb$k)]),q$evpi,1e-6)})
      check(paste(tag,'mean INB'),'BCEA',{
        bb <- use(b); cmp(as.numeric(bb$eib[match(w,bb$k)]),q$meanInb,1e-6)
      })
    }
    bad <- fx
    bad$det[[1]]$expected$sOsInt[[2]] <- bad$det[[1]]$expected$sOsInt[[2]]*1.001
    bad$psa[[1]]$meanInb[[2]] <- bad$psa[[1]]$meanInb[[2]]+100
    cat('\nNEGATIVE CONTROL (copy only; expected FAIL rows excluded from real counts):\n')
    x <- check('tampered sOsInt','flexsurv',curves_diff(bad$det[[1]]),control=TRUE)
    q <- bad$psa[[1]]; w <- unlist(q$wtp)
    b <- BCEA::bcea(e=cbind(Comp=0,Int=unlist(q$dQ)),c=cbind(Comp=0,Int=unlist(q$dC)),ref=2,
                   interventions=c('Comp','Int'),Kmax=max(w),k=w)
    y <- check('tampered mean INB','BCEA',cmp(as.numeric(b$eib[match(w,b$k)]),q$meanInb,1e-6),control=TRUE)
    check('negative control detects both corruptions','reference',if(x=='FAIL' && y=='FAIL') 0 else 2)
  },error=function(e) rec('validation execution','reference','FAIL',reason=conditionMessage(e)))
  counts <- setNames(lapply(c('PASS','FAIL','SKIP'),function(s) sum(vapply(rows,function(x) x$status==s,TRUE))),c('PASS','FAIL','SKIP'))
  cat('\nREAL FIXTURE: PASS',counts$PASS,'FAIL',counts$FAIL,'SKIP',counts$SKIP,'\n')
  writeLines(toJSON(list(R=R.version.string,fixture=fixture,packages=versions,counts=counts,results=rows,
                         negativeControl=controls),auto_unbox=TRUE,digits=NA,null='null'),result,useBytes=TRUE)
  if(counts$FAIL>0) 1L else 0L
}
quit(status=main())
