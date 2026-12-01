# Synthetic numerical fixtures. No R implementation source is read or copied.
args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args)) args[1] else "nma-survival-nph/tests/fixtures"
suppressPackageStartupMessages(library(netmeta))
stopifnot(as.character(packageVersion("netmeta"))=="3.7.0")
cat("netmeta",as.character(packageVersion("netmeta")),"meta",as.character(packageVersion("meta")),"\n")
base <- jsonlite::fromJSON("nma-survival-nph/tests/fixtures/parity-b5-prediction.json",simplifyVector=FALSE)
fit <- function(d,level) netmeta(TE=-d$est,seTE=d$se,treat1=d$t1,treat2=d$t2,studlab=d$study,sm="HR",method.tau="DL",prediction=TRUE,level=level,level.ma=level,level.predict=level)
cases <- list()
for(c in base$cases)for(level in c(.5,.8,.9,.95,.99,.999,NA)){
 d<-do.call(rbind,lapply(c$rows,as.data.frame)); n<-fit(d,level); labs<-unlist(c$labels)
 pack<-function(model) list(lower=unname(n[[paste0("lower.",model)]][labs,labs]),upper=unname(n[[paste0("upper.",model)]][labs,labs]))
 cases[[length(cases)+1]]<-list(id=c$id,rows=d,level=level,normalized=n$level.ma,common=pack("common"),random=pack("random"),predict=pack("predict"))
}
d<-do.call(rbind,lapply(base$cases[[1]]$rows,as.data.frame))
probes<-lapply(c(-1,0,1,1.1,50,99.99,100,101,NA,Inf),function(v)tryCatch({n<-fit(d,v);list(value=v,accepted=TRUE,normalized=n$level.ma)},error=function(e)list(value=v,accepted=FALSE,message=conditionMessage(e))))
print(probes)
jsonlite::write_json(list(versions=list(netmeta=as.character(packageVersion("netmeta")),meta=as.character(packageVersion("meta"))),cases=cases,probes=probes),file.path(out,"parity-b5-level.json"),auto_unbox=TRUE,pretty=TRUE,digits=16,na="null",null="null")
