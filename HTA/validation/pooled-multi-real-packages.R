# Run from repository root. Reads synthetic fixture; never sources its generator.
# Optional arguments: fixture path, result prefix. stdout is the report.
# Hardcode disclosure | static: adapters, tolerances, expected schema;
#                     | dynamic: all package outputs, comparisons and counts.
# Relative tolerance means abs(a-b) <= tol * max(1,abs(expected)), elementwise.
# NULL entries must match package NA positions, not be silently discarded.
main <- function() {
  args<-commandArgs(trailingOnly=TRUE)
  path<-if(length(args)) args[1] else 'hub/shared/tests/unit/hta-pooled-multi-r-validation.json'
  prefix<-if(length(args)>1) args[2] else 'HTA/validation/pooled-multi-real-packages'
  results<-list(); versions<-list(); available<-list(); reasons<-list()
  record<-function(name,pkg,status,reason='') {
    results[[length(results)+1L]]<<-list(check=name,package=pkg,status=status,reason=reason)
    cat(sprintf('%s: %s [%s]%s\n',name,status,pkg,if(nzchar(reason)) paste0(' ',reason) else ''))
  }
  check<-function(name,pkg,expr) {
    if(!is.null(available[[pkg]]) && !available[[pkg]]) {
      record(name,pkg,'SKIP',reasons[[pkg]]); return(invisible(FALSE))
    }
    tryCatch({force(expr); record(name,pkg,'PASS'); TRUE},error=function(e) {
      record(name,pkg,'FAIL',conditionMessage(e)); FALSE
    })
  }
  num<-function(x) vapply(x,function(z) if(is.null(z)) NA_real_ else as.numeric(z),0)
  mat<-function(x) do.call(rbind,lapply(x,num))
  equal<-function(got,want,tol=1e-9) {
    stopifnot(length(got)>0,length(got)==length(want),identical(dim(got),dim(want)),
              identical(is.na(got),is.na(want)))
    keep<-!is.na(want)
    stopifnot(all(is.finite(got[keep])),all(is.finite(want[keep])))
    delta<-abs(got[keep]-want[keep])/(tol*pmax(1,abs(want[keep])))
    if(any(delta>1)) stop(sprintf('difference/tolerance = %.12g',max(delta)))
    invisible(TRUE)
  }
  cat(R.version.string,'\nFixture:',path,'\n')
  for(p in c('jsonlite','dampack','BCEA','voi','hesim','flexsurv')) {
    versions[[p]]<-tryCatch(as.character(packageVersion(p)),error=function(e) 'not installed')
    available[[p]]<-tryCatch({suppressPackageStartupMessages(loadNamespace(p)); TRUE},error=function(e) {
      reasons[[p]]<<-conditionMessage(e); FALSE
    })
    cat(p,versions[[p]],if(available[[p]]) 'loads' else paste('SKIPPED:',reasons[[p]]),'\n')
  }
  cat('heemod: SKIPPED (Application Control blocks its DLL; no load attempted)\n')
  record('heemod','heemod','SKIP','Application Control blocks its DLL; no load attempted')
  conventions<-c('Synthetic test inputs, not clinical estimates.',
    'First frontier strategy and D/ED increments are null; stable input order breaks identical cost/effect ties.',
    'Negative incremental costs refer to comparator-relative savings: cost-sorted frontier increments cannot be negative.',
    'Invalid baseline pEvent+dBg > 1 is rejected; endpoint pEvent=1 uses dBg=0.',
    'Absent draw keys use typed values; explicit null is invalid. Strategy indices are 1-based.',
    'Frontier itself is WTP-independent; changing frontier with WTP is interpreted as changing optimal frontier strategy.',
    'BCEA bcea$ceac is pairwise; multi.ce$p_best_overall is the all-strategy CEAC. bcea$evi is multistrategy EVPI.',
    'Covariance tolerance is 3*sqrt((Sigma_ij^2+Sigma_ii*Sigma_jj)/(S-1)); draws rounded before evaluation.')
  cat(paste(conventions,collapse='\n'),'\n')
  icers<-function(cost,effect,names,expected) {
    z<-as.data.frame(dampack::calculate_icers(cost,effect,names))
    stopifnot(nrow(z)==length(names),setequal(z$Strategy,names))
    z<-z[match(names,z$Strategy),]
    stopifnot(identical(as.character(z$Status),unlist(expected$status,use.names=FALSE)))
    equal(as.numeric(z$ICER),num(expected$icer))
    equal(as.numeric(z$Inc_Cost),num(expected$incCost))
    equal(as.numeric(z$Inc_Effect),num(expected$incEffect))
    f<-z[z$Status=='ND',]; f<-f[order(f$Cost,-f$Effect),]
    stopifnot(identical(as.character(f$Strategy),unlist(expected$frontier,use.names=FALSE)))
  }
  tryCatch({
    fx<-jsonlite::fromJSON(path,simplifyVector=FALSE)
    check('fixture coverage','reference',{
      stopifnot(length(fx$frontier)>=30,length(fx$det)>=24,length(fx$psa)==4,
        all(vapply(fx$psa,function(p) length(p$draws)==400,TRUE)))
    })
    for(i in seq_along(fx$frontier)) {
      x<-fx$frontier[[i]]
      check(paste('frontier',i),'dampack',icers(num(x$cost),num(x$effect),unlist(x$names),x$expected))
    }
    for(i in seq_along(fx$det)) {
      x<-fx$det[[i]]
      check(paste('det',i,'frontier'),'dampack',icers(num(x$expected$cost),num(x$expected$qaly),
        vapply(x$spec$strategies,`[[`,'','name'),x$expected$frontier))
    }
    for(i in seq_along(fx$psa)) {
      x<-fx$psa[[i]]; e<-x$expected; cost<-mat(e$cost); qaly<-mat(e$qaly)
      w<-num(x$wtp); nm<-vapply(x$spec$strategies,`[[`,'','name'); n<-length(nm)
      check(paste('psa',i,'shape and means'),'reference',{
        stopifnot(identical(dim(cost),c(400L,as.integer(n))),identical(dim(qaly),dim(cost)),
                  identical(w,c(0,5000,20000,30000,50000,100000)))
        equal(colMeans(cost),num(e$meanCost)); equal(colMeans(qaly),num(e$meanQaly))
      })
      check(paste('psa',i,'empirical covariance'),'reference',{
        cv<-mat(x$cov); logs<-do.call(rbind,lapply(x$draws,function(d) num(d$logEffect)))
        sigma<-sqrt((cv^2+outer(diag(cv),diag(cv)))/(nrow(logs)-1))
        stopifnot(all(abs(cov(logs)-cv)<=3*sigma))
      })
      check(paste('psa',i,'frontier of means'),'dampack',icers(colMeans(cost),colMeans(qaly),nm,e$frontierOfMeans))
      b<-NULL
      check(paste('psa',i,'BCEA construction'),'BCEA',{
        b<-BCEA::multi.ce(BCEA::bcea(eff=qaly,cost=cost,ref=1,interventions=nm,Kmax=max(w),k=w))
        stopifnot(identical(as.numeric(b$k),w))
      })
      check(paste('psa',i,'CEAC'),'BCEA',equal(unname(b$p_best_overall),mat(e$ceac),1e-8))
      check(paste('psa',i,'EVPI evi'),'BCEA',equal(as.numeric(b$evi),num(e$evpi),1e-8))
      check(paste('psa',i,'CEAF'),'BCEA',equal(as.numeric(b$ceaf),num(e$ceaf),1e-8))
      check(paste('psa',i,'CEAF strategy'),'BCEA',equal(as.numeric(b$best),num(e$ceafStrategy),1e-8))
      h<-NULL
      check(paste('psa',i,'hesim construction'),'hesim',{
        h<-hesim::cea(data.frame(sample=rep(1:400,n),strategy=rep(seq_len(n),each=400),
          effect=as.vector(qaly),cost=as.vector(cost)),k=w,sample='sample',strategy='strategy',e='effect',c='cost')
      })
      check(paste('psa',i,'CEAC'),'hesim',{
        z<-as.data.frame(h$mce); got<-matrix(NA_real_,length(w),n)
        stopifnot(nrow(z)==length(w)*n,!anyDuplicated(z[c('k','strategy')]))
        got[cbind(match(z$k,w),z$strategy)]<-z$prob
        equal(got,mat(e$ceac),1e-8)
      })
      check(paste('psa',i,'EVPI'),'hesim',{
        z<-as.data.frame(h$evpi); stopifnot(nrow(z)==length(w),!anyDuplicated(z$k))
        equal(z$evpi[match(w,z$k)],num(e$evpi),1e-8)
      })
    }
    check('negative control: corrupted fixture cost is detected','dampack',{
      broken<-fx; broken$frontier[[1]]$cost[[2]]<-broken$frontier[[1]]$cost[[2]]+12345
      x<-broken$frontier[[1]]
      failure<-tryCatch({icers(num(x$cost),num(x$effect),unlist(x$names),x$expected); NULL},error=function(e) conditionMessage(e))
      stopifnot(!is.null(failure))
      cat('NEGATIVE CONTROL expected FAIL:',failure,'\n')
    })
  },error=function(e) record('validation execution','reference','FAIL',conditionMessage(e)))
  counts<-setNames(lapply(c('PASS','FAIL','SKIP'),function(s) sum(vapply(results,function(r) r$status==s,TRUE))),c('PASS','FAIL','SKIP'))
  jsonlite::write_json(list(R=R.version.string,fixture=path,packages=versions,conventions=conventions,counts=counts,results=results),
    paste0(prefix,'-result.json'),auto_unbox=TRUE,digits=NA,null='null',pretty=TRUE)
  cat('PASS',counts$PASS,'FAIL',counts$FAIL,'SKIP',counts$SKIP,'\n')
  if(counts$FAIL>0) 1L else 0L
}
quit(status=main())
