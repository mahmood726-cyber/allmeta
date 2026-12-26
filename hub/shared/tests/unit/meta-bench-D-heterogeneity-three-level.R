# Reference values for meta-bench-D-heterogeneity-three-level.test.mjs.
# Register of faults reported for R package meta (9.0-0), rows 15, 24, 28, 37, 68, 69, 102: three-level models
# (a study left out or missing in the only repeated cluster, null value, Kenward-Roger label, preset tau).
# Reference: metafor rma.mv(yi, vi, random = ~ 1 | cluster / row) on the analysed rows; block meta83 keeps what
# meta 8.3-0 returns for the registered requests.
# Run: Rscript meta-bench-D-heterogeneity-three-level.R > ../fixtures/meta-bench-D-heterogeneity-three-level.json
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
y<-c(.3,-.2,.5,.1,.45,-.4,.8,.22,.05); se<-c(.2,.3,.15,.25,.1,.35,.28,.2,.18); cl<-c(1,1,2,3,3,4,5,6,6)
fit<-function(yy,ss,cc){ d<-data.frame(yi=yy,vi=ss^2,cl=cc,id=seq_along(yy)); r<-rma.mv(yi,vi,random=~1|cl/id,data=d,control=list(reltol=1e-14)); p<-predict(r)
  list(y=yy,se=ss,cl=cc,mu=as.numeric(r$beta),semu=r$se,lo=r$ci.lb,hi=r$ci.ub,s2b=r$sigma2[1],s2w=r$sigma2[2],pilo=p$pi.lb,pihi=p$pi.ub,QE=r$QE,QEp=r$QEp,ll=as.numeric(logLik(r)))}
set.seed(20261224)
cases<-list(register=fit(y,se,cl), rev=fit(rev(y),rev(se),rev(cl)), drop5=fit(y[-5],se[-5],cl[-5]), drop2=fit(y[-2],se[-2],cl[-2]), dropmissing_all_single=fit(y[c(1,3,4,6,7)],se[c(1,3,4,6,7)],c(1,2,3,4,5)),
  only_rep_excl=fit(c(.3,.5,.1,.45,-.4),c(.2,.15,.25,.1,.35),c(1,2,3,4,5)))
for (i in 1:25) { J<-sample(3:8,1); nj<-sample(1:4,J,replace=TRUE); if (i%%5==0) nj[]<-1; if (i%%5==1) {nj[]<-1; nj[1]<-2}
  cc<-rep(seq_len(J),nj); k<-length(cc); if (k<3) next; ss<-runif(k,.05,.5); yy<-round(rnorm(J,0,.3)[cc]+rnorm(k,0,.15)+rnorm(k,0,ss),4); ss<-round(ss,4)
  cases[[paste0("rand",i)]]<-tryCatch(fit(yy,ss,cc),error=function(e) NULL) }
list2env(data.frame(y=y,se=se,cl=cl),globalenv())
m0<-metagen(y,se,cluster=cl); m3<-metagen(y,se,cluster=cl,null.effect=.3)
kr<-metagen(y,se,cluster=cl,method.random.ci="KR"); cls<-metagen(y,se,cluster=cl,method.random.ci="classic")
tp1<-metagen(y,se,cluster=cl,tau.preset=.1); tp2<-metagen(y,se,cluster=cl,tau.preset=2)
crash<-tryCatch({metagen(c(.3,NA,.5,.1,.45,-.4),c(.2,.3,.15,.25,.1,.35),cluster=c(1,1,2,3,4,5)); "no error"},error=function(e) conditionMessage(e))
crash2<-tryCatch({metagen(c(.3,.2,.5,.1,.45,-.4),c(.2,.3,.15,.25,.1,.35),cluster=c(1,1,2,3,4,5),exclude=2); "no error"},error=function(e) conditionMessage(e))
meta83<-list(row15_p_null0=m0$pval.random,row15_p_null03=m3$pval.random,row15_stat0=m0$statistic.random,row15_stat03=m3$statistic.random,row15_correct_z=(m3$TE.random-.3)/m3$seTE.random,
  row24_kr=c(kr$lower.random,kr$upper.random,kr$pval.random),row24_classic=c(cls$lower.random,cls$upper.random,cls$pval.random),row102_se=c(tp1$seTE.random,tp2$seTE.random),row69_missing=crash,row68_exclude=crash2)
json <- js(list(provenance = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), meta = as.character(packageVersion("meta")), seed = 20261224),
  cases = cases[!vapply(cases, is.null, TRUE)], meta83 = meta83))
o <- Sys.getenv("META_BENCH_OUT"); if (nzchar(o)) writeLines(json, o) else cat(json, "\n")
