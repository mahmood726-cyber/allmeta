library(metafor)
f <- function(name, d, cl) {
  res <- rma.mv(yi, vi, random = ~ 1 | cl/es, data=transform(d, cl=cl, es=seq_len(nrow(d))))
  cl <- as.character(cl)
  cd <- cooks.distance(res, cluster=cl); db <- dfbetas(res, cluster=cl)
  cat(sprintf('"%s":{"mu":%s,"se":%s,"rows":[%s],"cook":[%s],"dfbetas":[%s],"ids":[%s]}', name, format(res$beta[1],digits=15), format(res$se,digits=15),
   paste(sprintf('[%s,%s,%s]', shQuote(cl,type="cmd"), format(d$yi,digits=15), format(d$vi,digits=15)), collapse=","),
   paste(format(cd,digits=15),collapse=","), paste(format(db[,1],digits=15),collapse=","), paste(sprintf('"%s"',names(cd)),collapse=",")))
}
d1 <- dat.konstantopoulos2011
d2 <- dat.assink2016
cat("REF{"); cat(f("konstantopoulos2011", d1, d1$district)); cat(","); cat(f("assink2016", d2, d2$study)); cat("}\n")
