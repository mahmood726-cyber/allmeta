## bayesmeta-bench-b-truth.R -- independent truths for the pins in bayesmeta-bench-b-engines.test.mjs.
##
## Nothing here calls bayesmeta (or any package): the normal-normal random-effects model is integrated by
## composite 40-point Gauss-Legendre quadrature in u = log(tau), with mu integrated out in closed form and
## everything kept on the log scale (no underflow with 600 studies, where bayesmeta 3.5 stops).
## Cases are the regimes in which the 2026-12-24 audit of bayesmeta 3.5 reproduced faults: an outlying study,
## effects far from zero, many studies, very small and very large outcome units, k = 1 and k = 2.
##   kind "bma":   six tau priors of the bma-tau-priors page (scale factor sc), flat mu prior: log marginal
##                 likelihood, weight, posterior mean and SD of mu per prior; mean, SD, 2.5% and 97.5% of the average;
##                 "hn": mean, SD, 2.5%, 97.5% of mu and mean of tau under half-normal(0.5 sc) (prior-sensitivity panel).
##   kind "robma": log marginal likelihoods H0FE, H1FE, H0RE, H1RE and E[mu | H1FE], E[mu | H1RE] (robma page).
## Run (base R, also the repo's bundled webR):  Rscript bayesmeta-bench-b-truth.R > bayesmeta-bench-b-truth.json
gl <- local({ n<-40; i<-1:(n-1); b<-i/sqrt(4*i^2-1); J<-matrix(0,n,n); J[cbind(i,i+1)]<-b; J[cbind(i+1,i)]<-b; e<-eigen(J,symmetric=TRUE); list(x=e$values,w=2*e$vectors[1,]^2) })
nodes <- function(ulo=-40, uhi=60, h=0.125) { np<-ceiling((uhi-ulo)/h); h<-(uhi-ulo)/np; mid<-ulo+(seq_len(np)-.5)*h
  u<-as.vector(outer(gl$x*h/2, mid, "+")); w<-rep(gl$w*h/2, np); list(tau=exp(u), lw=log(w)+u) }
cond <- function(t, y, s, m0=NULL, s0=NULL) { V<-outer(t^2, s^2, "+"); W<-1/V; sw<-rowSums(W); yb<-as.vector(W%*%y)/sw
  R<-sweep(matrix(y,length(t),length(y),byrow=TRUE),1,yb); ll<- -.5*rowSums(log(2*pi*V)) - .5*rowSums(R^2*W) + .5*log(2*pi/sw)
  if (is.null(m0)) list(ll=ll, m=yb, v=1/sw) else { P<-sw+1/s0^2; list(ll=ll+dnorm(yb,m0,sqrt(1/sw+s0^2),log=TRUE), m=(sw*yb+m0/s0^2)/P, v=1/P) } }
post <- function(y, s, ldprior, m0=NULL, s0=NULL, upper=Inf, uhi=60, ulo=-40, h=0.125) {
  N <- nodes(ulo=ulo, uhi=if (is.finite(upper)) log(upper) else uhi, h=h); t<-N$tau; C<-cond(t,y,s,m0,s0)
  lw <- N$lw+ldprior(t)+C$ll; ok<-is.finite(lw); mx<-max(lw[ok]); e<-ifelse(ok,exp(lw-mx),0); Z<-sum(e); p<-e/Z
  m<-sum(p*C$m); tm<-sum(p*t)
  list(y=y,s=s,ld=ldprior,m0=m0,s0=s0,ulo=ulo,lZ=mx+log(Z),tau=t,p=p,cm=C$m,cv=C$v,logZ=mx+log(Z),mu=m,sd=sqrt(sum(p*(C$v+(C$m-m)^2))),
    taumean=tm, tausd=sqrt(sum(p*(t-tm)^2)), predsd=sqrt(sum(p*(C$v+t^2+(C$m-m)^2))))
}
qmu <- function(P, pr, pred=FALSE) { sdv<-sqrt(P$cv+if(pred) P$tau^2 else 0); F<-function(x) sum(P$p*pnorm((x-P$cm)/sdv))-pr
  w<-10*P$predsd; uniroot(F, c(P$mu-w,P$mu+w), tol=1e-14, extendInt="yes")$root }
dmu <- function(P, x, pred=FALSE) { sdv<-sqrt(P$cv+if(pred) P$tau^2 else 0); sapply(x,function(xx) sum(P$p*dnorm(xx,P$cm,sdv))) }
ptau <- function(P, x) { N<-nodes(ulo=P$ulo,uhi=log(x)); C<-cond(N$tau,P$y,P$s,P$m0,P$s0); sum(exp(N$lw+P$ld(N$tau)+C$ll-P$lZ)) }
qtau <- function(P, pr) exp(uniroot(function(u) ptau(P,exp(u))-pr, c(-30,20), tol=1e-13)$root)
dtau <- function(P, x) { C<-cond(x,P$y,P$s,P$m0,P$s0); exp(P$ld(x)+C$ll-P$lZ) }
ldhn <- function(sc) function(t) log(2)+dnorm(t,0,sc,log=TRUE)
ldhc <- function(sc) function(t) log(2)+dcauchy(t,0,sc,log=TRUE)
ldig <- function(a,b) function(t) log(2*t)+a*log(b)-lgamma(a)-(a+1)*log(t^2)-b/t^2
ldun <- function(U) function(t) ifelse(t<=U,-log(U),-Inf)

# log of integral over tau of prod N(y_i; 0, s_i^2+tau^2) * prior(tau)   (RoBMA H0RE)
lH0RE <- function(y, s, ldprior, ulo=-40, uhi=60, h=0.125) { N<-nodes(ulo,uhi,h); V<-outer(N$tau^2,s^2,"+"); ll<- -.5*rowSums(log(2*pi*V))-.5*as.vector((1/V)%*%(y^2)); lw<-N$lw+ldprior(N$tau)+ll; mx<-max(lw); mx+log(sum(exp(lw-mx))) }
num <- function(x) paste0("[",paste(formatC(x, digits=15, format="g"),collapse=","),"]")
out <- character(0)
add <- function(id, y, s, extra) out <<- c(out, if (length(y) == 600) sprintf('{"id":"%s","gen":"k600",%s}', id, extra) else sprintf('{"id":"%s","y":%s,"se":%s,%s}', id, num(y), num(s), extra))
six <- function(sc=1) list(list(ldhn(.5*sc),Inf),list(ldhn(1*sc),Inf),list(ldhc(.5*sc),Inf),list(ldhc(1*sc),Inf),list(ldig(.1,.1*sc^2),Inf),list(ldun(5*sc),5*sc))
bma <- function(id, y, s, sc=1, big=FALSE) { M<-six(sc); ps<-lapply(M,function(m) if (big) post(y,s,m[[1]],upper=m[[2]],ulo=-25,uhi=12,h=0.25) else post(y,s,m[[1]],upper=m[[2]],uhi=340))
  lz<-sapply(ps,`[[`,"logZ"); w<-exp(lz-max(lz)); w<-w/sum(w); mu<-sapply(ps,`[[`,"mu"); sd<-sapply(ps,`[[`,"sd"); m<-sum(w*mu); S<-sqrt(sum(w*(sd^2+(mu-m)^2)))
  qm<-function(pr) { F<-function(x) sum(sapply(seq_along(ps), function(j) w[j]*sum(ps[[j]]$p*pnorm((x-ps[[j]]$cm)/sqrt(ps[[j]]$cv)))))-pr; uniroot(F,c(m-5*S-1,m+5*S+1),tol=1e-14,extendInt="yes")$root }
  hn<-ps[[1]]
  add(id,y,s,sprintf('"kind":"bma","sc":%s,"logZ":%s,"w":%s,"mu":%s,"sd":%s,"bma":%s,"hn":%s', formatC(sc,digits=15,format="g"), num(lz),num(w),num(mu),num(sd),num(c(m,S,qm(.025),qm(.975))), num(c(hn$mu,hn$sd,qmu(hn,.025),qmu(hn,.975),hn$taumean)))) }
y5<-c(0.42,0.18,0.55,0.30,0.12); s5<-sqrt(c(0.01,0.0196,0.04,0.0081,0.0049))
bma("k5",y5,s5)
bma("outlier",c(0,0,0,0,0,5),rep(.3,6))
bma("k2",c(0.10,0.60),c(0.15,0.2))
bma("k3-tight",c(0.12,0.15,0.09),c(0.05,0.07,0.06))
## 600 studies, SE 3 to 6 (written as a formula so the fixture need not hold them; the test builds the same numbers)
i6<-1:600; y6<-5+6*sin(i6)+2*cos(3*i6); s6<-3+3*abs(cos(2*i6))
bma("k600",y6,s6,sc=1,big=TRUE)
bma("k600-scaledpriors",y6,s6,sc=8,big=TRUE)
# robma
rob <- function(id,y,s,muSD,tauSD,big=FALSE) { a<-if(big) list(ulo=-25,uhi=12,h=0.25) else list(ulo=-40,uhi=60,h=0.125)
  H0FE<-sum(dnorm(y,0,s,log=TRUE)); w<-1/s^2; A<-sum(w)+1/muSD^2; m<-sum(w*y)/A; yb<-sum(w*y)/sum(w)
  H1FE<-sum(dnorm(y,yb,s,log=TRUE))+.5*log(2*pi/sum(w))+dnorm(yb,0,sqrt(1/sum(w)+muSD^2),log=TRUE)
  P<-do.call(post,c(list(y,s,ldhn(tauSD),m0=0,s0=muSD),a)); H0RE<-do.call(lH0RE,c(list(y,s,ldhn(tauSD)),a))
  add(id,y,s,sprintf('"kind":"robma","muSD":%s,"tauSD":%s,"lml":%s,"muH1FE":%s,"muH1RE":%s',formatC(muSD,digits=15,format="g"),formatC(tauSD,digits=15,format="g"),num(c(H0FE,H1FE,H0RE,P$logZ)),num(m),num(P$mu))) }
ya<-c(.1,.35,-.2,.8,.4); sa<-c(.2,.15,.3,.25,.1)
rob("shift200-mu1",ya+200,sa,1,1); rob("shift200-mu300",ya+200,sa,300,1); rob("shift1e4-mu1e4",ya+1e4,sa,1e4,1)
rob("k600",y6,s6,10,5,big=TRUE); rob("k1",0.3,0.2,1,1); rob("k2",c(.5,-.4),c(.3,.25),1,1)
rob("scale1e-4",ya*1e-4,sa*1e-4,1e-4,1e-4); rob("scale1e5",ya*1e5,sa*1e5,1e5,1e5); rob("outlier",c(0,0,0,0,0,5),rep(.3,6),1,1)
cat(sprintf('{"reference":"%s; independent base-R Gauss-Legendre quadrature in log tau (40-point panels), no bayesmeta","cases":[\n%s\n]}\n', R.version.string, paste(out,collapse=",\n")))
