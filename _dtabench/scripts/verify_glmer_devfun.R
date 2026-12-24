source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R"); suppressPackageStartupMessages(library(lme4))
source(file.path(BENCH,"scripts","lik_tools.R"))
sets <- readRDS(file.path(BENCH,"results","optima_datasets.rds"))
r <- read.csv(file.path(BENCH,"results","optima_results.csv"))
res <- NULL
for (nm in c("sim7","sim121","sim127","sim135","sim104","sim11","sim30","sim33")) {
  d <- sets[[nm]]; k <- nrow(d)
  long <- data.frame(study=factor(rep(1:k,2)), y=c(d$TP,d$TN), n=c(d$TP+d$FN,d$FP+d$TN), se=rep(c(1,0),each=k), sp=rep(c(0,1),each=k))
  df <- glmer(cbind(y,n-y) ~ 0+se+sp+(0+se+sp|study), data=long, family=binomial, nAGQ=1, devFunOnly=TRUE)
  ld <- laplace_direct(d, 20, 7); p <- ld$par   # mu_se, mu_sp, log sd1, log sd2, atanh rho
  S <- matrix(c(exp(2*p[3]), tanh(p[5])*exp(p[3]+p[4]), tanh(p[5])*exp(p[3]+p[4]), exp(2*p[4])),2); L <- t(chol(S))
  th <- c(L[1,1], L[2,1], L[2,2]); dv <- df(c(th, p[1], p[2]))
  g <- r[r$set==nm & r$model=="glmer",]
  res <- rbind(res, data.frame(set=nm, glmer_logLik=g$pkg_logLik, glmer_devfun_at_direct_par=-dv/2, my_laplace_at_direct_par=ld$ll, sd_se=exp(p[3]), sd_sp=exp(p[4]), rho=tanh(p[5])))
}
print(res, digits=6)
write.csv(res, file.path(BENCH,"results","glmer_direct_check.csv"), row.names=FALSE)
