# pc2 cross-check (R side, 20 synthetic overlapping designs): Rscript pc2_syn_r.R -> r_syn.json, then node pc2_compare.cjs r_syn.json
suppressMessages({library(metafor);library(jsonlite)})
set.seed(20261223); res<-list()
for (t in 1:20) {
  c_<-sample(2:8,1); P<-sample(6:40,1); sz<-pmin(P,sample(3:max(4,P),c_,replace=TRUE))
  sets<-lapply(sz,function(s) sort(sample(P,s))); used<-sort(unique(unlist(sets))); ids<-paste0("S",used)
  m<-sapply(sets,function(s) as.integer(used %in% s)); N<-sum(m); r<-length(used)
  cca<-(N-r)/(r*c_-r)
  se<-runif(r,.1,.5); y<-rnorm(r,.3,.2); names(se)<-names(y)<-ids
  est<-se2<-numeric(c_); W<-numeric(c_)
  for(j in 1:c_){k<-ids[m[,j]==1];f<-rma(y[k],sei=se[k],method="FE");est[j]<-f$beta;se2[j]<-f$se;W[j]<-sum(1/se[k]^2)}
  S<-matrix(0,c_,c_);for(i in 1:c_)for(j in 1:c_) S[i,j]<-if(i==j) se2[i]^2 else sum(1/se[ids[m[,i]==1&m[,j]==1]]^2)/(W[i]*W[j])
  Si<-solve(S+diag(1e-9*sum(diag(S))/c_,c_)); v<-1/sum(Si); gl<-c(sum(Si%*%est)*v,sqrt(v))
  uq<-rma(y,sei=se,method="FE"); nv<-rma(est,sei=se2,method="FE")
  res[[t]]<-list(name=paste0("syn",t),c=c_,r=r,N=N,cca=cca,reviews=lapply(1:c_,function(j) list(label=paste0("R",j),study_ids=I(ids[m[,j]==1]))),
    effects=setNames(lapply(1:r,function(i) list(y=y[i],se=se[i])),ids),naive=c(nv$beta,nv$se),unique=c(uq$beta,uq$se),gls=gl,revEst=list(est=est,se=se2))
}
cat(toJSON(res,auto_unbox=TRUE,digits=NA),file="r_syn.json")
