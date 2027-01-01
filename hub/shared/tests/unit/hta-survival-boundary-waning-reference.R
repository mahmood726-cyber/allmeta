# Independent oracle: R 4.6.0, closed-form Gompertz/exponential and base-R
# integration of HR(u)*h0(u) for Weibull. Run from the repository root.
library(jsonlite)
gompertz <- list()
events <- data.frame(time=c(.1,1,10), events=c(2,1,0), censored=c(0,1,3))
for (a in c(0,1e-16,-1e-16,1e-12,-1e-12,1e-8,.1)) {
  H <- function(t) if(a==0) t else expm1(a*t)/a
  ll <- sum(events$events*a*events$time - (events$events+events$censored)*H(events$time))
  for(t in c(.1,1,10)) gompertz[[length(gompertz)+1]] <- list(a=a,b=1,t=t,H=H(t),s=exp(-H(t)),h=exp(a*t),density=exp(a*t-H(t)),ll=ll)
}
copies <- list()
for (p in list(c(0,1,1),c(1e-16,1,1),c(1e-10,1e6,1e-6))) {
  a<-p[1]; b<-p[2]; t<-p[3]
  H<-if(a==0) b*t else b*expm1(a*t)/a
  copies[[length(copies)+1]]<-list(a=a,b=b,t=t,s=exp(-H))
}
waning <- list()
for (shape in c(1,.5,2)) for(hr in c(.5,1,2)) for(pattern in c('linear','exponential')) for(start in c(0,1)) {
  end <- start+2
  ratio <- function(t) {
    p <- pmin(1,pmax(0,(t-start)/(end-start)))
    if(pattern=='linear') hr+(1-hr)*p else 1+(hr-1)*exp(-3*p)
  }
  for(t in c(0,.1,1,2,3,4,10)) {
    # H0(t)=t^shape; shape=1 is Exponential(1).
    if(shape==1) {
      u <- min(max(t-start,0),end-start)
      middle <- if(pattern=='linear') hr*u+(1-hr)*u^2/(2*(end-start)) else u+(hr-1)*(end-start)/3*(-expm1(-3*u/(end-start)))
      H <- hr*min(t,start)+middle+ratio(end)*max(t-end,0)
    } else {
      H <- hr*min(t,start)^shape
      if(t>start) H <- H+integrate(function(u) shape*u^(shape-1)*ratio(u),start,min(t,end),rel.tol=1e-12,subdivisions=1000)$value
      if(t>end) H <- H+ratio(end)*(t^shape-end^shape)
    }
    waning[[length(waning)+1]] <- list(shape=shape,hr=hr,pattern=pattern,start=start,end=end,t=t,H=H,s=exp(-H),hazard=if(t==0 && shape<1) NULL else shape*t^(shape-1)*ratio(t))
  }
}
write_json(list(R=R.version.string,events=events,gompertz=gompertz,copies=copies,waning=waning),
  'hub/shared/tests/unit/hta-survival-boundary-waning-reference.json',auto_unbox=TRUE,digits=16,pretty=TRUE,null='null')
