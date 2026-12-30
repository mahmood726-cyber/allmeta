# Generates prior-elicitation-r-validation.json: SHELF::fitdist output for 14 elicitations.
suppressMessages({library(SHELF); library(jsonlite)})
E <- list(
 list(id="E01", v=c(30,40,50), p=c(.25,.5,.75), lo=0, hi=100, tdf=3),
 list(id="E02", v=c(10,25,30,60), p=c(.05,.35,.5,.95), lo=0, hi=100, tdf=5),
 list(id="E03", v=c(0.1,0.3,0.6), p=c(.05,.5,.95), lo=0, hi=1, tdf=3),
 list(id="E04", v=c(2,5,9), p=c(.1,.5,.9), lo=0, hi=20, tdf=10),
 list(id="E05", v=c(1.2,1.8,3.1), p=c(.05,.5,.95), lo=0, hi=10, tdf=3),
 list(id="E06", v=c(5,12,20,40), p=c(.1,.4,.6,.95), lo=0, hi=60, tdf=4),
 list(id="E07", v=c(-2,0.5,1.5), p=c(.05,.5,.9), lo=-10, hi=10, tdf=3),
 list(id="E08", v=c(0.55,0.7,0.82), p=c(.1,.5,.9), lo=0, hi=1, tdf=3),
 list(id="E09", v=c(15,20,30), p=c(.2,.5,.8), lo=10, hi=80, tdf=3),
 list(id="E10", v=c(0.02,0.06,0.15), p=c(.05,.5,.95), lo=0, hi=1, tdf=3),
 list(id="E11", v=c(100,150,260,400), p=c(.05,.5,.9,.99), lo=0, hi=1000, tdf=3),
 list(id="E12", v=c(0.5,0.9,1.4), p=c(.025,.5,.975), lo=0, hi=5, tdf=3),
 list(id="E13", v=c(8,12), p=c(.25,.75), lo=0, hi=50, tdf=3),
 list(id="E14", v=c(1,3,4,9), p=c(.05,.4,.6,.97), lo=0, hi=15, tdf=7))
out <- lapply(E, function(e) {
  f <- suppressWarnings(fitdist(vals=e$v, probs=e$p, lower=e$lo, upper=e$hi, tdf=e$tdf))
  list(spec=e, normal=as.list(f$Normal), t=as.list(f$Student.t), gamma=as.list(f$Gamma), lognormal=as.list(f$Log.normal),
       logt=as.list(f$Log.Student.t), beta=as.list(f$Beta), mirrorgamma=as.list(f$mirrorgamma), mirrorlognormal=as.list(f$mirrorlognormal),
       mirrorlogt=as.list(f$mirrorlogt), ssq=as.list(f$ssq), best=as.character(f$best.fitting[1,1]))
})
# histogram (roulette) elicitations: chips in bins; cumulative probabilities at the upper bin edges, fitted as quantiles
H <- list(list(id="H1", edges=c(0,10,20,30,40,50,60), chips=c(1,3,6,5,3,2)), list(id="H2", edges=c(0,.1,.2,.3,.4,.5,.6,.8,1), chips=c(0,2,6,7,4,2,1,0)),
          list(id="H3", edges=c(0,2,4,6,8,10,15,20), chips=c(2,5,6,4,2,1,0)))
hist <- lapply(H, function(h) {
  cp <- cumsum(h$chips)/sum(h$chips); keep <- cp > 0 & cp < 1; keep <- keep & !duplicated(cp)
  v <- h$edges[-1][keep]; pr <- cp[keep]
  f <- suppressWarnings(fitdist(vals=v, probs=pr, lower=h$edges[1], upper=h$edges[length(h$edges)], tdf=3))
  list(spec=h, vals=v, probs=pr, normal=as.list(f$Normal), gamma=as.list(f$Gamma), lognormal=as.list(f$Log.normal), beta=as.list(f$Beta), ssq=as.list(f$ssq))
})
write(toJSON(list(meta=list(R=R.version.string, SHELF=as.character(packageVersion("SHELF"))), hist=hist, fits=out), digits=NA, auto_unbox=TRUE, null="null"), "prior-elicitation-r-validation.json")
cat("done\n")
