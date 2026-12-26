args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args) == 1)
library(metafor)
library(meta)
stopifnot(as.character(packageVersion('metafor')) == '5.2.1', as.character(packageVersion('meta')) == '8.5.0')
cat('metafor', as.character(packageVersion('metafor')), 'meta', as.character(packageVersion('meta')), '\n')
# Synthetic UI example: a software test fixture, not clinical evidence.
d <- data.frame(ai=c(0,2,0,1,3,0,2,1),n1i=c(250,500,180,320,600,95,450,210),ci=c(1,5,3,4,7,2,6,3),n2i=c(248,510,182,325,605,98,445,215))
f <- rma.glmm(measure='OR', ai=ai, bi=n1i-ai, ci=ci, di=n2i-ci, data=d, model='UM.FS')
print(f)
pack <- function(f) list(theta=as.numeric(coef(f)), se=as.numeric(f$se), k=f$k, tau2=f$tau2, z=as.numeric(f$zval), p=as.numeric(f$pval), lo=as.numeric(f$ci.lb), hi=as.numeric(f$ci.ub))
rows <- lapply(seq_len(nrow(d)), function(i) list(label=paste0('Study ',i), events_T=d$ai[i], n_T=d$n1i[i], events_C=d$ci[i], n_C=d$n2i[i]))
intervals <- lapply(c(80,90,95,99), function(level) {
  lapply(c('z','t'), function(test) {
    x <- rma.glmm(measure='OR', ai=ai, n1i=n1i, ci=ci, n2i=n2i, data=d, model='UM.FS', level=level, test=test)
    p <- predict(x, level=level)
    list(level=level,test=test,fit=pack(x),pi=c(p$pi.lb,p$pi.ub))
  })
})
sub <- rma.glmm(measure='OR', ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=d,model='UM.FS',subset=c(1,3,4,6,8))
m <- metabin(ai,n1i,ci,n2i,data=d,method='GLMM',model.glmm='UM.FS')
invalid <- lapply(list(c(-1,10,2,10),c(1,-1,2,10)), function(v) tryCatch({rma.glmm(measure='OR',ai=c(v[1],2),bi=c(v[2],10),ci=c(v[3],3),di=c(v[4],10));'accepted'},error=function(e) conditionMessage(e)))
# A synthetic heterogeneous fixture exercises positive tau2 (not a research claim).
h <- d; h$ai <- c(1,20,3,30,4,40,2,25)
hf <- rma.glmm(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=h,model='CM.AL')
hp <- predict(hf)
bad <- d; bad$ai[2] <- -1
advantage <- list(
  metafor=tryCatch({rma.glmm(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=bad);'accepted'},error=function(e)conditionMessage(e)),
  meta=tryCatch({metabin(ai,n1i,ci,n2i,data=bad,method='GLMM');'accepted'},error=function(e)conditionMessage(e)))
acceptance <- lapply(c(1.5,NA,Inf),function(v) {b <- d;b$ai[2]<-v;tryCatch({rma.glmm(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=b,model='UM.FS');'accepted'},error=function(e)conditionMessage(e))})
out <- list(versions=list(metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta'))),rows=rows,fit=pack(f),intervals=unlist(intervals,recursive=FALSE),subset=list(indices=c(1,3,4,6,8),fit=pack(sub)),yi=as.numeric(f$yi),vi=as.numeric(f$vi),meta=list(theta=m$TE.random,se=m$seTE.random),invalid=invalid,heterogeneous=list(fit=pack(hf),pi=c(hp$pi.lb,hp$pi.ub)),advantage=advantage,acceptance=acceptance)
jsonlite::write_json(out,args[1],digits=16,auto_unbox=TRUE,pretty=TRUE,na='null')
