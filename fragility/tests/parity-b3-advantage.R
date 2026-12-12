# R analysis objects are snapshots: changing source data does not invalidate them.
.libPaths(c(strsplit(Sys.getenv('R_LIBS'), ';', fixed=TRUE)[[1]], .libPaths()))
d <- data.frame(e1=c(2,3),n1=c(20,30),e0=c(10,12),n0=c(20,30))
f <- fragility::frag.ma(data=d,e1=e1,n1=n1,e0=e0,n0=n0,method='DL')
m <- metafor::rma.uni(ai=d$e1,bi=d$n1-d$e1,ci=d$e0,di=d$n0-d$e0,method='DL',measure='OR')
mm <- meta::metabin(event.e=d$e1,n.e=d$n1,event.c=d$e0,n.c=d$n0,sm='OR',method='Inverse',method.tau='DL')
old <- list(f=f,m=m,mm=mm)
d$e1 <- d$e0
stopifnot(identical(f,old$f),identical(m,old$m),identical(mm,old$mm))
cat('fragility, metafor, and meta objects remain unchanged after source edit; no automatic stale-result invalidation.\n')
jsonlite::write_json(list(snapshotUnchanged=TRUE,packages=c(fragility=as.character(packageVersion('fragility')),metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta')))), 'fragility/tests/fixtures/B3-advantage.json',auto_unbox=TRUE,pretty=TRUE)
