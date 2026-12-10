# Synthetic numerical fixtures, not clinical evidence. Run from repository root.
args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args)) args[1] else "nma-survival-nph/tests/fixtures"
dir.create(out, recursive=TRUE, showWarnings=FALSE)
suppressPackageStartupMessages(library(netmeta))
stopifnot(as.character(packageVersion("netmeta")) == "3.7.0")
cat("netmeta",as.character(packageVersion("netmeta")),"meta",as.character(packageVersion("meta")),"\n")
base <- jsonlite::fromJSON("nma-survival-nph/tests/fixtures/parity-b4-reference.json",simplifyVector=FALSE)
fit <- function(d, level=.95) netmeta(TE=-d$est,seTE=d$se,treat1=d$t1,treat2=d$t2,studlab=d$study,sm="HR",method.tau="DL",common=TRUE,random=TRUE,prediction=TRUE,level=level,level.ma=level,level.predict=level)
cases <- lapply(base$cases,function(c){
 d <- do.call(rbind,lapply(c$rows,as.data.frame)); n <- fit(d); labs <- unlist(c$labels)
 list(id=c$id,rows=d,labels=labs,df=n$df.Q,tau2=n$tau^2,lower=unname(n$lower.predict[labs,labs]),upper=unname(n$upper.predict[labs,labs]))
})
d <- data.frame(est=c(.2,.5,.9),se=c(.2,.3,.4),t1="A",t2="B",study=c("s1","s2","s3"))
invalid <- lapply(c(-.1,0,NA,Inf),function(v){x<-d;x$se[1]<-v;tryCatch({n<-fit(x);list(value=v,accepted=TRUE)},error=function(e)list(value=v,accepted=FALSE,message=conditionMessage(e)))})
n <- fit(d); stored <- n$lower.predict[1,2]; d$est[1] <- 3; fresh <- fit(d)$lower.predict[1,2]
jsonlite::write_json(list(versions=list(netmeta=as.character(packageVersion("netmeta")),meta=as.character(packageVersion("meta"))),cases=cases,invalid=invalid,stale=list(stored=stored,fresh=fresh)),file.path(out,"parity-b5-prediction.json"),auto_unbox=TRUE,pretty=TRUE,digits=16,na="null",null="null")
