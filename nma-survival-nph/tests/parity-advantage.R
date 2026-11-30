args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args))args[1] else "nma-survival-nph/tests/fixtures"
suppressPackageStartupMessages(library(netmeta))
suppressPackageStartupMessages(library(jsonlite))
d <- data.frame(t1=c("A","C"),t2=c("B","D"),study=c("s1","s2"))
old <- netconnection(treat1=d$t1,treat2=d$t2,studlab=d$study)
d$t1[2] <- "B"
fresh <- netconnection(treat1=d$t1,treat2=d$t2,studlab=d$study)
stopifnot(old$n.subnets==2,fresh$n.subnets==1)
write_json(list(netmeta=as.character(packageVersion("netmeta")),before=2,storedAfterEdit=old$n.subnets,recomputedAfterEdit=fresh$n.subnets),file.path(out,"parity-stale-reference.json"),auto_unbox=TRUE,pretty=TRUE)
cat("Default R object remains at",old$n.subnets,"components after input edit; explicit recomputation returns",fresh$n.subnets,"\n")
