source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R"); suppressPackageStartupMessages(library(jsonlite)); library(metafor)
j <- read_json(file.path(BENCH,"results","refs_for_allmeta.json")); s <- j$datasets$sim01
d <- data.frame(TP=unlist(s$TP),FN=unlist(s$FN),FP=unlist(s$FP),TN=unlist(s$TN)); print(d)
f <- reitsma(d, method="ml"); print(coef(f)); print(f$Psi); print(logLik(f)); print(f$data)
cd <- d + 0.5; y <- c(qlogis(cd$TP/(cd$TP+cd$FN)), qlogis(cd$FP/(cd$FP+cd$TN))); v <- c(1/cd$TP+1/cd$FN, 1/cd$FP+1/cd$TN); k <- 4
dat <- data.frame(o=factor(rep(c("a","b"),each=k)), s=rep(1:k,2))
fr <- rma.mv(y, V=v, mods=~0+o, random=~0+o|s, struct="UN", data=dat, method="ML"); print(coef(fr)); print(c(tau2=fr$tau2, rho=fr$rho)); cat("metafor ML ll", as.numeric(logLik(fr)), "\n")
Pm <- f$Psi; fx <- rma.mv(y, V=v, mods=~0+o, random=~0+o|s, struct="UN", data=dat, method="ML", tau2=diag(Pm), rho=Pm[1,2]/sqrt(prod(diag(Pm)))); cat("metafor ML ll at mada's Psi:", as.numeric(logLik(fx)), " coef", coef(fx), "\n")
