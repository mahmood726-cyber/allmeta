# Reference values for meta-bench-D-heterogeneity-kenward-roger.test.mjs.
# Register of faults reported for R package meta (9.0-0), rows 24, 25, 125: a Kenward-Roger interval that is reported
# must be the one computed, with its degrees of freedom unrounded. For the ordinary (two-level) random-effects model
# meta 8.3-0 computes Kenward-Roger correctly; that is the reference here for the page's KR interval.
# Run: Rscript meta-bench-D-heterogeneity-kenward-roger.R > ../fixtures/meta-bench-D-heterogeneity-kenward-roger.json
# (made with meta 8.3-0 and metafor 4.8-0 on R 4.5.1 in webR; META_BENCH_OUT=<file> writes the file instead of stdout).
suppressMessages(library(meta))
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
y<-c(.3,-.2,.5,.1,.45,-.4,.8,.22,.05); se<-c(.2,.3,.15,.25,.1,.35,.28,.2,.18)
set.seed(7); out<-list()
one<-function(y,se){ ctl<-list(threshold=1e-12,tol=1e-12,maxiter=10000)
 a<-metagen(y,se,method.tau="REML",method.random.ci="KR",prediction=TRUE,method.predict="KR",control=ctl)
 h<-metagen(y,se,method.tau="REML",method.random.ci="HK",prediction=TRUE,method.predict="HK",control=ctl)
 cl<-metagen(y,se,method.tau="REML",method.random.ci="classic",prediction=TRUE,method.predict="V",control=ctl)
 list(y=y,se=se,tau2=a$tau2,mu=a$TE.random,kr=c(a$lower.random,a$upper.random,a$df.random,a$seTE.kero),krpi=c(a$lower.predict,a$upper.predict),hk=c(h$lower.random,h$upper.random),hkpi=c(h$lower.predict,h$upper.predict),classic=c(cl$lower.random,cl$upper.random)) }
out[[1]]<-one(y,se); out[[2]]<-one(y[-5],se[-5])
for(i in 1:20){k<-sample(3:12,1); s<-round(runif(k,.05,.6),3); yy<-round(rnorm(k,.2,.25)+rnorm(k,0,s),3); out[[length(out)+1]]<-one(yy,s)}
json <- js(list(provenance = list(R = R.version.string, meta = as.character(packageVersion("meta")), seed = 7), cases = out))
o <- Sys.getenv("META_BENCH_OUT"); if (nzchar(o)) writeLines(json, o) else cat(json, "\n")
