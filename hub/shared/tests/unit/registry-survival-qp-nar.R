# Offline R oracle. Run from the repository root with R 4.6.0.
# Writes a NEW comparison file; never regenerates the existing benchmark.
suppressPackageStartupMessages({ library(IPDfromKM); library(survival); library(jsonlite) })
b <- fromJSON('hub/shared/tests/unit/registry-survival-recon-benchmark.json', simplifyVector=FALSE)
cases <- lapply(b$cases, function(c) {
  t <- unlist(c$t); s <- unlist(c$S); tr <- unlist(c$trisk); nr <- unlist(c$nrisk)
  p <- preprocess(data.frame(t, s), trisk=tr, nrisk=nr, maxy=1)
  ipd <- suppressWarnings(getIPD(p, armID=1, tot.events=c$total_events))$IPD
  f <- survfit(Surv(time,status)~1, data=ipd)
  at <- c(0, f$time[f$time < c$tau], c$tau)
  sv <- c(1, f$surv[f$time < c$tau])
  list(id=c$id, events=sum(ipd$status), risk=unname(vapply(tr,function(t) sum(ipd$time>=t),0)),
       rmst=sum(diff(at)*sv), N=nrow(ipd))
})
out <- list(meta=list(R=R.version.string, IPDfromKM=as.character(packageVersion('IPDfromKM')),
                     survival=as.character(packageVersion('survival')), source='registry-survival-recon-benchmark.json (synthetic)'),cases=cases)
args <- commandArgs(trailingOnly=TRUE)
dest <- if(length(args)) args[1] else 'hub/shared/tests/unit/registry-survival-qp-nar-r.json'
writeLines(toJSON(out,auto_unbox=TRUE,digits=NA,pretty=TRUE),dest,useBytes=TRUE)
cat('Wrote',dest,'\n')
