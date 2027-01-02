# Conditional power of a meta-analysis: closed form (known tau2) vs Monte Carlo that re-fits metafor::rma after the new trials arrive.
# usage: Rscript r-reference.R [nsim=3000] [out=r-reference.json]
suppressMessages({library(metafor);library(metadat);library(jsonlite)})
args <- commandArgs(TRUE); nsim <- if(length(args)>=1) as.integer(args[1]) else 3000L
out <- if(length(args)>=2) args[2] else "r-reference.json"
set.seed(20261223)
dsets <- list(
  bcg   = function(){d<-escalc("RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg);list(yi=d$yi,vi=d$vi)},
  hackshaw=function(){d<-dat.hackshaw1998;list(yi=d$yi,vi=d$vi)},
  raudenbush=function(){d<-dat.raudenbush1985;list(yi=d$yi,vi=d$vi)},
  bangertdrowns=function(){d<-dat.bangertdrowns2004[!is.na(dat.bangertdrowns2004$yi),];list(yi=d$yi[1:12],vi=d$vi[1:12])},
  molloy=function(){d<-dat.molloy2014;d<-escalc("ZCOR",ri=ri,ni=ni,data=d);list(yi=d$yi,vi=d$vi)}
)
cpa <- function(yi,vi,tau2,theta,newVi,alpha=.05){
  w<-1/(vi+tau2);So<-sum(w*yi);Wo<-sum(w);Wn<-sum(1/(newVi+tau2));W<-Wo+Wn;zc<-qnorm(1-alpha/2)
  m<-(So+theta*Wn)/sqrt(W);s<-sqrt(Wn/W); pnorm((zc-m)/s,lower.tail=FALSE)+pnorm((-zc-m)/s)}
rows <- list()
for(nm in names(dsets)){
  d <- tryCatch(dsets[[nm]](),error=function(e)NULL); if(is.null(d)) next
  ok <- is.finite(d$yi)&is.finite(d$vi)&d$vi>0; yi<-d$yi[ok]; vi<-d$vi[ok]
  f <- rma(yi,vi,method="REML"); tau2<-f$tau2; theta<-0.5*as.numeric(f$beta); nv<-median(vi)  # plan for HALF the observed pooled effect (winner's-curse-conservative)
  for(m in c(1,3)){
    newVi<-rep(nv,m)
    mc <- replicate(nsim,{ yn<-rnorm(m,theta,sqrt(newVi+tau2)); g<-tryCatch(rma(c(yi,yn),c(vi,newVi),method="REML"),error=function(e)NULL)
      gk<-tryCatch(rma(c(yi,yn),c(vi,newVi),method="REML",test="knha"),error=function(e)NULL)
      c(if(is.null(g)) NA else g$pval<.05, if(is.null(gk)) NA else gk$pval<.05)})
    rows[[length(rows)+1]] <- list(data=nm,k=length(yi),I2=f$I2,tau2=tau2,theta=theta,nv=nv,m=m,
      yi=yi,vi=vi,
      cp_RE_closed=cpa(yi,vi,tau2,theta,newVi), cp_FE_closed=cpa(yi,vi,0,theta,newVi),
      mc_refit_wald=mean(mc[1,],na.rm=TRUE), mc_refit_hksj=mean(mc[2,],na.rm=TRUE),
      mc_se=sqrt(.25/nsim), nsim=nsim, mc_failed=sum(is.na(mc[1,])))
  }
}
write(toJSON(list(nsim=nsim,rows=rows,metafor=as.character(packageVersion("metafor"))),auto_unbox=TRUE,digits=NA),out)
for(r in rows) cat(sprintf("%-14s k=%2d I2=%5.1f m=%d  FE %.3f  RE-closed %.3f  MC refit Wald %.3f  MC refit HKSJ %.3f\n",r$data,r$k,r$I2,r$m,r$cp_FE_closed,r$cp_RE_closed,r$mc_refit_wald,r$mc_refit_hksj))
