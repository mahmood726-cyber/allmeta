# Independent residual-space DL oracle. Run from any working directory with R 4.6.0.
# All inputs are numerical regression fixtures, not clinical study records.
stopifnot(getRversion() == '4.6.0')
library(jsonlite)
arg <- grep('^--file=', commandArgs(), value=TRUE)
out <- sub('\\.R$', '.json', sub('^--file=', '', arg))
row <- function(study, t1, t2, est, se) list(study=study,t1=t1,t2=t2,est=est,se=se)
pair <- function(id, y, se) list(id=id,rows=lapply(seq_along(y),function(i) row(paste0('s',i-1),'A','B',y[i],se[i])),
  X=matrix(1,length(y),1),y=y,V=diag(se^2),R=diag(length(y)))
cases <- list(pair('dominant',c(0,10),c(1e-10,1)),
  pair('dominant-reversed',c(10,0),c(1,1e-10)),
  pair('ordinary',c(-2,3),c(.1,sqrt(2))),
  pair('three-studies',c(0,10,-2),c(1e-10,1,2)),
  pair('homogeneous',c(1,1),c(1e-10,1)))
for (s in c(1e-3,1e3)) cases[[length(cases)+1]] <- pair(paste0('scaled-',s),c(0,10)*s,c(1e-10,1)*s)
cases[[length(cases)+1]] <- list(id='three-treatment-dominant',
  rows=list(row('s0','A','B',0,1e-10),row('s1','A','B',10,1),row('s2','A','C',0,1e-10),row('s3','A','C',10,1)),
  X=matrix(c(1,1,0,0,0,0,1,1),4,2),y=c(0,10,0,10),V=diag(c(1e-20,1,1e-20,1)),R=diag(4))
for (precise in c(FALSE,TRUE)) {
  va <- if (precise) c(1,2,3)*1e-20 else c(.1,.2,.3)
  vb <- c(.4,.5,.6)
  block <- function(v) matrix(c(v[1]+v[2],v[1],v[1],v[1]+v[3]),2)
  V <- matrix(0,4,4); V[1:2,1:2] <- block(va); V[3:4,3:4] <- block(vb)
  R <- matrix(0,4,4); R[1:2,1:2] <- R[3:4,3:4] <- matrix(c(1,.5,.5,1),2)
  rows <- c(lapply(list(c('A','B',0,1,2),c('A','C',0,1,3),c('B','C',0,2,3)),function(z)
    row('s0',z[1],z[2],as.numeric(z[3]),sqrt(sum(va[as.numeric(z[4:5])])))),
    lapply(list(c('A','B',10,1,2),c('A','C',4,1,3),c('B','C',-6,2,3)),function(z)
    row('s1',z[1],z[2],as.numeric(z[3]),sqrt(sum(vb[as.numeric(z[4:5])])))))
  cases[[length(cases)+1]] <- list(id=if(precise)'multiarm-dominant' else 'multiarm-ordinary',
    rows=rows,X=rbind(diag(2),diag(2)),y=c(0,0,10,4),V=V,R=R)
}
oracle <- function(c) {
  X<-c$X; V<-c$V; y<-c$y; R<-c$R; n<-nrow(X); p<-ncol(X)
  Z<-qr.Q(qr(X),complete=TRUE)[,(p+1):n,drop=FALSE]
  S<-crossprod(Z,V%*%Z); z<-crossprod(Z,y)
  Q<-as.numeric(crossprod(z,solve(S,z)))
  C<-sum(diag(solve(S,crossprod(Z,R%*%Z))))
  tau2<-max(0,(Q-(n-p))/C)
  fit<-function(tau) {
    W<-chol2inv(chol(V+tau*R)); cov<-chol2inv(chol(crossprod(X,W%*%X))); d<-cov%*%crossprod(X,W%*%y)
    list(d=as.vector(d),se=sqrt(diag(cov)))
  }
  # Independent two-study closed form, before any JavaScript is read or run.
  if(c$id=='dominant') stopifnot(abs(tau2-max(0,((y[2]-y[1])^2-sum(diag(V)))/2))<1e-10)
  list(id=c$id,rows=c$rows,expected=c(list(tau2=tau2,Q=Q,df=n-p,C=C),fit(tau2)),fe=fit(0))
}
# Profile the two-study normal likelihood independently to check that changing
# the DL starting value has not materially changed the ML optimiser's answer.
y<-cases[[1]]$y; v<-diag(cases[[1]]$V)
nll<-function(t) {w<-1/(v+t); mu<-sum(w*y)/sum(w); .5*sum(log(v+t)+(y-mu)^2/(v+t))}
t<-optimize(nll,c(0,100),tol=1e-12)$minimum
w<-1/(v+t)
ml<-list(tau2=t,d=sum(w*y)/sum(w),se=sqrt(1/sum(w)))
write_json(list(provenance=list(R=R.version.string,method='Residual contrasts Z from base R qr(X); Q=z\' solve(Z\'VZ) z; C=tr(solve(Z\'VZ) Z\'RZ); dominant ML by base R optimize(profile negative log likelihood)'),
  dominantML=ml,cases=lapply(cases,oracle)),out,pretty=TRUE,digits=16,auto_unbox=TRUE)
