suppressMessages({library(ggplot2); library(tidyr); library(scales)})
for (f in c("rob_traffic_light.R","rob_summary.R")) source(file.path("/rv", f))
# ROBINS-I: the two trials of the page test (first letters of the words)
d <- data.frame(Study=c("A","B"), D1=c("Low","l"), D2=c("Moderate","m"), D3=c("Serious","s"), D4=c("Critical","c"),
  D5=c("Low","l"), D6=c("Moderate","m"), D7=c("Serious","s"), Overall=c("Critical","c"), Weight=c(1,1), stringsAsFactors=FALSE)
for (pal in c("cochrane","colourblind")) {
  p <- rob_traffic_light(d[,1:9], tool="ROBINS-I", colour=pal)
  b <- ggplot_build(p)
  sc <- p$scales$get_scales("colour"); sh <- p$scales$get_scales("shape")
  cat("ROBINS-I", pal, "colour:", paste(names(sc$palette(4)), sc$palette(4), sep="=", collapse=" "), "\n")
  dat <- p$data; dat <- dat[order(dat$Study, dat$domain),]
  cat("judgements A:", paste(dat$judgement[dat$Study=="A"], collapse=""), " B:", paste(dat$judgement[dat$Study=="B"], collapse=""), "\n")
  s <- rob_summary(d, tool="ROBINS-I", overall=TRUE, weighted=FALSE, colour=pal)
  print(ggplot_build(s)$data[[1]][,c("x","fill","ymin","ymax")])
}
for (f in c("rob_traffic_light.R")) cat(grep("scale_shape_manual|c = 33", readLines(file.path("/rv",f)), value=TRUE)[1:3], sep="\n")
r <- data.frame(Study="A", D1="Low risk", D2="Some concerns", D3="High risk of bias", D4="low", D5="low", Overall="high")
for (pal in c("cochrane","colourblind")) { p <- rob_traffic_light(r, tool="ROB2", colour=pal); v <- p$scales$get_scales("colour")$palette(3)
  cat("ROB2", pal, paste(v, collapse=" "), "| letters read:", paste(p$data$judgement, collapse=""), "\n") }
