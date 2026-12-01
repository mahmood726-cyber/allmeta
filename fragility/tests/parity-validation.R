.libPaths(c(strsplit(Sys.getenv('R_LIBS'),';',fixed=TRUE)[[1]],.libPaths()))
stopifnot(packageVersion('fragility')=='2.0')
x <- list(e1=c(2,3),n1=c(20,30),e0=c(10,12),n0=c(20,30))
cases <- list(
  list(id='alpha-zero',options=list(alpha=0)),list(id='alpha-one',options=list(alpha=1)),
  list(id='alpha-negative',options=list(alpha=-.1)),list(id='alpha-over-one',options=list(alpha=1.01)),
  list(id='OR-zero',options=list(measure='OR',nullValue=0)),list(id='RR-negative',options=list(measure='RR',nullValue=-1)),
  list(id='RD-over-one',options=list(measure='RD',nullValue=1.01)),list(id='RD-under-minus-one',options=list(measure='RD',nullValue=-1.01)),
  list(id='row-two-events',options=list(),field='e1',value=31),
  list(id='row-two-negative',options=list(),field='e0',value=-1),
  list(id='row-two-total',options=list(),field='n1',value=0),
  list(id='row-two-fractional',options=list(),field='e1',value=3.5),
  list(id='row-two-fractional-even',options=list(),field='e1',value=2.5),
  list(id='zero-arm',options=list(),zero=TRUE),
  list(id='RD-minus-one',options=list(measure='RD',nullValue=-1),tiny=TRUE),
  list(id='RD-one',options=list(measure='RD',nullValue=1),tiny=TRUE))
out <- lapply(cases,function(c) {
  rows<-x
  if(isTRUE(c$zero)) {rows$e1[2]<-0; rows$n1[2]<-0}
  if(isTRUE(c$tiny)) rows<-list(e1=c(0,1),n1=c(2,3),e0=c(1,2),n0=c(2,3))
  if(!is.null(c$field)) rows[[c$field]][2]<-c$value
  opts<-c$options
  if(!is.null(opts$nullValue)) {opts[[opts$measure]]<-opts$nullValue; opts$nullValue<-NULL}
  setTimeLimit(elapsed=3,transient=TRUE)
  result<-NULL
  err<-tryCatch({result<-suppressWarnings(do.call(fragility::frag.ma,c(rows,opts)));NULL},error=function(e)conditionMessage(e))
  setTimeLimit(cpu=Inf,elapsed=Inf,transient=FALSE)
  c$studies<-as.data.frame(rows); c$error<-err
  if(!is.null(result)) c$accepted<-list(data=result$data,est=result$est.ori,lo=unname(result$ci.ori[1]),hi=unname(result$ci.ori[2]),FI=result$FI)
  c
})
jsonlite::write_json(out,'fragility/tests/fixtures/parity-validation.json',auto_unbox=TRUE,digits=17,pretty=TRUE,null='null')
print(out)
# Advantage baseline: both packages refuse this invalid row, but do not identify its source row.
bad<-x; bad$e1[2]<-31
adv<-list(
 fragility=tryCatch(do.call(fragility::frag.ma,bad),error=function(e)conditionMessage(e)),
 metafor=tryCatch(metafor::rma.uni(ai=bad$e1,bi=bad$n1-bad$e1,ci=bad$e0,di=bad$n0-bad$e0,measure='OR'),error=function(e)conditionMessage(e)),
 meta=tryCatch({m<-meta::metabin(event.e=bad$e1,n.e=bad$n1,event.c=bad$e0,n.c=bad$n0); list(accepted=TRUE,k=m$k)},error=function(e)conditionMessage(e)))
jsonlite::write_json(adv,'fragility/tests/fixtures/parity-advantage.json',auto_unbox=TRUE,pretty=TRUE)
print(adv)
