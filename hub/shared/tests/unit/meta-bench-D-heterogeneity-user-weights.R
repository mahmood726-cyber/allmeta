# Reference values for meta-bench-D-heterogeneity-user-weights.test.mjs.
# Register of faults reported for R package meta (9.0-0), rows 16, 21, 22, 23, 25, 26, 118: user-specified weights
# (alignment with the studies when one is excluded or missing, a preset tau, Knapp-Hartung and cluster-robust
# intervals that are really computed). Reference: metafor rma(yi, vi, weights = ) on the analysed studies, and what
# meta 8.3-0 returns for the same requests (block meta83, for the record).
# Run: Rscript meta-bench-D-heterogeneity-user-weights.R > ../fixtures/meta-bench-D-heterogeneity-user-weights.json
# (made with meta 8.3-0 and metafor 4.8-0 on R 4.5.1 in webR; META_BENCH_OUT=<file> writes the file instead of stdout).
suppressMessages(library(metafor)); suppressMessages(library(meta))
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, js, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), vapply(x, js, "")), collapse = ","), "}"))
  }
  f <- function(v) if (is.character(v)) sprintf("\"%s\"", gsub("\"", "\\\\\"", v)) else if (is.logical(v)) ifelse(is.na(v), "null", ifelse(v, "true", "false")) else ifelse(is.na(v) | !is.finite(v), "null", sprintf("%.17g", v))
  if (length(x) == 1) return(f(x))
  paste0("[", paste(f(x), collapse = ","), "]")
}
y<-c(.3,-.2,.5,.1,.45,-.4,.8,.22,.05); se<-c(.2,.3,.15,.25,.1,.35,.28,.2,.18); w<-c(3,1,4,1,5,9,2,6,5); n<-c(50,40,80,60,120,33,45,70,90)
ctl<-list(tol=1e-13,threshold=1e-12,maxiter=10000)
one<-function(keep,method,test,tau2=NULL,scheme="custom"){
  yy<-y[keep]; vv<-se[keep]^2; ww<-if(scheme=="custom") w[keep] else if (scheme=="n") n[keep] else if (scheme=="unit") rep(1,length(yy)) else 1/vv
  args<-list(yi=yy,vi=vv,weights=ww,method=method,test=test); if(!is.null(tau2)) args$tau2<-tau2 else if (method %in% c("REML","ML","PM","SJ")) args$control<-ctl
  r<-do.call(rma,args); rb<-robust(r,cluster=seq_along(yy),adjust=TRUE); p<-predict(r)
  list(method=method,test=test,scheme=scheme,tau2fixed=if(is.null(tau2)) NA else tau2,k=r$k,b=as.numeric(r$beta),se=r$se,lo=r$ci.lb,hi=r$ci.ub,stat=r$zval,p=r$pval,tau2=r$tau2,
       w=as.numeric(weights(r)),rse=rb$se,rlo=rb$ci.lb,rhi=rb$ci.ub,pilo=p$pi.lb,pihi=p$pi.ub)
}
out<-list()
for (kp in list(full=1:9, drop3=c(1,2,4:9), drop1=2:9, drop9=1:8, drop35=c(1,2,4,6:9)))
 for (sc in c("custom","n","unit","iv")) for (m in c("DL","REML","PM")) for (t in c("z","knha")) out[[length(out)+1]]<-c(list(keep=kp),one(kp,m,t,scheme=sc))
for (t2 in c(0,0.01,4)) for (t in c("z","knha")) out[[length(out)+1]]<-c(list(keep=c(1,2,4:9)),one(c(1,2,4:9),"DL",t,tau2=t2))
# what meta 8.3-0 does with the same request (rows 16, 21-23, 25): values kept for the record
d<-data.frame(y=y,se=se,w=w); list2env(d,globalenv())
m1<-metagen(y,se,weights.common=w,exclude=3); m2<-metagen(y,se,weights.common=w,null.effect=.3)
m3a<-metagen(y,se,weights.random=w,tau.preset=.1); m3b<-metagen(y,se,weights.random=w,tau.preset=2)
m4<-metagen(y,se,weights.random=w,method.random.ci="KR"); m5<-metagen(y,se,weights.random=w,method.random.ci="classic")
meta83<-list(row21_len_w_common=length(m1$w.common), row21_w_common=m1$w.common, row16_stat=m2$statistic.common, row16_correct=(m2$TE.common-.3)/m2$seTE.common,
 row23_se_tau01=m3a$seTE.random,row23_se_tau2=m3b$seTE.random,row23_tau_reported=m3b$tau, row25_kr=c(m4$lower.random,m4$upper.random),row25_classic=c(m5$lower.random,m5$upper.random))
json <- js(list(provenance = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), meta = as.character(packageVersion("meta"))),
  data = list(y = y, se = se, w = w, n = n), cases = out, meta83 = meta83))
o <- Sys.getenv("META_BENCH_OUT"); if (nzchar(o)) writeLines(json, o) else cat(json, "\n")
