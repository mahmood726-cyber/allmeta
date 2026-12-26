# Reference for rbug-mf-escalc-backtransform.test.mjs (metafor 4.8-0 in webR, R 4.5.1): transf.ipft.hm, transf.iirft, transf.ztor,
# transf.ilogit, transf.iarcsin. Run: NODE_PATH=/home/user/rh/stub node runfile.js this.R ; the last output line is the .json.
suppressPackageStartupMessages(library(metafor))
ns <- list(c(10,20,30), c(5,5,5,5), c(3,1000), c(2000,2000,2000), c(7), c(12,48,96,500,25), c(1,2,3))
ys <- c(-0.2, 0, 0.01, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, pi/4, 0.9, 1.2, 1.5, pi/2, 1.6, 2)
f <- function(x) paste(sprintf("%.17g", x), collapse=",")
f2 <- function(x) paste(ifelse(is.na(x), "null", sprintf("%.17g", x)), collapse=",")
out <- c()
for (n in ns) {
  v <- sapply(ys, function(y) suppressWarnings(transf.ipft.hm(y, targs=list(ni=n))))
  out <- c(out, sprintf('{"ni":[%s],"hm":%s,"p":[%s]}', f(n), f(1/mean(1/n)), f2(v)))
}
ts <- list(c(100,200), c(12.5,40,3), c(1000), c(0.5,0.7))
ry <- c(-0.1, 0, 0.01, 0.03, 0.05, 0.1, 0.3, 0.8, 2, 10)
ro <- c()
for (t in ts) { hm <- 1/mean(1/t)
  v <- sapply(ry, function(y) suppressWarnings(transf.iirft(y, ti=hm)))
  ro <- c(ro, sprintf('{"ti":[%s],"hm":%s,"rate":[%s]}', f(t), f(hm), f2(v))) }
# single-value transforms
sy <- c(-3,-1,-0.2,0,0.3,1,2.5)
cat(sprintf('{"metafor":"%s","y":[%s],"ipft_hm":[%s],"ry":[%s],"iirft":[%s],"sy":[%s],"ztor":[%s],"ilogit":[%s],"iarcsin":[%s]}\n',
  as.character(packageVersion("metafor")), f(ys), paste(out, collapse=","), f(ry), paste(ro, collapse=","), f(sy),
  f(transf.ztor(sy)), f(transf.ilogit(sy)), f(transf.iarcsin(sy))))
