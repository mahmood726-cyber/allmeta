suppressMessages({library(metafor);library(metadat)}); options(digits=10)
dd<-escalc(measure="RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg)
f<-function(t){w<-1/(dd$vi+t);mu<-sum(w*dd$yi)/sum(w);sum(w*(dd$yi-mu)^2)-12}
t0<-uniroot(f,c(0,5),tol=1e-15)$root; w<-1/(dd$vi+t0); mu<-sum(w*dd$yi)/sum(w)
cat(sprintf("exact PM root tau2 %.8f mu %.8f se %.8f ci %.7f %.7f\n",t0,mu,sqrt(1/sum(w)),mu-1.959964*sqrt(1/sum(w)),mu+1.959964*sqrt(1/sum(w))))
for(tl in c(1e-4,1e-6,1e-8,1e-12)){m<-rma(yi,vi,data=dd,method="PM",control=list(tol=tl));cat("tol",tl,"tau2",m$tau2,"\n")}
m<-rma(yi,vi,data=dd,method="PM",control=list(tol=1e-12)); cat(sprintf("PM tight: mu %.7f ci %.7f %.7f tau2 %.7f\n",m$b,m$ci.lb,m$ci.ub,m$tau2))
