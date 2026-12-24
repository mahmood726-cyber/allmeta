d <- "F:/claude-temp/dtabench/repo/_dtabench/results/"
x <- do.call(rbind, lapply(c("mada","bamdit","diagmeta"), function(p) read.csv(paste0(d,"register_repro_",p,".csv"), stringsAsFactors=FALSE)))
write.csv(x, paste0(d,"register_repro.csv"), row.names=FALSE)
cat("rows", nrow(x), "\n"); print(table(x$package, x$status))
