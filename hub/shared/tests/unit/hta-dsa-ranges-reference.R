# demo model of HTA/index.html as an independent cohort model
run<-function(p){ f<-function(pp,cs){P<-rbind(c(1-pp-p$ds,pp,p$ds),c(0,1-p$dp,p$dp),c(0,0,1)); s<-c(1,0,0);C<-Q<-0
 for(t in 0:40){w<-if(t%in%c(0,40)).5 else 1; d<-w*1.035^-t; C<-C+d*sum(s*c(cs,p$cp,0));Q<-Q+d*sum(s*c(p$us,p$up,0)); s<-as.vector(s%*%P)};c(C,Q)}
 a<-f(p$pa,p$ca);b<-f(p$ps,p$cs);d<-a-b; c(cost=d[1],qaly=d[2],icer=if(d[1]>0&&d[2]>0)d[1]/d[2] else NA)}
b<-list(pa=.15,ps=.25,ds=.02,dp=.15,ca=5000,cs=1000,cp=8000,us=.85,up=.6)
q<-list(pa=qbeta(c(.025,.975),15,85),ps=qbeta(c(.025,.975),25,75),ds=qbeta(c(.025,.975),2,98),dp=qbeta(c(.025,.975),15,85),ca=qgamma(c(.025,.975),100,scale=50),cs=qgamma(c(.025,.975),100,scale=10),cp=qgamma(c(.025,.975),100,scale=80),us=qbeta(c(.025,.975),85,15),up=qbeta(c(.025,.975),60,40))
options(digits=12); print(run(b)); for(n in names(q)){cat(n,format(q[[n]],digits=12),format(sapply(q[[n]],function(v){x<-b;x[[n]]<-v;run(x)["icer"]}),digits=12),"\n")}
b$ca<-1500; print(run(b)); x<-b;x$pa<-qbeta(.975,15,85);print(run(x));x$pa<-qbeta(.025,15,85);print(run(x))
m<-.15;se<-.035;k<-m*(1-m)/se^2-1;cat(qbeta(c(.025,.975),m*k,(1-m)*k),"\n"); cat(qgamma(c(.025,.975),100,scale=15),"\n");cat(qlnorm(c(.025,.975),1.2,.3),"\n")
