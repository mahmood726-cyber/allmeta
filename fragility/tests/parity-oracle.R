# Black-box calls only; no package implementation is inspected.
# Run from repository root; optional feature argument F26..F33.
.libPaths(c(strsplit(Sys.getenv('R_LIBS'), ';', fixed=TRUE)[[1]], .libPaths()))
stopifnot(packageVersion('fragility') == '2.0')
versions <- setNames(lapply(c('fragility','metafor','meta'), function(p) as.character(packageVersion(p))), c('fragility','metafor','meta'))
print(versions)
args <- commandArgs(TRUE)
features <- if (length(args)) args else paste0('F',26:33)
base <- data.frame(e1=c(8,5,11,3,7), n1=c(100,90,120,60,110), e0=c(18,14,21,9,16), n0=c(100,95,118,62,108))
# Explicit artificial test inputs, not clinical evidence or research findings.
sets <- list(example=base, reversed=base[c('e0','n0','e1','n1')], heterogeneous=transform(base,e1=c(1,12,3,5,2)), zero=transform(base,e1=c(0,5,11,3,7)))
names(sets$reversed) <- names(base)
for (feature in features) {
  cases <- list()
  for (dataset in names(sets)) for (measure in c('OR','RR','RD')) {
    method <- switch(feature,F28='FE',F29='HE',F30='HS',F31='SJ',F32='EB',F33='PM','DL')
    alphas <- if (feature=='F26') c(.01,.1,.2) else .05
    nulls <- if(feature=='F27') {if(measure=='RD') c(-.02,.03) else c(.8,1.2)} else if(measure=='RD') 0 else 1
    for(alpha in alphas) for(null in nulls) {
      x <- sets[[dataset]]
      fit <- metafor::rma.uni(ai=x$e1,bi=x$n1-x$e1,ci=x$e0,di=x$n0-x$e0,measure=measure,method=method,level=100*(1-alpha),drop00=FALSE)
      nv <- if(measure=='RD') null else log(null)
      significant <- fit$ci.ub < nv || fit$ci.lb > nv
      fa <- c(as.list(x),list(measure=measure,method=method,alpha=alpha))
      fa[[measure]] <- null
      # The existing page intentionally offers significant-to-nonsignificant FI only.
      f <- if(significant) do.call(fragility::frag.ma,fa) else NULL
      cases[[length(cases)+1]] <- list(id=paste(dataset,measure,alpha,null), studies=x,
        options=list(measure=measure,method=method,alpha=alpha,nullValue=null),
        pooled=list(est=as.numeric(fit$b),lo=fit$ci.lb,hi=fit$ci.ub,tau2=fit$tau2),
        FI=if(significant) f$FI else NULL,FQ=if(significant) f$FQ else NULL,
        path=if(significant) Map(function(s,g0,g1) list(study=s,arm=if(g0!=0)'control' else 'treatment',dir=if(g0!=0)g0 else g1), f$sid.iter,f$g0.mod.iter,f$g1.mod.iter) else list())
    }
  }
  jsonlite::write_json(list(feature=feature,versions=versions,cases=cases),paste0('fragility/tests/fixtures/',feature,'.json'),digits=17,auto_unbox=TRUE,null='null',pretty=TRUE)
  cat(feature,length(cases),'cases\n')
}
