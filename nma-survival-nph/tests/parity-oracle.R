args <- commandArgs(trailingOnly=TRUE)
out <- if (length(args)) args[1] else "nma-survival-nph/tests/fixtures"
dir.create(out, recursive=TRUE, showWarnings=FALSE)
suppressPackageStartupMessages(library(netmeta))
suppressPackageStartupMessages(library(meta))
suppressPackageStartupMessages(library(jsonlite))
stopifnot(as.character(packageVersion("netmeta")) == "3.7.0")
cat("netmeta", as.character(packageVersion("netmeta")), "meta", as.character(packageVersion("meta")), "\n")
cs <- list(
  triangle=list(t1=c("A","A","B","A"), t2=c("B","C","C","B"), est=c(.2,.8,.3,.6), se=c(.2,.3,.25,.3)),
  multiarm=list(t1=c("A","A","B","A","B"),t2=c("B","C","C","B","C"),est=c(.2,.7,.5,.4,.1),se=c(sqrt(.05),sqrt(.08),sqrt(.09),.3,.4)),
  chain=list(t1=c("A","B","C"),t2=c("B","C","D"),est=c(.2,-.3,.1),se=c(.2,.4,.3)),
  two=list(t1=c("A","A"),t2=c("B","B"),est=c(.2,.5),se=c(.2,.3)),
  disconnected=list(t1=c("A","C"),t2=c("B","D"),est=c(.2,.3),se=c(.2,.3)),
  labels=list(t1=c("<img src=x onerror=1>","__proto__"),t2=c("__proto__","constructor"),est=c(.1,.2),se=c(.2,.3))
)
ans <- lapply(names(cs), function(id) {
  d <- as.data.frame(cs[[id]], stringsAsFactors=FALSE)
  d$study <- paste0("s", seq_len(nrow(d)))
  if(id=="multiarm") d$study[1:3] <- "m1"
  nc <- netconnection(treat1=d$t1,treat2=d$t2,studlab=d$study)
  labs <- sort(unique(c(d$t1,d$t2)))
  D <- netdistance(nc)
  if(is.null(D)) stop("Missing netdistance matrix")
  result <- list(id=id,rows=d,labels=labs,count=nc$n.subnets,
    distance=unname(D[labs,labs]),adjacency=unname(nc$A.matrix[labs,labs]))
  if(nc$n.subnets==1) {
    n <- netmeta(TE=-d$est,seTE=d$se,treat1=d$t1,treat2=d$t2,studlab=d$study,sm="HR",method.tau="DL",common=TRUE,random=TRUE)
    dec <- decomp.design(n)
    result$decomp <- if(is.null(dec)) NULL else dec$Q.decomp
    league <- netleague(n,n,backtransf=FALSE,direct=FALSE,digits=12)
    result$leagueText <- league$common
    result$common <- list(TE=unname(n$TE.common[labs,labs]),seTE=unname(n$seTE.common[labs,labs]),lower=unname(n$lower.common[labs,labs]),upper=unname(n$upper.common[labs,labs]))
    result$random <- list(TE=unname(n$TE.random[labs,labs]),seTE=unname(n$seTE.random[labs,labs]),lower=unname(n$lower.random[labs,labs]),upper=unname(n$upper.random[labs,labs]))
    result$rank <- lapply(c("desirable","undesirable"),function(direction) {
      r <- netrank(n,small.values=direction,method="P-score")
      list(direction=direction,common=unname(r$ranking.common[labs]),random=unname(r$ranking.random[labs]))
    })
  }
  result
})
write_json(list(versions=list(netmeta=as.character(packageVersion("netmeta")),meta=as.character(packageVersion("meta"))),cases=ans),file.path(out,"parity-reference.json"),auto_unbox=TRUE,pretty=TRUE,digits=16,na="null",null="null")
