# Efron Cox, minimal
Surv<-function(a,b)cbind(a,b)
mycox<-function(tm,ev,X,st=rep(1,length(tm))){X<-as.matrix(X);b<-rep(0,ncol(X));for(it in 1:30){U<-0*b;I<-matrix(0,ncol(X),ncol(X));L<-0
for(s in unique(st)){i<-st==s;t<-tm[i];e<-ev[i];x<-X[i,,drop=F];w<-exp(drop(x%*%b));for(u in unique(t[e==1])){R<-t>=u;D<-t==u&e==1;d<-sum(D);s0<-sum(w[R]);s1<-colSums(w[R]*x[R,,drop=F]);s2<-crossprod(x[R,,drop=F],w[R]*x[R,,drop=F]);z0<-sum(w[D]);z1<-colSums(w[D]*x[D,,drop=F]);z2<-crossprod(x[D,,drop=F],w[D]*x[D,,drop=F]);U<-U+colSums(x[D,,drop=F]);L<-L+sum(log(w[D]));for(k in 0:(d-1)){a0<-s0-k/d*z0;a1<-s1-k/d*z1;U<-U-a1/a0;I<-I+(s2-k/d*z2)/a0-tcrossprod(a1/a0);L<-L-log(a0)}}}
st2<-solve(I,U);b<-b+st2;if(max(abs(st2))<1e-10)break};list(b=b,V=solve(I),L=L,z=b/sqrt(diag(solve(I))))}
km<-function(t,e){u<-sort(unique(t[e==1]));n<-sapply(u,function(x)sum(t>=x));d<-sapply(u,function(x)sum(t==x&e==1));data.frame(u,n,d,S=cumprod(1-d/n),se=cumprod(1-d/n)*sqrt(cumsum(d/(n*(n-d)))))}
rmst<-function(t,e,tau){k<-km(t,e);k<-k[k$u<=tau,];tt<-c(0,k$u,tau);S<-c(1,k$S);ar<-diff(tt)*S;A<-sum(ar);tail<-rev(cumsum(rev(ar)))[-1];c(A,sqrt(sum(tail^2*k$d/(k$n*(k$n-k$d)),na.rm=T)))}
# Reference for bt5-ipd-cart-subgroups.test.mjs. Base R only; mycox() is a Cox model with Efron ties (same as survival::coxph).
d <- read.csv("bt5-ipd-trials.csv")
fe <- function(x) { m <- do.call(rbind, lapply(split(x, x$study), function(s) { k <- mycox(s$time, s$event, s$treatment); c(k$b, k$V[1]) })); w <- 1/m[, 2]; c(sum(w * m[, 1])/sum(w), 1/sqrt(sum(w))) }
med <- median(d$biomarker)
print(rbind(all = fe(d), low = fe(d[d$biomarker <= med, ]), high = fe(d[d$biomarker > med, ])), digits = 8)
f <- function(x) summary(lm(outcome ~ treatment + factor(study), x))$coef["treatment", 1:2]
b <- median(d$baseline)
print(rbind(all = f(d), low = f(d[d$baseline <= b, ]), high = f(d[d$baseline > b, ])), digits = 8)
