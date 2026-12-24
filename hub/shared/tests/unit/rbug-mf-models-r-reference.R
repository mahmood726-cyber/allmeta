# Reference for rbug-mf-models-*.test.mjs (metafor 4.8-0 in webR, R 4.5.1): rma.mv fit statistics for the three-level
# model on dat.konstantopoulos2011, and cumul() / leave1out() on the BCG log risk ratios (REML, tight threshold).
# Run: NODE_PATH=/home/user/rh/stub node runfile.js rbug-mf-models-r-reference.R ; the last output line is the JSON.
suppressPackageStartupMessages(library(metafor))
d <- dat.konstantopoulos2011
out <- list(yi=d$yi, vi=d$vi, district=d$district)
for (m in c("ML","REML")) {
  r <- rma.mv(yi, vi, random = ~ 1 | district/school, data=d, method=m, control=list(reltol=1e-12))
  fs <- fitstats(r)
  out[[m]] <- list(ll=fs[1], dev=fs[2], AIC=fs[3], BIC=fs[4], AICc=fs[5], mu=c(r$beta), se=r$se, s2=r$sigma2)
}
# uni REML for cumul/leave1out reference
b <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
r <- rma(yi, vi, data=b, method="REML", control=list(threshold=1e-12, maxiter=10000))
cu <- cumul(r, order=b$year); l1 <- leave1out(r)
out$bcg <- list(yi=b$yi, vi=b$vi, year=b$year, cum=list(est=cu$estimate, se=cu$se, tau2=cu$tau2), loo=list(est=l1$estimate, se=l1$se, tau2=l1$tau2))

dump1 <- function(x) if (is.list(x)) paste0("{", paste0('"', names(x), '":', sapply(x, dump1), collapse=","), "}") else paste0("[", paste(format(unname(x), digits=17), collapse=","), "]")
cat(dump1(out), "\n")
