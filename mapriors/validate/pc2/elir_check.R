## Independent ELIR for the colitis MAP mixture (component a = 1 + 1e-8) on eta = logit(p), vs RBesT ess(elir) and the page.
suppressMessages(library(RBesT)); library(jsonlite)
r <- fromJSON("rbest_ref.json")$colitis$map_mix
m <- mixbeta(rbind(r$w, r$a, r$b)[,1,drop=FALSE])  # placeholder to keep API visible
m <- do.call(mixbeta, lapply(seq_along(r$w), function(i) c(r$w[i], r$a[i], r$b[i])))
cat("RBesT elir:", ess(m,"elir"), "\n")
# log-density in eta, derivatives by closed form per component: log p_k(eta) = a*log(p)+b*log(q)-lbeta, p=expit(eta)
lde <- function(eta){ p<-plogis(eta); q<-plogis(-eta)
  comp <- sapply(seq_along(r$w), function(i) log(r$w[i]) + r$a[i]*log(p)+r$b[i]*log(q)-lbeta(r$a[i],r$b[i]))
  comp <- matrix(comp, ncol=length(r$w)); mx <- apply(comp,1,max); w <- exp(comp-mx); s <- rowSums(w); list(dens=exp(mx)*s, resp=w/s, p=p, q=q)}
integrand <- function(eta){ o<-lde(eta); p<-o$p; q<-o$q
  # score_k = a - (a+b)p ; curvature of component = -(a+b) p q ; -d2 log mix = sum resp*(a+b)pq - var_resp(score)
  ab <- r$a+r$b; sc <- outer(rep(1,length(p)),r$a)-outer(p,ab)
  mu <- rowSums(o$resp*sc); v <- rowSums(o$resp*(sc-mu)^2)
  info <- rowSums(o$resp*outer(p*q,ab)) - v
  o$dens*info/(p*q) }   # I_one(eta)=p*q
for (rt in c(1e-8,1e-12)) { v <- integrate(integrand,-60,60,subdivisions=1e6,rel.tol=rt,abs.tol=0); cat("independent elir (eta, tol",rt,"):",v$value,"\n") }

## crohn (normal mixture): ELIR = sigma^2 * integral p(x) * (-(log p)''(x)) dx, independent high-tolerance quadrature
c <- fromJSON("rbest_ref.json")$crohn$map_mix; sg <- 88
K <- function(x,fun) Reduce(`+`, lapply(seq_along(c$w), function(i) c$w[i]*fun(x,c$m[i],c$s[i])))
dens <- function(x) K(x,function(x,m,s) dnorm(x,m,s))
d1 <- function(x) K(x,function(x,m,s) dnorm(x,m,s)*(-(x-m)/s^2))
d2 <- function(x) K(x,function(x,m,s) dnorm(x,m,s)*(((x-m)/s^2)^2-1/s^2))
f <- function(x){ p<-dens(x); p*(-(d2(x)/p - (d1(x)/p)^2)) }
v <- integrate(f,-1500,1500,subdivisions=1e6,rel.tol=1e-12,abs.tol=0)$value
cat("crohn independent elir:", sg^2*v, " RBesT:", fromJSON("rbest_ref.json")$crohn$ess$elir_map, " page (see compare_out): 41.351592\n")
