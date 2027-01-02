suppressMessages({library(metafor);library(metadat)}); options(digits=10)
dd<-escalc(measure="RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg)
for(me in c("REML","ML")){ m<-rma(yi,vi,data=dd,method=me); ll<-function(t) as.numeric(logLik(rma(yi,vi,data=dd,method=me,tau2=t)))
 cut<-as.numeric(logLik(m))-qchisq(.95,1)/2; f<-function(t) ll(t)-cut
 lo<-if(f(0)<0) uniroot(f,c(0,m$tau2),tol=1e-12)$root else 0; hi<-uniroot(f,c(m$tau2,20),tol=1e-12)$root
 cat(sprintf("PL-%s tau2 %.7f CI %.7f %.7f\n",me,m$tau2,lo,hi)) }
