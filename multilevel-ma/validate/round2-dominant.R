# Offline synthetic two-study references. With singleton clusters only the sum
# of variance components is identifiable; with one cluster between is fixed at 0.
library(jsonlite)
suppressPackageStartupMessages(library(metafor))
cases <- lapply(c('dominant','reversed','offset','one_cluster'),function(id) {
 y<-c(0,10); v<-c(1e-20,1); cluster<-c('a','b')
 if(id=='reversed'){y<-rev(y);v<-rev(v)}
 if(id=='offset') y<-y+100
 if(id=='one_cluster') cluster<-c('a','a')
 t<-max(0,((y[1]-y[2])^2-sum(v))/2); w<-1/(v+t); mu<-sum(w*y)/sum(w)
 ll <- -.5*(log(2*pi)+sum(log(v+t))+log(sum(w))+sum(w*(y-mu)^2)-log(2))
 r<-rma.uni(yi=y,vi=v,method='REML')
 list(id=id,y=y,v=v,cluster=cluster,expected=list(mu=mu,se=sqrt(1/sum(w)),tau2=t,logLik=ll),
      metafor=list(mu=as.numeric(r$b),se=r$se,tau2=r$tau2))
})
# Three singleton clusters exercise the actual page's minimum row count.
# Independently profile the scalar REML likelihood and refine its score root.
y<-c(0,10,-3);v<-c(1e-20,1,2)
objective<-function(t){w<-1/(v+t);m<-sum(w*y)/sum(w);sum(log(v+t))+log(sum(w))+sum(w*(y-m)^2)}
score<-function(t){w<-1/(v+t);m<-sum(w*y)/sum(w);sum((w*(y-m))^2)-sum(w)+sum(w^2)/sum(w)}
initial<-optimize(objective,c(0,200),tol=1e-12)$minimum
t<-uniroot(score,c(initial*.9,initial*1.1),tol=1e-12)$root
w<-1/(v+t);mu<-sum(w*y)/sum(w)
r<-suppressWarnings(rma.uni(yi=y,vi=v,method='REML'))
cases[[length(cases)+1]]<-list(id='dominant_three',y=y,v=v,cluster=c('a','b','c'),
 expected=list(mu=mu,se=sqrt(1/sum(w)),tau2=t,logLik=-.5*(2*log(2*pi)+objective(t)-log(3))),
 metafor=list(mu=as.numeric(r$b),se=r$se,tau2=r$tau2))
write_json(list(R=R.version.string,metafor=as.character(packageVersion('metafor')),cases=cases),
 'multilevel-ma/validate/round2-dominant.json',auto_unbox=TRUE,pretty=TRUE,digits=NA)
