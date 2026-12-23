suppressMessages({library(metafor); library(metadat)})
options(digits=10)
n <- dat.normand1999
post <- function(y, v, scale) {
  lp <- function(t) { w <- 1/(v+t^2); sw <- sum(w); m <- sum(w*y)/sw; dnorm(t,0,scale,log=TRUE)*0 + log(2)+dnorm(t,0,scale,log=TRUE) -0.5*log(sw) -0.5*sum(log(v+t^2)) -0.5*sum(w*(y-m)^2) }
  up <- 30*scale
  g <- function(t) exp(sapply(t, lp))
  INT <- function(f) { br <- seq(0, up, length.out=61); sum(sapply(1:60, function(i) integrate(f, br[i], br[i+1], rel.tol=1e-12, subdivisions=500)$value)) }
  Z <- INT(g)
  mm <- function(t){ w<-1/(v+t^2); sum(w*y)/sum(w) }; vv <- function(t) 1/sum(1/(v+t^2))
  Etau <- INT(function(t) t*g(t))/Z
  Etau2 <- INT(function(t) t^2*g(t))/Z
  Emu <- INT(function(t) sapply(t,mm)*g(t))/Z
  Emu2 <- INT(function(t) sapply(t,function(s) vv(s)+mm(s)^2)*g(t))/Z
  cdf <- function(x) INT(function(t) pnorm(x, sapply(t,mm), sqrt(sapply(t,vv)))*g(t))/Z
  q <- function(p) uniroot(function(x) cdf(x)-p, c(Emu-8*sqrt(Emu2-Emu^2), Emu+8*sqrt(Emu2-Emu^2)), tol=1e-12)$root
  c(tau_mean=Etau, tau_sd=sqrt(Etau2-Etau^2), mu_mean=Emu, mu_sd=sqrt(Emu2-Emu^2), mu_median=q(.5), lo=q(.025), hi=q(.975))
}
e <- escalc(measure="MD", m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=n)
cat("MD scale HN(10), flat mu (independent integrate):\n"); print(post(e$yi, e$vi, 10))
es <- suppressWarnings(escalc(measure="SMD", m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=n))
cat("SMD scale HN(1), flat mu (independent integrate):\n"); print(post(es$yi, es$vi, 1))
