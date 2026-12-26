# Synthetic numerical tests, not research findings. Run from repository root.
args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args)) args[1] else "nma-survival-nph/tests/fixtures"
dir.create(out, recursive=TRUE, showWarnings=FALSE)
suppressPackageStartupMessages(library(netmeta))
suppressPackageStartupMessages(library(meta))
stopifnot(as.character(packageVersion("netmeta")) == "3.7.0")
cat("netmeta",as.character(packageVersion("netmeta")),"meta",as.character(packageVersion("meta")),"\n")
base <- jsonlite::fromJSON("nma-survival-nph/tests/fixtures/parity-reference.json",simplifyVector=FALSE)
for(id in c("triangle","multiarm")) {
 c <- Filter(function(x)x$id==id,base$cases)[[1]]
 c$id <- paste0(id,"-heterogeneous")
 c$rows <- lapply(c$rows,function(r){r$est<-8*r$est;r})
 base$cases <- c(base$cases,list(c))
}
fit <- function(d, ci="classic") netmeta(TE=-d$est,seTE=d$se,treat1=d$t1,treat2=d$t2,studlab=d$study,sm="HR",method.tau="DL",method.random.ci=ci,common=TRUE,random=TRUE)
cases <- lapply(Filter(function(c)c$count==1,base$cases),function(c){
 d <- do.call(rbind,lapply(c$rows,as.data.frame))
 n <- fit(d); nt <- fit(d,"t-dist"); labs <- sort(unique(c(d$t1,d$t2)))
 pack <- function(m,model) setNames(lapply(c("TE","seTE","lower","upper","pval"),function(k)unname(m[[paste0(k,".",model)]][labs,labs])),c("TE","seTE","lower","upper","pval"))
 list(id=c$id,rows=d,labels=labs,Q=n$Q,df=n$df.Q,pvalQ=n$pval.Q,I2=n$I2,lowerI2=n$lower.I2,upperI2=n$upper.I2,common=pack(n,"common"),random=pack(n,"random"),tdist=pack(nt,"random"))
})
d <- data.frame(est=c(.2,.5),se=c(.2,.3),t1="A",t2="B",study=c("s1","s2"))
stored <- fit(d)$Q; d$est[1] <- 3; fresh <- fit(d)$Q
invalid <- lapply(c(-.1,0,NA,Inf),function(v){d$se[1]<-v;tryCatch({fit(d);list(value=v,accepted=TRUE)},error=function(e)list(value=v,accepted=FALSE,message=conditionMessage(e)))})
jsonlite::write_json(list(versions=list(netmeta=as.character(packageVersion("netmeta")),meta=as.character(packageVersion("meta"))),cases=cases,invalid=invalid,stale=list(stored=stored,fresh=fresh)),file.path(out,"parity-b4-reference.json"),auto_unbox=TRUE,pretty=TRUE,digits=16,na="null",null="null")
