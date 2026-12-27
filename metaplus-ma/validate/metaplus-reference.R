source("/host/rh/metaplus/load.R")
source("/host/rh/metaplus/cases.R")
cn <- Sys.getenv("MPCASE"); if (cn=="") cn <- readLines("/host/rh/metaplus/case.txt")[1]
rnd <- readLines("/host/rh/metaplus/rand.txt")[1]
dat <- mk(cn)
set.seed(7)
t0 <- Sys.time()
r <- metaplus(dat$yi, dat$sei, mods=dat$mods, random=rnd, cores=1)
res <- r$results
prof <- r$profile@profile[[1]]
out <- paste0('{"case":"',cn,'","random":"',rnd,'","yi":',jarr(dat$yi),',"sei":',jarr(dat$sei),
  if (!is.null(dat$mods)) paste0(',"mods":',jarr(dat$mods[,1])) else '',
  ',"ll":',jnum(as.numeric(logLik(r))),',"AIC":',jnum(AIC(r)),',"BIC":',jnum(BIC(r)),
  ',"coef":',jarr(r$fittedmodel@coef),',"results":',jarr(t(res)),',"ncol":',ncol(res),
  ',"outlier":',if (rnd=="mixture") jarr(r$outlier.prob) else 'null',
  ',"profile_mu":',jarr(prof$par.vals[,1]),',"profile_z":',jarr(prof$z),
  ',"secs":',jnum(as.numeric(difftime(Sys.time(),t0,units="secs"))),'}')
writeLines(out, paste0("/host/rh/metaplus/out/",cn,"_",rnd,".json"))
cat("done",cn,rnd,"\n")
