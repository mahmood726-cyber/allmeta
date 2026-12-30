# Independent base-R reference: closed form for two studies; positive pairwise
# products for the multi-study control. No JavaScript or fitted package output.
stopifnot(as.character(getRversion()) == "4.6.0")
library(jsonlite)
args <- commandArgs(trailingOnly=TRUE)
cases <- list(
  list(name="H001", yi=c(0,10), se=c(1e-10,1)),
  list(name="reversed", yi=c(10,0), se=c(1,1e-10)),
  list(name="ordinary", yi=c(-2,3), se=c(.1,sqrt(2))),
  list(name="three-study", yi=c(0,10,-3), se=c(1e-10,1,2)))
for (i in seq_along(cases)) {
  x <- cases[[i]]; y <- x$yi; v <- x$se^2; k <- length(y)
  w <- 1/v
  vt <- if(k==2) sum(v)/2 else (k-1)*sum(w)/(2*sum(combn(w,2,prod)))
  q <- function(t) { a<-1/(v+t); m<-sum(a*y)/sum(a); sum(a*(y-m)^2) }
  solveq <- function(target) {
    if(q(0)<=target) return(0)
    hi<-1; while(q(hi)>target) hi<-2*hi
    uniroot(function(t) q(t)-target,c(0,hi),tol=1e-12)$root
  }
  tau2 <- if(k==2) max(0,(diff(y)^2-sum(v))/2) else solveq(k-1)
  a<-1/(v+tau2); mu<-sum(a*y)/sum(a); se<-sqrt(1/sum(a))
  bounds <- if(k==2) pmax(0,(diff(y)^2/qchisq(c(.975,.025),1)-sum(v))/2) else
    c(solveq(qchisq(.975,k-1)),solveq(qchisq(.025,k-1)))
  x$expected <- list(typicalVariance=vt,tau2=tau2,mu=mu,se=se,
    ciLo=mu-qnorm(.975)*se,ciHi=mu+qnorm(.975)*se,Q=q(0),
    I2=100*tau2/(tau2+vt),tau2Lo=bounds[1],tau2Hi=bounds[2],
    I2Lo=100*bounds[1]/(bounds[1]+vt),I2Hi=100*bounds[2]/(bounds[2]+vt))
  cases[[i]]<-x
}
write_json(list(R=R.version.string,method="base-R closed forms / uniroot / qchisq",cases=cases),
  if(length(args)) args[1] else "hub/shared/tests/unit/h001-dominant-i2-reference.json",
  auto_unbox=TRUE,pretty=TRUE,digits=16)
