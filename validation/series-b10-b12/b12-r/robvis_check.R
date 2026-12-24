# Runs robvis 0.3.1 (sources from /host/cran/robvis/R) on the four-trial B12-7 ratings.
.libPaths(c("/host/rlib", .libPaths()))
suppressMessages({library(ggplot2); library(tidyr); library(scales)})
for (f in c("rob_traffic_light.R","rob_summary.R")) source(file.path("/host/cran/robvis/R", f))
d <- data.frame(Study=c("A","B","C","D"),
  D1=c("Low","Low","High","Low"), D2=c("Low","Some concerns","Some concerns","Low"),
  D3=c("Low","Low","Low","Some concerns"), D4=c("Low","Low","Low","Low"),
  D5=c("Low","Low","Some concerns","Low"), Overall=c("Some concerns","Some concerns","High","Some concerns"),
  Weight=c(1,1,1,1), stringsAsFactors=FALSE)
p <- rob_traffic_light(d[,1:7], tool="ROB2", quiet=FALSE)
b <- ggplot_build(p)
sc <- p$scales$get_scales("colour"); sh <- p$scales$get_scales("shape")

cat("colour values:\n"); print(environment(sc$palette)$values)
cat("shape values:\n"); print(environment(sh$palette)$values)
cat("labels:\n"); print(sc$labels)
dat <- p$data; print(dat[order(dat$Study, dat$domain),c("Study","domain","judgement")])
# summary bar
s <- rob_summary(d, tool="ROB2", overall=TRUE, weighted=TRUE, quiet=FALSE)
bs <- ggplot_build(s)$data[[1]]
print(bs[,c("x","fill","ymin","ymax")])
s2 <- rob_summary(d, tool="ROB2", overall=TRUE, weighted=FALSE, quiet=FALSE)
print(ggplot_build(s2)$data[[1]][,c("x","fill","ymin","ymax")])
rd <- s$data; print(table(rd$domain, rd$judgement))
