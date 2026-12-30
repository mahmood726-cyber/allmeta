# Reference for ppp.js: runs bayesmeta::pppvalue() itself (bayesmeta 3.5) on 8 configurations and prints
# the observed statistic, p-value and every replicate (statistic, tau, mu, y, tail) as REP|case|name|values lines.
# tests/fixtures/ppp-bayesmeta-reference.json was built from this output (n = 60, seed = 1, parallel = 1).
# Run: Rscript tests/ppp-bayesmeta-reference.R   (needs bayesmeta; in webR the harness replaced
# parallel::detectCores(), which is NA there, by 1L in a copy of bayesmeta.R and sourced that copy).
suppressWarnings({library(bayesmeta)})
y<-c(0.1,0.5,-0.2,0.3,0.8);s<-c(0.2,0.15,0.3,0.25,0.2)
f<-function(v) paste(sprintf("%.17g",v),collapse=",")
run<-function(id,par,alt,stat,val,mup,prior,N){
 mu.prior<-if(is.null(mup)) c(mean=NA,sd=NA) else mup
 b<-bayesmeta(y=y,sigma=s,mu.prior=mu.prior,tau.prior=function(t)dhalfnormal(t,scale=0.5))
 p<-pppvalue(b,parameter=par,value=val,alternative=alt,statistic=stat,n=N,prior=prior,quietly=TRUE,parallel=1,seed=1)
 cat("REP|",id,"|observed|",f(p$statistic),"\n",sep="")
 cat("REP|",id,"|p|",f(p$p.value),"\n",sep="")
 cat("REP|",id,"|statistic|",f(p$replicates$statistic[,1]),"\n",sep="")
 cat("REP|",id,"|tau|",f(p$replicates$tau),"\n",sep="")
 cat("REP|",id,"|mu|",f(p$replicates$mu),"\n",sep="")
 cat("REP|",id,"|y|",f(as.vector(t(as.matrix(p$replicates$y)))),"\n",sep="")
 cat("REP|",id,"|tails|",paste(as.character(p$replicates$statistic$tail),collapse=","),"\n",sep="")
}
N<-60
run("C1","mu","two.sided","median",0,NULL,FALSE,N)
run("C2","mu","greater","mean",0.2,NULL,FALSE,N)
run("C3","tau","greater","median",0.3,NULL,FALSE,N)
run("C4","mu","less","t",0.5,c(0,2),FALSE,N)
run("C5","mu","two.sided","q",0,NULL,FALSE,N)
run("C6","mu","greater","cdf",0.1,NULL,FALSE,N)
run("C7","mu","two.sided","median",0,c(0,1.5),TRUE,N)
run("C8","tau","less","cdf",0.4,c(0,1.5),TRUE,N)
