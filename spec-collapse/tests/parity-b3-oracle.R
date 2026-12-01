args <- commandArgs(TRUE)
stopifnot(length(args)==1)
suppressPackageStartupMessages(library(metafor))
versions <- c(metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta')))
print(versions)
stopifnot(versions[['metafor']]=='5.2.1')
dir.create(args[1],recursive=TRUE,showWarnings=FALSE)
cases <- list()
for (name in c('skew','skew-mirror','asymmetric','mirror','ties','pair','single','zero-se','negative-se','missing')) {
 y <- c(.1,.3,.5,.2,.9,.4,1.1,.05); se <- c(.2,.25,.18,.3,.22,.28,.35,.15)
 if(name %in% c('skew','skew-mirror')) { y <- c(.1,.11,.12,.15,.2,.4,.8,1.3); se <- rep(.2,8); if(name=='skew-mirror') y <- -y }
 if(name=='mirror') y <- -y
 if(name=='ties') { y <- rep(.1,4); se <- rep(.2,4) }
 if(name=='pair') {y <- y[1:2]; se <- se[1:2]}
 if(name=='single') {y <- y[1]; se <- se[1]}
 if(name=='zero-se') se[2] <- 0
 if(name=='negative-se') se[2] <- -se[2]
 if(name=='missing') y[2] <- NA_real_
 for(side in c('left','right','invalid')) {
  result <- tryCatch({
   f <- trimfill(rma.uni(yi=y,sei=se,method='DL'),side=side)
   list(k0=f$k0,mu=as.numeric(f$b),se=f$se,ciLo=f$ci.lb,ciHi=f$ci.ub,tau2=f$tau2)
  },error=function(e) list(error=conditionMessage(e)))
  cases[[paste(name,side,sep='-')]] <- list(y=y,se=se,side=side,expected=result)
 }
}
side <- 'left'
mf <- trimfill(rma.uni(c(.1,.3,.5,.2,.9,.4,1.1,.05),sei=c(.2,.25,.18,.3,.22,.28,.35,.15),method='DL'),side=side)
mt <- meta::trimfill(meta::metagen(c(.1,.3,.5,.2,.9,.4,1.1,.05),c(.2,.25,.18,.3,.22,.28,.35,.15),method.tau='DL'),left=TRUE)
old <- c(as.numeric(mf$b),mt$TE.random)
side <- 'right'
stopifnot(identical(old,c(as.numeric(mf$b),mt$TE.random)))
writeLines('Default metafor/meta fitted objects retain old results after source side changes; explicit refitting is required.',file.path(args[1],'advantage.txt'))
jsonlite::write_json(list(versions=versions,cases=cases),file.path(args[1],'oracle.json'),auto_unbox=TRUE,digits=16,pretty=TRUE,na='null')
