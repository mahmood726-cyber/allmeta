# reference values for the allmeta pins: adaptive-free dense grids, normal prior on d, half-normal prior on tau
# Base R only. towels: log odds ratios and SEs of Scheibehenne et al. (2016), as shipped in metaBMA.
lse <- function(v){m<-max(v); m+log(sum(exp(v-m)))}
tw <- data.frame(logOR=c(-0.12154243858029,-1.4579240172591,0.30493767106321,0.38060174568949,0.28768207245178,0.20553785182976,0.25084471039657),
  SE=c(0.24805397930826,0.76017980789378,0.13611550561829,0.19769011444225,0.82375447104791,0.19159204247979,0.17007692988891))
hn<-function(s)function(t) log(2)+dnorm(t,0,s,log=TRUE); no<-function(s)function(d) dnorm(d,0,s,log=TRUE)
ref<-function(y,s,ms,ts,nd=2001,nt=1201){ # exact in d given tau (normal), log grid in tau
 lt<-seq(log(ts*1e-12),log(ts*12),length.out=40001);t<-exp(lt);lw<-log(lt[2]-lt[1])+lt+hn(ts)(t)
 A<-sapply(t,function(tt){v<-s^2+tt^2;w<-1/v;P<-sum(w)+1/ms^2;m<-sum(w*y)/P;c(-.5*sum(log(2*pi*v))-.5*sum(w*y^2)+.5*P*m^2-.5*log(P)-log(ms),m,1/P,-.5*sum(log(2*pi*v))-.5*sum(w*y^2))})
 l1<-A[1,]+lw;l0<-A[4,]+lw;w<-exp(l1-lse(l1));mu<-sum(w*A[2,]);sdm<-sqrt(sum(w*(A[3,]+(A[2,]-mu)^2)))
 qm<-function(p) uniroot(function(x) sum(w*pnorm((x-A[2,])/sqrt(A[3,])))-p,mu+c(-12,12)*sdm,tol=1e-13*sdm)$root
 ct<-cumsum(w)-w/2;tm<-sum(w*t)
 th<-sapply(seq_along(y),function(i) sum(w*(y[i]*t^2+A[2,]*s[i]^2)/(s[i]^2+t^2)))
 v<-s^2;P<-sum(1/v)+1/ms^2;m<-sum(y/v)/P;f0<- -.5*sum(log(2*pi*v))-.5*sum(y^2/v);f1<-f0+.5*P*m^2-.5*log(P)-log(ms)
 list(logml=c(f0,f1,lse(l0),lse(l1)),fmean=m,fsd=1/sqrt(P),mu=mu,sd=sdm,lo=qm(.025),med=qm(.5),hi=qm(.975),tmean=tm,tsd=sqrt(sum(w*(t-tm)^2)),tmed=approx(ct,t,.5)$y,theta=th)}
cases<-list(towels=list(y=tw$logOR,s=tw$SE,ms=1,ts=1),k2=list(y=c(.5,-.1),s=c(.2,.3),ms=1,ts=1),equal=list(y=c(.8,.8),s=c(.1,.1),ms=1,ts=1),bigz=list(y=1+.05*c(-1.2,-.4,0,.3,.7,1.1),s=rep(.05,6),ms=1,ts=1),tiny=list(y=tw$logOR*.01,s=tw$SE*.01,ms=1,ts=1),far=list(y=5+.05*c(-1,0,.5,1),s=rep(.05,4),ms=1,ts=1))
cases$rd<-list(y=c(.00152,.00122,.00082,.00100,.00115,-.00049,-.00583),s=c(.00079,.00054,.00077,.00068,.00330,.00099,.00304),ms=1,ts=1)
cases$k4z<-list(y=c(1,1.01,.99,1.02),s=rep(.01,4),ms=1,ts=1)
num<-function(x) paste0("[",paste(formatC(x,digits=14,format="g"),collapse=","),"]")
for(n in names(cases)){c0<-cases[[n]];r<-ref(c0$y,c0$s,c0$ms,c0$ts);cat("\"",n,"\": {\"y\":",num(c0$y),",\"s\":",num(c0$s),",\"ms\":",c0$ms,",\"ts\":",c0$ts,paste(sprintf(",\"%s\":%s",names(r),sapply(r,num)),collapse=""),"},\n",sep="")}
