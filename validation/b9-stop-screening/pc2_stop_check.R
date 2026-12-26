# pc2 cross-check: independent R reimplementation of the page rule (base R phyper). Run: Rscript pc2_stop_check.R
suppressMessages(library(jsonlite)); set.seed(20261223)
stop_at <- function(lab,N,target=.95,conf=.95,w=50,step=10,start=100){
  alpha<-1-conf
  for(n in seq(start,length(lab),by=step)){
    l<-lab[1:n]; r<-sum(l); if(r<1) next
    ww<-max(1,min(n,w)); rW<-sum(l[(n-ww+1):n]); kMin<-floor(r/target)+1; kUrn<-kMin-(r-rW); M<-N-(n-ww)
    if(kUrn<=rW || kUrn>M) next
    p<-phyper(rW,kUrn,M-kUrn,ww); if(p<alpha) return(c(n=n,p=p,r=r,rW=rW,kUrn=kUrn,M=M))
  }
  c(n=NA,p=NA,r=NA,rW=NA,kUrn=NA,M=NA)
}
cases<-list()
for(i in 1:20){
  N<-sample(c(500,1000,2000,3000),1); prev<-sample(c(.02,.05,.1,.2,.3),1); K<-max(5,round(N*prev))
  # ranker: relevant records get higher scores; strength varies
  sh<-runif(1,0.5,3); sc<-c(rnorm(K,sh),rnorm(N-K)); lab<-c(rep(1,K),rep(0,N-K))[order(-sc)]
  tg<-sample(c(.9,.95,.95,.99),1); cf<-sample(c(.9,.95,.95),1); w<-sample(c(25,50,50,100),1)
  s<-stop_at(lab,N,tg,cf,w)
  cases[[i]]<-list(id=i,N=N,K=K,target=tg,conf=cf,w=w,labels=I(lab),R=as.list(s))
}
cat(toJSON(cases,auto_unbox=TRUE,digits=NA,na="null"),file=file.path(Sys.getenv("OUT_DIR","."),"r_stop.json"))
cat("R stops:", paste(sapply(cases,function(c) c$R$n),collapse=" "),"\n")
