# Synthetic numerical fixtures only; no research results. Run from repository root.
args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args)) args[1] else "_cx"
dir.create(out, recursive=TRUE, showWarnings=FALSE)
suppressPackageStartupMessages(library(meta))
suppressPackageStartupMessages(library(netmeta))
stopifnot(as.character(packageVersion("netmeta")) == "3.7.0",
          as.character(packageVersion("meta")) == "8.5.0")
cat("netmeta", as.character(packageVersion("netmeta")), "meta", as.character(packageVersion("meta")), "\n")
pack <- function(m, suffix="") {
  keys <- c("TE", "seTE", "lower", "upper")
  setNames(lapply(keys, function(k) unname(m[[paste0(k,suffix)]])), keys)
}
inputs <- list(
  list(id="heterogeneous",TE=c(-.4,.2,-.8,.05),se=c(.12,.3,.22,.18),order=c(3,1,4,2)),
  list(id="homogeneous",TE=c(.1,.1,.1),se=c(.2,.4,.3),order=c(2,1,3)),
  list(id="two",TE=c(-.2,.5),se=c(.1,.3),order=c(2,1)),
  list(id="single",TE=.3,se=.2,order=1),
  list(id="zero-se",TE=c(.2,.4,.1),se=c(.1,0,.2),order=c(1,2,3)),
  list(id="missing",TE=c(.2,NA,.1),se=c(.1,.3,.2),order=c(3,1,2)))
cases <- lapply(inputs,function(d){
  labels <- paste0("Synthetic ",seq_along(d$TE))
  m <- metagen(d$TE,d$se,studlab=labels,sm="HR",method.tau="DL",method.random.ci="classic")
  cu <- metacum(m,sortvar=d$order,pooled="common")
  cr <- metacum(m,sortvar=d$order,pooled="random")
  inf <- if(m$k>1) list(common=pack(metainf(m,pooled="common")),random=pack(metainf(m,pooled="random"))) else NULL
  list(id=d$id,rows=data.frame(study=labels,TE=d$TE,seTE=d$se,order=d$order,source="Synthetic oracle fixture",scale="log-HR"),
       common=pack(m,".common"),random=pack(m,".random"),tau2=m$tau2,
       cumulative=list(labels=cu$studlab,common=pack(cu),random=pack(cr)),influence=inf)
})
invalid <- lapply(list(c(-.1,.2),c(.1,Inf)),function(s){
  tryCatch({metagen(c(.2,.4),s,method.tau="DL");list(se=s,accepted=TRUE)},error=function(e)list(se=s,accepted=FALSE,message=conditionMessage(e)))
})
# Default R analysis objects are snapshots: changing source vectors leaves them stale.
x <- c(.2,.4); s <- c(.1,.2)
stored <- metagen(x,s,method.tau="DL")
x[1] <- 2
fresh <- metagen(x,s,method.tau="DL")
jsonlite::write_json(list(versions=list(netmeta=as.character(packageVersion("netmeta")),meta=as.character(packageVersion("meta"))),cases=cases,invalid=invalid,
                         stale=list(stored=stored$TE.common,fresh=fresh$TE.common)),
                    file.path(out,"parity-b3-reference.json"),auto_unbox=TRUE,pretty=TRUE,digits=16,na="null")
