# Black-box API calls only. Artificial fixtures, not clinical evidence.
.libPaths(c(strsplit(Sys.getenv('R_LIBS'), ';', fixed=TRUE)[[1]], .libPaths()))
stopifnot(packageVersion('fragility') == '2.0')
versions <- setNames(lapply(c('fragility','metafor','meta'), function(p) as.character(packageVersion(p))), c('fragility','metafor','meta'))
print(versions)
base <- data.frame(e1=c(8,5,11,3,7),n1=c(100,90,120,60,110),e0=c(18,14,21,9,16),n0=c(100,95,118,62,108))
sets <- list(base=base,heterogeneous=transform(base,e1=c(1,12,3,5,2)),zero=transform(base,e1=c(0,5,11,3,7)),extreme=rbind(base,data.frame(e1=c(0,10),n1=c(12,10),e0=c(0,11),n0=c(13,11))))
features <- commandArgs(TRUE)
if(!length(features)) features <- c('F40','F41','F42','F43','F44','F45','F46','F49')
for(feature in features) {
  variants <- switch(feature,F40=list(list(test='t')),F41=list(list(test='knha')),F42=list(list(test='adhoc')),F43=list(list(drop00=TRUE),list(drop00=FALSE)),F44=list(list(add=.1),list(add=1)),F45=lapply(c('all','only0','if0all','none'),function(x) list(to=x)),F46=list(list(tau2=0),list(tau2=.1),list(tau2=1)),F49=list(list()),`B2-combinations`=lapply(c('z','t','knha','adhoc'),function(x)list(test=x,drop00=TRUE,add=.1,to='if0all',tau2=.1)))
  cases <- list()
  for(dataset in names(sets)) for(measure in c('OR','RR','RD')) for(v in variants) {
    x <- sets[[dataset]]
    opts <- modifyList(list(measure=measure,method='DL',alpha=.05,nullValue=if(measure=='RD')0 else 1,test='z',drop00=FALSE,add=.5,to='only0'),v)
    fa <- c(as.list(x),list(measure=measure,method='DL'),v)
    result <- tryCatch({
      fitargs <- c(list(ai=x$e1,bi=x$n1-x$e1,ci=x$e0,di=x$n0-x$e0,measure=measure,method='DL',drop00=FALSE),v)
      if('drop00' %in% names(v)) fitargs <- modifyList(fitargs,v) # avoid duplicate formal
      fitargs <- fitargs[!duplicated(names(fitargs),fromLast=TRUE)]
      fit <- do.call(metafor::rma.uni,fitargs)
      significant <- fit$ci.ub<0 || fit$ci.lb>0
      # Do not run reverse FI: the page intentionally does not offer it.
      f <- if(significant || feature=='F49') do.call(fragility::frag.ma,fa) else NULL
      path <- if(significant) Map(function(s,g0,g1) list(study=s,arm=if(g0!=0)'control' else 'treatment',dir=if(g0!=0)g0 else g1),f$sid.iter,f$g0.mod.iter,f$g1.mod.iter) else list()
      list(pooled=list(est=as.numeric(fit$b),lo=fit$ci.lb,hi=fit$ci.ub,tau2=fit$tau2,pval=if(is.null(f))fit$pval else f$pval.ori),FI=if(significant)f$FI else NULL,FQ=if(significant)f$FQ else NULL,path=path)
    },error=function(e)list(error=conditionMessage(e)))
    cases[[length(cases)+1]] <- c(list(id=paste(dataset,measure,paste(unlist(v),collapse='/')),studies=x,options=opts),result)
  }
  jsonlite::write_json(list(feature=feature,versions=versions,cases=cases),paste0('fragility/tests/fixtures/',feature,'.json'),digits=17,auto_unbox=TRUE,null='null',pretty=TRUE)
  cat(feature,length(cases),'cases\n')
}
