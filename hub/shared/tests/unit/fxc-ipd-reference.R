# R 4.6.0; run from the repository root. Synthetic diagnostic inputs, not study data.
library(jsonlite)
library(survival)
cox <- function(id, time, event, x) {
  f <- coxph(Surv(time,event)~x, ties='efron', control=coxph.control(eps=1e-12,iter.max=100))
  b <- unname(coef(f)); s <- unname(sqrt(diag(vcov(f))))
  list(id=id, time=time,event=event,x=x,beta=b,se=s,hr=exp(b),
       lower=exp(b-qnorm(.975)*s),upper=exp(b+qnorm(.975)*s),p=2*pnorm(-abs(b/s)))
}
survival <- list(cox('four_events',1:4,rep(1,4),c(0,1,0,1)),
  cox('four_tied',c(1,1,2,3),c(1,1,1,0),c(0,1,0,1)),
  cox('six_null',rep(1:3,each=2),rep(1,6),rep(c(0,1),3)),
  cox('ten_tied',c(1,1,2,2,2,3,4,4,5,6),c(1,0,1,1,0,1,0,1,1,0),c(0,1,0,1,0,1,0,1,1,0)))
# Independent profile-score roots, solved in normalized units then transformed back.
y <- c(1,2,-3); v <- c(.1,.4,.9)
pool <- lapply(c(FALSE,TRUE), function(reml) {
  score <- function(t) { w<-1/(v+t); m<-sum(w*y)/sum(w)
    sum(w^2*(y-m)^2)-sum(w)+if(reml) sum(w^2)/sum(w) else 0 }
  tt <- uniroot(score,c(1,20),tol=1e-13)$root; w<-1/(v+tt)
  list(method=if(reml) 'REML' else 'ML',y=y,v=v,tau2=tt,pooled=sum(w*y)/sum(w),se=sqrt(1/sum(w)))
})
beggInputs <- list(c(1,-2,-3,-3),c(2,-1,-3,-3),c(-2,0,-3,-3),c(-2,1,-3,-3),c(-1,3,-3,-3),c(-1,-1,1,2,2))
begg <- lapply(seq_along(beggInputs),function(i) {
  y<-beggInputs[[i]]; v<-if(i==6) c(1,1,4,9,9) else c(1,4,9,16)
  w<-1/v; z<-(y-weighted.mean(y,w))/sqrt(v-1/sum(w))
  f<-cor.test(z,v,method='kendall',exact=FALSE,continuity=FALSE)
  list(y=y,v=v,tau=unname(f$estimate),z=unname(f$statistic),p=f$p.value)
})
egger <- lapply(c(4e7,6e7,9e7,1e9),function(off) {
  se<-1/(off+0:2); y<-c(0,1,4)*se
  # Preserve H022's supplied literals exactly (the last SE differs by an ulp from 1/(4e7+2)).
  if(off==4e7) {
    y<-c(0,2.4999999375000016e-8,9.999999500000026e-8)
    se<-c(2.5e-8,2.4999999375000016e-8,2.499999875000006e-8)
  }
  x<-1/se; z<-y/se
  xc<-x-mean(x); zc<-z-mean(z); b<-sum(xc*zc)/sum(xc^2)
  a<-mean(z)-b*mean(x); mse<-sum((zc-b*xc)^2)/(length(x)-2)
  s<-sqrt(mse*(1/length(x)+mean(x)^2/sum(xc^2)))
  list(y=y,se=se,intercept=a,seIntercept=s,t=a/s,p=2*pt(-abs(a/s),1))
})
x<-c(1,2,3,5); y<-c(2,0,4,8); w<-c(1,2,3,4); f<-lm(y~x,weights=w)
weighted<-list(x=x,y=y,w=w,intercept=unname(coef(f)[1]),slope=unname(coef(f)[2]),
  seIntercept=unname(sqrt(diag(vcov(f)))[1]),seSlope=unname(sqrt(diag(vcov(f)))[2]))
write_json(list(source=R.version.string,survival=survival,pool=pool,
  h2=list(y=c(0,1),v=c(1e-12,1e-12),tau2=.5-1e-12,H2=1/(2e-12)),
  begg=begg,egger=egger,weighted=weighted),
  'hub/shared/tests/unit/fxc-ipd-reference.json',auto_unbox=TRUE,digits=16,pretty=TRUE)
