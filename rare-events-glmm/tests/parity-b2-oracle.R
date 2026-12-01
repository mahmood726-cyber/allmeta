args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==1)
library(metafor)
library(meta)
stopifnot(as.character(packageVersion('metafor'))=='5.2.1', as.character(packageVersion('meta'))=='8.5.0')
cat('metafor',as.character(packageVersion('metafor')),'meta',as.character(packageVersion('meta')),'\n')
# Synthetic software fixtures, not clinical study records.
d <- data.frame(ai=c(0,2,0,1,3,0,2,1),n1i=c(250,500,180,320,600,95,450,210),ci=c(1,5,3,4,7,2,6,3),n2i=c(248,510,182,325,605,98,445,215))
fit <- function(add,to,data=d) rma.glmm(measure='OR',ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=data,model='UM.FS',add=add,to=to)
cases <- list()
for (dataset in c('zeros','positive','doublezero','full')) {
  z <- d
  if(dataset=='positive') z$ai[z$ai==0] <- 1
  if(dataset=='doublezero') z$ci[1] <- 0
  if(dataset=='full') {z$ai[1] <- z$n1i[1];z$ci[1] <- z$n2i[1]}
  for (add in c(0,0.1,0.5,1,-0.1,-1,-1000)) for (to in c('only0','all','if0all','none')) {
    f <- tryCatch(fit(add,to,z),error=function(e)e)
    entry <- list(dataset=dataset,add=add,to=to,rows=lapply(seq_len(nrow(z)),function(i) list(label=paste0('Study ',i),events_T=z$ai[i],n_T=z$n1i[i],events_C=z$ci[i],n_C=z$n2i[i])))
    if(inherits(f,'error')) entry$error<-conditionMessage(f)
    else entry<-c(entry,list(yi=as.numeric(f$yi.f),vi=as.numeric(f$vi.f),theta=as.numeric(coef(f)),residuals=as.numeric(residuals(f,type='response'))))
    cases[[length(cases)+1]] <- entry
  }
}
invalid <- lapply(c('bogus',''),function(to) tryCatch({fit(.5,to);'accepted'},error=function(e)conditionMessage(e)))
out <- list(versions=list(metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta'))),cases=cases,invalidPolicies=invalid)
out$acceptance <- lapply(c(1.5,NA),function(value){
  z<-d;z$ai[2]<-value;f<-fit(.5,'only0',z)
  list(value=value,yi=as.numeric(f$yi.f),vi=as.numeric(f$vi.f))
})
bad<-d;bad$ai[2]<- -1
out$advantage <- list(
  metafor=tryCatch({fit(.5,'only0',bad);'accepted'},error=function(e)conditionMessage(e)),
  meta=tryCatch({metabin(ai,n1i,ci,n2i,data=bad,method='GLMM');'accepted'},error=function(e)conditionMessage(e)))
jsonlite::write_json(out,args[1],digits=16,auto_unbox=TRUE,pretty=TRUE,na='null')
