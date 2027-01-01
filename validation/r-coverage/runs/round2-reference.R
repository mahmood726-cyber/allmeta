# No installation, downloads, trial data, or random draws. References consume
# exactly the fixture passed to Node, never a page-computed effect/variance.
set.seed(20261229)
suppressPackageStartupMessages(library(jsonlite))
suppressPackageStartupMessages(library(metafor))
args <- commandArgs(TRUE); infile <- args[1]; outfile <- args[2]
records <- fromJSON(infile, simplifyVector=FALSE)$results
if(length(args)>2) records <- Filter(function(r)r$case==args[3],records)
here <- dirname(normalizePath(sub('^--file=','',grep('^--file=',commandArgs(),value=TRUE)[1]),winslash='/'))
# Reuse first-round reference functions without executing its CLI/data loop.
for(e in parse(file.path(here,'reference.R')))
 if(is.call(e)&&identical(e[[1]],as.name('<-'))&&as.character(e[[2]])%in%c('vec','formula','fit'))eval(e)
capture <- function(f) {
 warnings <- character()
 result <- tryCatch(withCallingHandlers(f(),warning=function(w){warnings<<-c(warnings,conditionMessage(w));invokeRestart('muffleWarning')},message=function(m){invokeRestart('muffleMessage')}),error=function(e)list(error=conditionMessage(e)))
 list(result=result,warnings=unique(warnings))
}
need <- function(p)if(!requireNamespace(p,quietly=TRUE))stop(paste('oracle unavailable: package',p,'not installed'))
definitions <- function(file,names) {
 env<-new.env(parent=globalenv())
 for(e in parse(file))if(is.call(e)&&identical(e[[1]],as.name('<-'))&&as.character(e[[2]])%in%names)eval(e,env)
 env
}
normal <- function(f)list(mu=as.numeric(f$b[1]),se=as.numeric(f$se[1]),tau2=f$tau2,lo=f$ci.lb[1],hi=f$ci.ub[1])
stable <- function(y,v,method) {
 keep <- is.finite(y)&is.finite(v)&v>0;y<-y[keep];v<-v[keep];k<-length(y)
 if(!k)stop('No complete observations')
 if(method%in%c('DL','FE','HTS','UWLS')){
  a<-formula(y,v,if(method=='UWLS')'FE' else if(method=='HTS')'DL' else method)
  if(method=='UWLS'){a$se<-a$se*sqrt(a$Q/(k-1));a$tau2<-NULL}
  return(a)
 }
 scale<-max(abs(y),sqrt(v));ys<-y/scale;vs<-v/scale^2
 at<-function(t){w<-1/(vs+t);w<-w/max(w);mu<-sum(w*ys)/sum(w);list(mu=mu,Q=sum((ys-mu)^2/(vs+t)),se=sqrt(1/sum(1/(vs+t))))}
 if(k==1)t<-0 else if(method=='PM'){
  if(at(0)$Q<=k-1)t<-0 else {hi<-1;while(at(hi)$Q>k-1)hi<-hi*2;t<-uniroot(function(t)at(t)$Q-k+1,c(0,hi),tol=1e-14)$root}
 }else if(k==2&&method=='REML')t<-max(0,((ys[1]-ys[2])^2-sum(vs))/2) else {
  objective<-function(t)sum(log(vs+t))+at(t)$Q+if(method=='REML')log(sum(1/(vs+t)))else 0
  grid<-sort(unique(c(0,10^seq(-24,2,length.out=200),vs)))
  vals<-vapply(grid,objective,numeric(1));ii<-which.min(vals)
  bounds<-grid[c(max(1,ii-1),min(length(grid),ii+1))]
  opt<-optimize(objective,bounds,tol=1e-14);t<-if(objective(0)<=opt$objective)0 else opt$minimum
 }
 a<-at(t);list(mu=a$mu*scale,se=a$se*scale,tau2=t*scale^2,lo=(a$mu-qnorm(.975)*a$se)*scale,hi=(a$mu+qnorm(.975)*a$se)*scale)
}
reference <- function(r) {
 c<-r$input;p<-r$page;method<-r$method
 y<-vec(c$y);v<-vec(c$v);k<-length(y)
 b<-if(!is.null(c$rows))do.call(rbind,lapply(c$rows,vec))else NULL
 oracle<-'metafor::rma.uni';form<-NULL
 if(!is.null(b)&&!(p%in%c('dta-sroc','hsroc','dta-glmm','rate-glmm','beta-binomial-ma','exact-rare-events'))){
  if(p=='proportion-ma'){
   es<-escalc(measure='PLO',xi=b[,1],ni=b[,2],add=.5,to='only0');y<-es$yi;v<-es$vi
  }else{es<-escalc(measure='OR',ai=b[,1],n1i=b[,2],ci=b[,3],n2i=b[,4],add=.5,to='only0',drop00=p%in%c('fragility','missing-outcome-ma'));y<-es$yi;v<-es$vi}
 }
 k<-length(y);raw<-capture(function(){
  if(p=='beta-binomial-ma'){
   # Independent base-R beta-binomial likelihood, including rho=0 candidate.
   if(anyNA(b))stop('Counts missing')
   x<-c(b[,1],b[,3]);n<-c(b[,2],b[,4]);tr<-c(rep(1,nrow(b)),rep(0,nrow(b)))
   fn<-function(par){prob<-plogis(par[1]+par[2]*tr);rho<-plogis(par[3]);a<-prob*(1-rho)/rho;bb<-(1-prob)*(1-rho)/rho;-sum(lchoose(n,x)+lbeta(x+a,n-x+bb)-lbeta(a,bb))}
   starts<-lapply(c(-8,-3,-1,1),function(g)c(qlogis((sum(b[,3])+.5)/(sum(b[,4])+1)),0,g))
   fits<-lapply(starts,function(s)optim(s,fn,method='BFGS',control=list(maxit=2000,reltol=1e-12),hessian=TRUE));f<-fits[[which.min(vapply(fits,function(f)f$value,numeric(1)))]]
   bin<-glm(cbind(x,n-x)~tr,family=binomial())
   if(-as.numeric(logLik(bin))<=f$value+1e-8)return(list(mu=coef(bin)[2],se=sqrt(vcov(bin)[2,2]),rho=0))
   list(mu=f$par[2],se=sqrt(solve(f$hessian)[2,2]),rho=plogis(f$par[3]))
  }else if(p=='rate-glmm'){
   need('lme4');d<-data.frame(x=b[,1],time=b[,2],study=factor(seq_len(nrow(b))))
   if(nrow(b)==1){f<-glm(x~1+offset(log(time)),data=d,family=poisson());return(list(mu=coef(f)[1],se=sqrt(vcov(f)[1,1]),tau2=0))}
   f<-lme4::glmer(x~1+offset(log(time))+(1|study),data=d,family=poisson(),nAGQ=7)
   list(mu=lme4::fixef(f)[1],se=sqrt(vcov(f)[1,1]),tau2=as.numeric(lme4::VarCorr(f)$study))
  }else if(p%in%c('dta-sroc','hsroc')){
   need('mada');d<-data.frame(TP=b[,1],FN=b[,2],FP=b[,3],TN=b[,4]);f<-mada::reitsma(d,method='reml',correction.control='all');list(mu=as.numeric(coef(f))[1],mu2=as.numeric(coef(f))[2])
  }else if(p=='dta-glmm'){
   need('lme4');k<-nrow(b);d<-data.frame(study=factor(rep(seq_len(k),each=2)),sens=rep(c(1,0),k),spec=rep(c(0,1),k),yes=c(rbind(b[,1],b[,4])),n=c(rbind(b[,1]+b[,2],b[,3]+b[,4])))
   f<-lme4::glmer(cbind(yes,n-yes)~0+sens+spec+(0+sens+spec|study),data=d,family=binomial(),control=lme4::glmerControl(check.nobs.vs.nRE='ignore'))
   list(mu=lme4::fixef(f)[1],mu2=lme4::fixef(f)[2])
  }else if(p=='rve-meta'){
   need('robumeta');d<-data.frame(y=y,v=v,study=seq_along(y));f<-robumeta::robu(y~1,data=d,studynum=study,var.eff.size=v,modelweights='CORR',rho=.8,small=TRUE)
   list(mu=f$reg_table$b.r[1],se=f$reg_table$SE[1],tau2=as.numeric(f$mod_info$tau.sq))
  }else if(p=='multivariate-outcomes'){
   d<-data.frame(y=c(rbind(y,-y)),v=rep(v,each=2),outcome=factor(rep(c('a','b'),k)),study=rep(seq_len(k),each=2))
   f<-rma.mv(y,V=v,mods=~0+outcome,random=~outcome|study,struct='UN',data=d,method='REML');list(mu=as.numeric(f$b)[1],se=f$se[1])
  }else if(p=='mh-peto'){
   f<-rma.mh(ai=b[,1],bi=b[,2]-b[,1],ci=b[,3],di=b[,4]-b[,3],add=.5,to='only0',drop00=TRUE);list(mu=as.numeric(f$b),se=f$se)
  }else if(p=='exact-rare-events'){
   need('gmeta');dm<-cbind(b[,1],b[,3],b[,2],b[,4],b[,1]+b[,3]);colnames(dm)<-c('x','y','N','M','x+y')
   grid<-seq(-4,4,by=.05)
   indiv<-getFromNamespace('gmeta.exact.indiv','gmeta')(dm,grid,.95)
   f<-getFromNamespace('gmeta.exact.combine','gmeta')(indiv,NULL,grid,.95,100,FALSE)
   list(mu=f$combined.mean)
  }else if(grepl('regression',method)){
   x<-(seq_along(y)-1)%%2;f<-rma(y,v,mods=~x,method=sub('-regression','',method));list(mu=as.numeric(f$b)[1],slope=as.numeric(f$b)[2],seSlope=f$se[2],tau2=f$tau2)
  }else if(method=='UWLS'){
   f<-lm(y~1,weights=1/v);list(mu=coef(f)[1],se=summary(f)$coefficients[1,2])
  }else{
   met<-if(method=='HTS')'DL'else method
   normal(rma(y,v,method=met,control=list(maxiter=2000,threshold=1e-12)))
  }
 })
 generic<-!(p%in%c('beta-binomial-ma','rate-glmm','dta-sroc','hsroc','dta-glmm','rve-meta','multivariate-outcomes','mh-peto','exact-rare-events'))&&!grepl('regression',method)
 if(generic)form<-capture(function(){
  z<-stable(y,v,method)
  # Exact complementary event counts imply opposite logits with equal variances.
  # Resolve cancellation at the *mathematical* zero, not a rounded log/ratio.
  if(!is.null(b)&&all(is.finite(b))&&length(unique(b[,2]))==1&&
     all(sort(b[,1])==sort(b[,2]-b[,1]))&&
     (ncol(b)==2 || (all(b[,3]*2==b[,4])&&length(unique(b[,4]))==1))){
    z$mu<-0;z$lo<--qnorm(.975)*z$se;z$hi<-qnorm(.975)*z$se
    z$exact_symmetry<-'Complementary counts: opposite logits and equal paired variances imply exactly zero pooled effect.'
  }
  z
 })
 if(p=='beta-binomial-ma'&&is.null(r$error)&&nrow(b)<=20)form<-capture(function(){
  env<-definitions(file.path(here,'../../../hub/shared/tests/unit/beta-binomial-ma-r-validation.R'),c('long','st','ev','ll_lbeta','newton','START','gfit'))
  f<-env$gfit(env$long(b));par<-f$p;ii<-if(par[3]==0)1:2 else 1:3
  V<-solve(-f$e$H[ii,ii]);list(mu=par[2],se=sqrt(V[2,2]),rho=par[3]/(1+par[3]),score=max(abs(f$e$G[ii])),formula='Independent analytic beta-binomial score/Hessian and gamma=0 KKT boundary; nine starts.')
 })
 if(p%in%c('dta-sroc','hsroc')&&is.null(r$error)&&nrow(b)<=10)form<-capture(function(){
  env<-definitions(file.path(here,'../../../dta-sroc/validate/reitsma-exact.R'),c('sym','core','PsiL','fL','gL','newton','fitExact'))
  bb<-b;if(any(bb==0))bb<-bb+.5
  d<-list(y=cbind(log(bb[,1]/bb[,2]),log(bb[,3]/bb[,4])),v=cbind(1/bb[,1]+1/bb[,2],1/bb[,3]+1/bb[,4]))
  if(all(apply(d$y,2,function(x)max(x)-min(x))==0))return(list(mu=d$y[1,1],mu2=d$y[1,2],formula='Identical studies: Sigma=0 and common logit means.'))
  f<-env$fitExact(d,TRUE);list(mu=f$mu[1],mu2=f$mu[2],score=f$grad,formula='Independent Reitsma REML matrix likelihood and analytic score; multiple Cholesky starts and Newton refinement.')
 })
 if(grepl('regression',method))form<-capture(function(){
  group<-(seq_along(y)-1)%%2;keep<-is.finite(y)&is.finite(v)&v>0
  yy<-y[keep];vv<-v[keep];group<-group[keep]
  if(length(unique(group))<2)stop('Moderator design not identified')
  groups<-lapply(0:1,function(g)which(group==g))
  q<-0;denom<-0
  for(ii in groups){
    z<-formula(yy[ii],vv[ii],'FE');q<-q+z$Q
    w<-1/vv[ii];wn<-w/max(w)
    denom<-denom+max(w)*sum(vapply(seq_along(w),function(i)wn[i]*sum(wn[-i]),numeric(1)))/sum(wn)
  }
  t<-if(method=='FE-regression'||length(yy)<=2)0 else max(0,(q-length(yy)+2)/denom)
  pools<-lapply(groups,function(ii)formula(yy[ii],vv[ii]+t,'FE'))
  list(mu=pools[[1]]$mu,slope=pools[[2]]$mu-pools[[1]]$mu,seSlope=sqrt(pools[[1]]$se^2+pools[[2]]$se^2),tau2=t,
       formula='Alternating binary moderator: independent weighted group means; generalized DL trace is sum of positive within-group C terms.')
 })
 if(p=='rate-glmm'&&is.null(r$error)&&nrow(b)<=10&&max(b[,1],na.rm=TRUE)<1e5)form<-capture(function(){
  mu0<-log(sum(b[,1])/sum(b[,2]))
  if(nrow(b)==1||all(b[,1]/b[,2]==b[1,1]/b[1,2]))return(list(mu=mu0,se=1/sqrt(sum(b[,1])),tau2=0,formula='Identical Poisson rates: exact common-rate likelihood maximum at tau2=0.'))
  need('numDeriv')
  env<-definitions(file.path(here,'../../../rate-glmm/validate/rate-glmm-reference.R'),c('gauss_hermite','cluster_ll','newton_max','ll_single'))
  env$grad<-numDeriv::grad;env$hessian<-numDeriv::hessian
  fn<-env$ll_single(b[,1],b[,2],7)
  f<-env$newton_max(fn,c(sqrt(r$raw$tau2),r$raw$estimate))
  if(fn(c(0,mu0))>f$logLik+1e-8)return(list(mu=mu0,se=1/sqrt(sum(b[,1])),tau2=0,formula='Explicit zero-heterogeneity likelihood exceeds the interior solution.'))
  if(max(abs(f$gradient))>1e-5)stop('Independent Poisson-lognormal refinement did not reach a stationary point')
  list(mu=f$par[2],se=sqrt(f$cov[2,2]),tau2=f$par[1]^2,score=max(abs(f$gradient)),formula='Independent plain-R adaptive Gaussian likelihood, seven quadrature nodes; Newton refinement and observed information; zero boundary checked.')
 })
 # Additional installed meta cross-check on the same generic vectors.
 meta<-if(p=='prediction-model-ma'&&k<100&&requireNamespace('meta',quietly=TRUE))capture(function(){m<-meta::metagen(y,sqrt(v),method.tau=if(method%in%c('HTS','UWLS'))'DL'else method,method.random.ci='classic');list(mu=m$TE.random,se=m$seTE.random,tau2=m$tau2)})else NULL
 if(p=='beta-binomial-ma')oracle<-'base R beta-binomial likelihood (four starts plus binomial boundary)'
 if(p%in%c('dta-sroc','hsroc'))oracle<-'mada::reitsma'
 if(p%in%c('rate-glmm','dta-glmm'))oracle<-'lme4::glmer'
 if(p=='rve-meta')oracle<-'robumeta::robu'
 if(p=='multivariate-outcomes')oracle<-'metafor::rma.mv'
 if(p=='mh-peto')oracle<-'metafor::rma.mh'
 if(p=='exact-rare-events')oracle<-'gmeta::gmeta.exact.indiv / gmeta.exact.combine'
 list(page=p,case=r$case,oracle=oracle,raw=raw,formula=form,meta=meta)
}
out<-list()
for(r in records){
 ans<-tryCatch(reference(r),error=function(e)list(page=r$page,case=r$case,raw=list(result=list(error=conditionMessage(e)))))
 out[[length(out)+1]]<-ans
 write_json(out,outfile,auto_unbox=TRUE,pretty=TRUE,digits=17,na='string',null='null')
 cat(r$page,r$case,'R attempted\n')
}
