# Synthetic numerical validation cases, not research findings. Run from repo root.
args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args)) args[1] else "_cx"
dir.create(out, recursive=TRUE, showWarnings=FALSE)
suppressPackageStartupMessages(library(netmeta))
suppressPackageStartupMessages(library(meta))
suppressPackageStartupMessages(library(jsonlite))
stopifnot(as.character(packageVersion("netmeta")) == "3.7.0",
          as.character(packageVersion("meta")) == "8.5.0")
cat("netmeta", as.character(packageVersion("netmeta")), "meta", as.character(packageVersion("meta")), "\n")
input <- fromJSON("nma-survival-nph/tests/fixtures/parity-reference.json", simplifyVector=FALSE)
pdf(file.path(out, "parity-b2-oracle.pdf"))
cases <- lapply(input$cases, function(case) {
  d <- do.call(rbind, lapply(case$rows, as.data.frame))
  nc <- netconnection(d$t1, d$t2, studlab=d$study)
  g <- netgraph(nc, number.of.studies=TRUE)
  result <- list(id=case$id, rows=d, labels=sort(unique(c(d$t1,d$t2))),
                 edges=g$edges[,c("treat1","treat2","n.stud")], connected=nc$n.subnets==1)
  if(nc$n.subnets==1) {
    n <- netmeta(-d$est,d$se,d$t1,d$t2,studlab=d$study,sm="HR",method.tau="DL")
    result$leagueText <- netleague(n,n,direct=FALSE,backtransf=FALSE,digits=12)$common
    labs <- result$labels
    result$models <- lapply(c("common","random"),function(model) {
      matrices <- lapply(c("TE","seTE","lower","upper"),function(k) unname(n[[paste(k,model,sep=".")]][labs,labs]))
      names(matrices) <- c("TE","seTE","lower","upper")
      # forest.meta consumes these per-interval estimates without pooling dependent treatments.
      m <- metagen(n[[paste0("TE.",model)]][labs[-1],labs[1]],
                   n[[paste0("seTE.",model)]][labs[-1],labs[1]],
                   studlab=labs[-1],sm="HR",common=FALSE,random=FALSE)
      forest(m, common=FALSE, random=FALSE, backtransf=FALSE)
      list(model=model, matrices=matrices,
           forest=data.frame(label=m$studlab,TE=m$TE,seTE=m$seTE,lower=m$lower,upper=m$upper))
    })
  }
  result
})
dev.off()
write_json(list(versions=list(netmeta=as.character(packageVersion("netmeta")),meta=as.character(packageVersion("meta"))),cases=cases),
           file.path(out,"parity-b2-reference.json"),auto_unbox=TRUE,pretty=TRUE,digits=16,na="null")
