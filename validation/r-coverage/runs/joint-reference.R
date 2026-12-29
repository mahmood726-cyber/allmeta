suppressPackageStartupMessages(library(metafor));library(jsonlite)
args<-commandArgs(trailingOnly=TRUE);dir<-args[1];id<-args[2]
items<-fromJSON(file.path(dir,'multi-outcome-ma-page.json'),simplifyVector=FALSE);item<-Filter(function(x)x$case==id,items)[[1]]
inputs<-item$result$joint_input
out<-list(case=id,oracle='metafor::rma.mv REML UN, scaled units',result=list(error='Page did not produce a joint input'))
if(!is.null(inputs)){
 vec<-function(x)vapply(x,function(z)if(is.numeric(z))z else NA_real_,numeric(1))
 y<-unlist(lapply(inputs,function(s)vec(s$y)));vs<-unlist(lapply(inputs,function(s)c(vec(s$V[[1]])[1],vec(s$V[[2]])[2])))
 study<-factor(rep(seq_along(inputs),each=2));outcome<-factor(rep(1:2,length(inputs)));scale<-max(abs(y),sqrt(vs),na.rm=TRUE)
 warnings<-character()
 out$scale<-scale
 out$result<-tryCatch(withCallingHandlers({
  f<-rma.mv(y/scale,V=vs/scale^2,mods=~outcome-1,random=~outcome|study,struct='UN',method='REML',sparse=TRUE,control=list(optimizer='optim',optmethod='BFGS',maxiter=1000))
  list(mu=as.numeric(f$b)*scale,se=f$se*scale,lo=f$ci.lb*scale,hi=f$ci.ub*scale,tau2=f$tau2*scale^2,rho=f$rho,logLik=as.numeric(logLik(f)),covariance=unname(vcov(f))*scale^2,p=f$pval)
 },warning=function(w){warnings<<-c(warnings,conditionMessage(w));invokeRestart('muffleWarning')}),error=function(e)list(error=conditionMessage(e)))
 out$warnings<-warnings
}
write_json(out,file.path(dir,paste0('joint-',id,'-r.json')),auto_unbox=TRUE,pretty=TRUE,digits=17,na='string')
cat(id,'recorded\n')