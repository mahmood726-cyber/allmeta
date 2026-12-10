# Stored netconnection objects do not automatically track edits to source data.
suppressPackageStartupMessages(library(netmeta))
suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args)) args[1] else "_cx"
d <- data.frame(t1=c("A","A"),t2=c("B","B"),study=c("s1","s2"))
n <- netconnection(d$t1,d$t2,studlab=d$study)
d <- d[1,,drop=FALSE]
pdf(file.path(out,"parity-b2-stale.pdf"))
stored <- netgraph(n)$edges$n.stud
fresh <- netgraph(netconnection(d$t1,d$t2,studlab=d$study))$edges$n.stud
dev.off()
write_json(list(stored=stored,fresh=fresh),file.path(out,"parity-b2-stale.json"),auto_unbox=TRUE)
cat("Stored graph count:",stored,"; recomputed:",fresh,"\n")
