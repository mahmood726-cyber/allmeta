args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==1)
library(metafor)
library(meta)
stopifnot(as.character(packageVersion('metafor'))=='5.2.1', as.character(packageVersion('meta'))=='8.5.0')
cat('metafor',as.character(packageVersion('metafor')),'meta',as.character(packageVersion('meta')),'\n')
# Synthetic software fixtures; no clinical identifiers or empirical claims.
d <- data.frame(ai=c(0,2,0,1,3,0,2,1),n1i=c(250,500,180,320,600,95,450,210),ci=c(1,5,3,4,7,2,6,3),n2i=c(248,510,182,325,605,98,445,215))
rows <- function(z) lapply(seq_len(nrow(z)),function(i) list(label=paste('Study',i),events_T=z$ai[i],n_T=z$n1i[i],events_C=z$ci[i],n_C=z$n2i[i]))
rankcases <- lapply(c('zeros','positive','ties','fractional','missing','excluded','two','constant','large'),function(kind){
 z<-d
 if(kind=='positive')z$ai[z$ai==0]<-1
 if(kind=='ties')z[2,]<-z[1,]
 if(kind=='fractional')z$ai[2]<-1.5
 if(kind=='missing')z$ai[2]<-NA
 if(kind=='excluded')z$ci[1]<-0
 if(kind=='two')z<-z[1:2,]
 if(kind=='constant')z<-z[rep(2,4),]
 if(kind=='large'){z<-z[rep(1:8,7),];z$n1i<-z$n1i+seq_len(nrow(z))}
 e<-escalc(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=z,drop00=TRUE)
 r<-ranktest(e$yi,vi=e$vi)
 asym<-ranktest(e$yi,vi=e$vi,exact=FALSE)
 list(kind=kind,rows=rows(z),tau=r$tau,p=r$pval,asymP=asym$pval)
})
f<-rma.glmm(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=d,model='UM.FS',verbose=TRUE)
m<-metabin(ai,n1i,ci,n2i,data=d,sm='OR',method='GLMM',model.glmm='UM.FS',warn=TRUE)
loo<-metainf(m,pooled='random');cum<-metacum(m,pooled='random')
fractional<-d;fractional$ai[2]<-1.5
fractionalResult<-tryCatch({m2<-metabin(ai,n1i,ci,n2i,data=fractional,sm='OR',method='GLMM');list(accepted=TRUE,loo=as.numeric(metainf(m2,pooled='random')$TE),cum=as.numeric(metacum(m2,pooled='random')$TE))},error=function(e)list(accepted=FALSE,message=conditionMessage(e)))
bad<-d;bad$ai[2]<- -1
advantage<-list(metafor=tryCatch({e<-escalc(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=bad);ranktest(e$yi,vi=e$vi);'accepted'},error=function(e)conditionMessage(e)),meta=tryCatch({metabin(ai,n1i,ci,n2i,data=bad,method='GLMM');'accepted'},error=function(e)conditionMessage(e)))
jsonlite::write_json(list(versions=list(metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta'))),rankcases=rankcases,diagnostic=list(rows=rows(d),theta=as.numeric(coef(f)),se=as.numeric(f$se),tau2=f$tau2,k=f$k),sensitivity=list(loo=as.numeric(loo$TE),cum=as.numeric(cum$TE),fractional=fractionalResult),advantage=advantage),args[1],digits=16,auto_unbox=TRUE,pretty=TRUE,na='null')
