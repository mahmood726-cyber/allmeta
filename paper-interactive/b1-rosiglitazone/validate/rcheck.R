suppressMessages({library(metafor);library(numDeriv)})
source("./bbref.R"); source("./scenario-data.R")
for(nm in names(sc)){ s<-sc[[nm]]
 dat<-data.frame(ai=s$ai,n1i=s$n1i,ci=s$ci,n2i=s$n2i)
 p<-rma.peto(ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=dat,to="none",add=0,drop00=TRUE)
 d<-escalc(measure="OR",ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=dat,add=s$add,to="only0")
 v<-rma(yi,vi,data=d,method="EE")
 rows<-lapply(seq_along(s$ai),function(i)c(s$ai[i],s$n1i[i],s$ci[i],s$n2i[i]))
 D<-long(rows); st<-c(qlogis((sum(D$y[D$trt==0])+0.5)/(sum(D$n[D$trt==0])+1)),0)
 m<-ind_max(D,st)
 if(m$rho>0){H<-numDeriv::hessian(function(q)-ll_ind(D,q[1],q[2],exp(q[3])),c(m$b0,m$b1,log(m$rho)),method.args=list(eps=0.01,d=0.01,r=6))}else{mu<-plogis(m$b0+m$b1*D$trt);w<-D$n*mu*(1-mu);H<-matrix(c(sum(w),sum(w*D$trt),sum(w*D$trt),sum(w*D$trt)),2)}
 se<-sqrt(solve(H)[2,2])
 cat(sprintf("%s|%.10g %.10g %.10g|%.10g %.10g %.10g|%.8g %.8g %.8g|rho=%.5g\n",nm,exp(p$beta),exp(p$ci.lb),exp(p$ci.ub),exp(v$beta),exp(v$ci.lb),exp(v$ci.ub),exp(m$b1),exp(m$b1-qnorm(.975)*se),exp(m$b1+qnorm(.975)*se),m$rho))
}
