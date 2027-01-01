# Native R oracle; independent binomial FE deviance and lme4 AGQ deviance.
library(metafor); library(lme4); library(jsonlite)
a<-c(2000,4,8); n1<-c(20000,30,40); c0<-c(5000,3,6); n0<-n1
xi<-c(rbind(a,c0)); ni<-c(rbind(n1,n0)); y<-cbind(xi,ni-xi)
group1<-rep(c(1,0),3); group<-group1-.5; study<-factor(rep(1:3,each=2))
fe<-glm(y~0+group1+study,family=binomial)
pars<-c(0,coef(fe)); p<-fitted(fe)
independent<-2*sum(ifelse(xi==0,0,xi*log(xi/(ni*p)))+ifelse(ni==xi,0,(ni-xi)*log((ni-xi)/(ni*(1-p)))))
dev<-glmer(y~0+group1+study+(0+group|study),family=binomial,nAGQ=7,devFunOnly=TRUE)
local<-nlminb(c(.6,-.4,rep(-1.4,3)),dev,lower=c(0,rep(-Inf,4)),control=list(rel.tol=1e-13,iter.max=2000,eval.max=5000))
refs<-lapply(c('UM.FS','UM.RS'),function(model){f<-rma.glmm(measure='OR',ai=a,n1i=n1,ci=c0,n2i=n0,model=model); list(beta=as.numeric(f$beta),se=f$se,tau2=f$tau2)})
names(refs)<-c('UM.FS','UM.RS')
rsfe<-glm(y~group1,family=binomial)
out<-list(R=R.version.string,metafor=as.character(packageVersion('metafor')),rows=Map(function(a,b,c,d)list(events_T=a,n_T=b,events_C=c,n_C=d),a,n1,c0,n0),
 rma=refs,fs=list(params=unname(pars),theta=unname(coef(fe)[1]),se=sqrt(vcov(fe)[1,1]),deviance=independent,lme4_deviance=dev(pars),local_params=local$par,local_deviance=dev(local$par)),
 rs=list(theta=unname(coef(rsfe)[2]),se=sqrt(vcov(rsfe)[2,2]),params=c(0,0,unname(coef(rsfe)[2]),unname(coef(rsfe)[1])),deviance=deviance(rsfe)))
write_json(out,'hub/shared/tests/unit/rare-events-multiple-maxima.json',digits=16,pretty=TRUE,auto_unbox=TRUE)
