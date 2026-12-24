source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R"); suppressPackageStartupMessages(library(metafor))
sets <- readRDS(file.path(BENCH,"results","optima_datasets.rds"))
for (nm in c("sim10","sim23","sim37","sim44","sim51","sim79","sim98","sim138","sim144")) {
  d <- sets[[nm]]; f <- suppressWarnings(reitsma(d, method="reml")); P <- f$Psi; k <- nrow(d)
  D <- rs_data <- NULL
  TP<-d$TP;FN<-d$FN;FP<-d$FP;TN<-d$TN; if (any(c(TP,FN,FP,TN)==0)) {TP<-TP+.5;FN<-FN+.5;FP<-FP+.5;TN<-TN+.5}
  y <- c(qlogis(TP/(TP+FN)), qlogis(FP/(FP+TN))); v <- c(1/TP+1/FN, 1/FP+1/TN)
  dat <- data.frame(o=factor(rep(c("a","b"),each=k)), s=rep(1:k,2), y=y, v=v)
  fr <- tryCatch(rma.mv(y, V=v, mods=~0+o, random=~0+o|s, struct="UN", data=dat, method="REML"), error=function(e) NULL)
  rho <- P[1,2]/sqrt(P[1,1]*P[2,2])
  fx <- tryCatch(rma.mv(y, V=v, mods=~0+o, random=~0+o|s, struct="UN", data=dat, method="REML", tau2=c(P[1,1],P[2,2]), rho=rho), error=function(e) NULL)
  cat(nm, "k", k, "metafor free ll", if(!is.null(fr)) round(as.numeric(logLik(fr)),5) else NA, " metafor at mada params", if(!is.null(fx)) round(as.numeric(logLik(fx)),5) else NA,
      " diff", if(!is.null(fr)&&!is.null(fx)) signif(as.numeric(logLik(fr))-as.numeric(logLik(fx)),3) else NA, " mada rho", round(rho,4), " metafor rho", if(!is.null(fr)) round(fr$rho,4) else NA, "\n")
}
