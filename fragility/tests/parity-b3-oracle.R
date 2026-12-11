# Black-box calls only. Artificial test inputs, not clinical evidence.
.libPaths(c(strsplit(Sys.getenv('R_LIBS'), ';', fixed=TRUE)[[1]], .libPaths()))
stopifnot(packageVersion('fragility') == '2.0')
versions <- setNames(lapply(c('fragility','metafor','meta'), function(p) as.character(packageVersion(p))),c('fragility','metafor','meta'))
print(versions)
base <- data.frame(e1=c(8,5,11,3,7),n1=c(100,90,120,60,110),e0=c(18,14,21,9,16),n0=c(100,95,118,62,108))
sets <- list(base=base,heterogeneous=transform(base,e1=c(1,12,3,5,2)),zero=transform(base,e1=c(0,5,11,3,7)),reverse=transform(base,e1=base$e0,e0=base$e1,n1=base$n0,n0=base$n1),null=transform(base,e1=base$e0,n1=base$n0))
cases <- list()
for(dataset in names(sets)) for(measure in c('OR','RR','RD')) {
 x <- sets[[dataset]]
 fit <- metafor::rma.uni(ai=x$e1,bi=x$n1-x$e1,ci=x$e0,di=x$n0-x$e0,measure=measure,method='DL',drop00=FALSE)
 sig <- fit$ci.lb>0 || fit$ci.ub<0
 f <- if(sig) do.call(fragility::frag.ma,c(as.list(x),list(measure=measure,method='DL'))) else NULL
 if(dataset=='base' && measure=='OR') {
   str(f)
   pdf(tempfile(fileext='.pdf')); plot(f); dev.off()
 }
 path <- if(sig) Map(function(s,g0,g1) list(study=s,arm=if(g0!=0)'control' else 'treatment',dir=if(g0!=0)g0 else g1),f$sid.iter,f$g0.mod.iter,f$g1.mod.iter) else list()
 trajectory <- list(); changed <- x
 for(j in seq_along(path)) {
   m <- path[[j]]; key <- if(m$arm=='control')'e0' else 'e1'
   changed[m$study,key] <- changed[m$study,key]+m$dir
   trajectory[[j]] <- list(step=j,e0=changed$e0,e1=changed$e1)
 }
 cases[[length(cases)+1]] <- list(id=paste(dataset,measure),studies=x,options=list(measure=measure,method='DL'),est=if(sig)f$est.iter else list(),ci=if(sig)f$ci.iter else list(),path=path,trajectory=trajectory,heterogeneity=list(tau2=fit$tau2,Q=fit$QE,I2=fit$I2))
}
# Named-column API: evaluate R's documented non-standard column expressions.
named <- setNames(base,c('treated','total treated','control','total control'))
mapped <- fragility::frag.ma(data=named,e1=treated,n1=`total treated`,e0=control,n0=`total control`,method='DL')
bad <- named; bad$treated[2] <- -1
badResult <- tryCatch({fragility::frag.ma(data=bad,e1=treated,n1=`total treated`,e0=control,n0=`total control`,method='DL');'accepted'},error=function(e)conditionMessage(e))
out <- list(versions=versions,cases=cases,mapping=list(data=named,columns=list(e1='treated',n1='total treated',e0='control',n0='total control'),FI=mapped$FI,bad=bad,badResult=badResult))
jsonlite::write_json(out,'fragility/tests/fixtures/B3.json',digits=17,auto_unbox=TRUE,null='null',pretty=TRUE)
cat('Cases:',length(cases),'\nInvalid named input:',badResult,'\n')
