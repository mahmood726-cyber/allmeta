args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==1)
library(metafor)
library(meta)
stopifnot(as.character(packageVersion('metafor'))=='5.2.1', as.character(packageVersion('meta'))=='8.5.0')
cat('metafor',as.character(packageVersion('metafor')),'meta',as.character(packageVersion('meta')),'\n')
# Synthetic software fixtures, not clinical records. Capture actual forest CI segments.
d <- data.frame(ai=c(0,2,0,1,3,0,2,1),n1i=c(250,500,180,320,600,95,450,210),ci=c(1,5,3,4,7,2,6,3),n2i=c(248,510,182,325,605,98,445,215))
pdf(NULL)
segments_seen <- list()
trace(graphics::segments,tracer=quote({
  if(length(x0)==1 && length(y0)==1 && isTRUE(y0==y1) && isTRUE(x0!=x1))
    segments_seen[[length(segments_seen)+1]] <<- list(lo=x0,hi=x1,row=y0)
}),print=FALSE)
cases <- lapply(c('zeros','positive','heterogeneous','excluded','fractional','missing'),function(kind){
  z<-d
  if(kind=='positive')z$ai[z$ai==0]<-1
  if(kind=='heterogeneous')z$ai<-c(1,20,3,30,4,40,2,25)
  if(kind=='excluded'){z$ci[1]<-0;z$ai[2]<-z$n1i[2];z$ci[2]<-z$n2i[2]}
  if(kind=='fractional')z$ai[2]<-1.5
  if(kind=='missing')z$ai[2]<-NA
  f<-rma.glmm(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=z,model='UM.FS')
  segments_seen <<- list()
  forest.rma(f,alim=c(-100,100))
  ci<-segments_seen
  # forest draws in reverse study order, retaining vertical gaps for omitted studies.
  forest<-lapply(seq_along(f$yi.f),function(i){
    hit<-Filter(function(s)isTRUE(abs((s$lo+s$hi)/2-f$yi.f[i])<1e-10),ci)
    list(x=unname(f$yi.f[i]),lo=if(length(hit))hit[[1]]$lo else NA,hi=if(length(hit))hit[[1]]$hi else NA)
  })
  coords<-function(p)list(x=as.numeric(p$x),y=as.numeric(p$y))
  list(kind=kind,rows=lapply(seq_len(nrow(z)),function(i)list(label=paste0('Study ',i),events_T=z$ai[i],n_T=z$n1i[i],events_C=z$ci[i],n_C=z$n2i[i])),
    fit=list(theta=as.numeric(coef(f)),se_theta=as.numeric(f$se),tau2=f$tau2,k=f$k,ok=TRUE),
    forest=forest,pooled=c(f$ci.lb,f$ci.ub),
    funnel=coords(funnel.rma(f)),funnelVariance=coords(funnel.rma(f,yaxis='vi')),
    labbe=coords(labbe.rma(f)),radial=coords(radial.rma(f)),radialCentered=coords(radial.rma(f,center=TRUE)))
})
bad<-d;bad$ai[2]<- -1
advantage<-list(metafor=tryCatch({rma.glmm(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=bad);'accepted'},error=function(e)conditionMessage(e)),meta=tryCatch({metabin(ai,n1i,ci,n2i,data=bad,method='GLMM');'accepted'},error=function(e)conditionMessage(e)))
jsonlite::write_json(list(versions=list(metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta'))),cases=cases,advantage=advantage),args[1],digits=16,auto_unbox=TRUE,pretty=TRUE,na='null')
dev.off()
