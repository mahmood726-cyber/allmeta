suppressPackageStartupMessages(library(metafor));library(jsonlite)
args<-commandArgs(trailingOnly=TRUE);dir<-if(length(args))args[1]else 'validation/r-coverage/runs'
vec<-function(x)vapply(x,function(z)if(is.null(z))NA_real_ else as.numeric(z),numeric(1))
only<-if(length(args)>1)args[2]else NULL
if(is.null(only)||identical(only,'regression')){
cs<-fromJSON(file.path(dir,'inputs.json'),simplifyVector=FALSE)$cases
out<-list()
for(c in cs){
 if(is.null(c$y))next
 y<-vec(c$y);v<-vec(c$v);xx<-(seq_along(y)-1)%%2;keep<-is.finite(y)&is.finite(v)&v>0;y<-y[keep];v<-v[keep];xx<-xx[keep];xx<-xx-mean(xx)
 for(method in c('FE','REML')){
  scale<-max(abs(y),sqrt(v));warn<-character()
  result<-tryCatch(withCallingHandlers({f<-rma(y/scale,v/scale^2,mods=~xx,method=method,control=list(threshold=1e-12,maxiter=2000));list(mu=as.numeric(f$b[1])*scale,se=f$se[1]*scale,lo=f$ci.lb[1]*scale,hi=f$ci.ub[1]*scale,p=f$pval[1],slope=as.numeric(f$b[2])*scale,slope_se=f$se[2]*scale,tau2=f$tau2*scale^2,Q=f$QE,k=f$k)},warning=function(w){warn<<-c(warn,conditionMessage(w));invokeRestart('muffleWarning')}),error=function(e)list(error=conditionMessage(e)))
  out[[length(out)+1]]<-list(case=c$id,method=method,scale=scale,result=result,warnings=warn)
 }
}
write_json(out,file.path(dir,'nma-meta-reg-r.json'),pretty=TRUE,auto_unbox=TRUE,digits=17,na='string')
}
if(identical(only,'regression'))quit(status=0)
cs<-fromJSON(file.path(dir,'rare-events-glmm-inputs.json'),simplifyVector=FALSE);out<-list()
if(!is.null(only))cs<-Filter(function(c)c$id==only,cs)
for(c in cs){
 m<-do.call(rbind,lapply(c$rows,vec));model<-if(c$id%in%c('dominant_binary','tiny_binary'))'UM.FS'else 'CM.EL';warn<-character()
 result<-tryCatch(withCallingHandlers({
  f<-rma.glmm(measure='OR',ai=m[,1],n1i=m[,2],ci=m[,3],n2i=m[,4],model=model,method='ML',control=list(maxiter=2000))
  list(mu=as.numeric(f$b),se=f$se,lo=f$ci.lb,hi=f$ci.ub,p=f$pval,tau2=f$tau2,I2=f$I2,k=f$k)
 },warning=function(w){warn<<-c(warn,conditionMessage(w));invokeRestart('muffleWarning')}),error=function(e)list(error=conditionMessage(e)))
 # Record independently estimated sampling variances solely to identify weight imbalance.
 es<-tryCatch(suppressWarnings(escalc(measure='OR',ai=m[,1],n1i=m[,2],ci=m[,3],n2i=m[,4],add=.5,to='only0',drop00=FALSE)),error=function(e)NULL)
 out[[length(out)+1]]<-list(case=c$id,method=model,result=result,warnings=warn,implied_vi=if(is.null(es))NULL else es$vi)
 write_json(out,file.path(dir,if(is.null(only))'rare-events-glmm-r.json'else paste0('rare-',only,'-r.json')),pretty=TRUE,auto_unbox=TRUE,digits=17,na='string');cat(c$id,'completed\n')
}