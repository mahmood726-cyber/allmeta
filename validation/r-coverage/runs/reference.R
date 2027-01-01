suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
args<-commandArgs(trailingOnly=TRUE); dir<-if(length(args))args[1] else 'validation/r-coverage/runs'
cs<-fromJSON(file.path(dir,'inputs.json'),simplifyVector=FALSE)$cases
only<-if(length(args)>1)args[2]else NULL
if(!is.null(only))cs<-Filter(function(c)c$id==only,cs)
vec<-function(x)vapply(x,function(z)if(is.null(z))NA_real_ else as.numeric(z),numeric(1))
# Stable analytic DL check: normalize weights before sums; C = sum of positive cross-products.
formula<-function(y,v,method='DL',hk=FALSE,floor=FALSE){
 keep<-is.finite(y)&is.finite(v)&v>0;y<-y[keep];v<-v[keep];k<-length(y)
 if(!k)return(list(error='No complete observations'))
 w<-1/v;wn<-w/max(w);sm<-sum(wn);mu0<-sum(wn*y)/sm;Q<-sum(wn*(y-mu0)^2)*max(w)
 cross<-sum(vapply(seq_along(w),function(i)wn[i]*sum(wn[-i]),numeric(1)))
 C<-max(w)*cross/sm;t2<-if(k<2||method=='FE')0 else max(0,(Q-k+1)/C)
 wr<-1/(v+t2);wrn<-wr/max(wr);mu<-sum(wrn*y)/sum(wrn);se<-sqrt(1/max(wr)/sum(wrn))
 I2<-if(k<2)0 else if(method=='FE')if(Q>0)max(0,100*(Q-k+1)/Q) else 0 else 100*t2/(t2+(k-1)/C)
 usehk<-hk&&method!='FE'&&k>1
 if(usehk){q<-sum(wrn*(y-mu)^2)*max(wr)/(k-1);if(floor)q<-max(1,q);se<-sqrt(q)*se}
 crit<-if(usehk)qt(.975,k-1)else qnorm(.975)
 p<-if(se==0)if(mu==0)NaN else 0 else if(usehk)2*pt(abs(mu/se),k-1,lower.tail=FALSE)else 2*pnorm(abs(mu/se),lower.tail=FALSE)
 list(k=k,mu=mu,se=se,tau2=t2,I2=I2,Q=Q,lo=mu-crit*se,hi=mu+crit*se,p=p,
      piLo=if(k>1&&method!='FE')mu-qt(.975,k-1)*sqrt(t2+se^2)else NA,
      piHi=if(k>1&&method!='FE')mu+qt(.975,k-1)*sqrt(t2+se^2)else NA)
}
fit<-function(y,v,method,hk,scale=1){
 warnings<-character();ans<-tryCatch(withCallingHandlers({
 f<-rma(yi=y/scale,vi=v/scale^2,method=method,test=if(hk)'knha' else 'z',control=list(threshold=1e-12,maxiter=2000,tol=1e-12))
 list(k=f$k,mu=as.numeric(f$b)*scale,se=as.numeric(f$se)*scale,tau2=f$tau2*scale^2,I2=f$I2,Q=f$QE,lo=f$ci.lb*scale,hi=f$ci.ub*scale,p=f$pval,
 piLo=if(f$k>1&&method!='FE')as.numeric(f$b)*scale-qt(.975,f$k-1)*sqrt(f$tau2+f$se^2)*scale else NA,
 piHi=if(f$k>1&&method!='FE')as.numeric(f$b)*scale+qt(.975,f$k-1)*sqrt(f$tau2+f$se^2)*scale else NA)
 },warning=function(w){warnings<<-c(warnings,conditionMessage(w));invokeRestart('muffleWarning')}),error=function(e)list(error=conditionMessage(e)))
 list(result=ans,warnings=warnings,scale=scale)
}
out<-if(!is.null(only)&&file.exists(file.path(dir,'r-output.json')))Filter(function(x)x$case!=only,fromJSON(file.path(dir,'r-output.json'),simplifyVector=FALSE))else list()
for(c in cs){
 if(identical(c$type,'binary')){m<-do.call(rbind,lapply(c$rows,unlist));es<-escalc(measure='OR',ai=m[,1],n1i=m[,2],ci=m[,3],n2i=m[,4],add=.5,to='only0',drop00=FALSE);y<-es$yi;v<-es$vi}else{y<-vec(c$y);v<-vec(c$v)}
 for(method in c('FE','DL','PM','REML'))for(hk in c(FALSE,TRUE)){
 if(method=='FE'&&hk)next
 id<-paste(c$id,method,hk,sep=':');raw<-fit(y,v,method,hk)
 scale<-max(c(abs(y),sqrt(v)),na.rm=TRUE);if(!is.finite(scale)||scale==0)scale<-1
 scaled<-fit(y,v,method,hk,scale)
 exact<-if(method%in%c('FE','DL'))formula(y,v,method,hk)else NULL
 out[[length(out)+1]]<-list(id=id,case=c$id,method=method,knha=hk,yi=y,vi=v,raw=raw,scaled=scaled,formula=exact,
 formula_floor=if(method=='DL'&&hk)formula(y,v,method,hk,TRUE)else NULL)
 }
 cat(c$id,'completed\n')
 write_json(out,file.path(dir,'r-output.json'),auto_unbox=TRUE,pretty=TRUE,digits=17,na='string',null='null')
}
writeLines(capture.output(sessionInfo()),file.path(dir,'R-session.txt'))