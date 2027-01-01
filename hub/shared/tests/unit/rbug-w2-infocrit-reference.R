suppressPackageStartupMessages({library(mada); library(metafor)})
j <- function(x) paste0("[", paste(formatC(x, digits=15, format="g"), collapse=","), "]")
out <- c()
for (nm in c("AuditC","Dementia","smoking")) {
  d <- get(data(list=nm, package="mada")); d <- d[,c("TP","FN","FP","TN")]
  for (m in c("reml","ml")) {
    f <- reitsma(d, method=m)
    ll <- logLik(f)
    out <- c(out, sprintf('{"set":"%s","method":"%s","TP":%s,"FN":%s,"FP":%s,"TN":%s,"logLik":%s,"df":%d,"nobs":%s,"AIC":%s,"BIC":%s,"coef":%s,"Psi":%s}',
      nm, m, j(d$TP), j(d$FN), j(d$FP), j(d$TN), j(as.numeric(ll)), attr(ll,"df"), j(attr(ll,"nobs")), j(AIC(f)), j(BIC(f)), j(as.numeric(coef(f))), j(as.numeric(f$Psi))))
  }
}
cat("DTA=[", paste(out, collapse=","), "]\n")
dat <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
f2 <- rma(yi, vi, mods=~ablat+year, data=dat, method="ML", control=list(threshold=1e-12, maxiter=10000))
f1 <- rma(yi, vi, mods=~ablat, data=dat, method="ML", control=list(threshold=1e-12, maxiter=10000))
fi <- rma(yi, vi, mods=~ablat*year, data=dat, method="ML", control=list(threshold=1e-12, maxiter=10000))
fs <- function(f) j(c(fitstats(f)[1:5,1], f$tau2, f$parms))
cat(sprintf('MR={"yi":%s,"vi":%s,"ablat":%s,"year":%s,"full":%s,"reduced":%s,"inter":%s}\n', j(dat$yi), j(dat$vi), j(dat$ablat), j(dat$year), fs(f2), fs(f1), fs(fi)))
