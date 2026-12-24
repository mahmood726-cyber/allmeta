suppressPackageStartupMessages({library(netmeta)})
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (is.null(names(x))) return(paste0("[", paste(sapply(x, js), collapse=","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), sapply(x, js)), collapse=","), "}")) }
  if (is.matrix(x)) return(paste0("[", paste(apply(x, 1, function(r) js(as.vector(r))), collapse=","), "]"))
  if (is.character(x) || is.factor(x)) { v <- sprintf("\"%s\"", gsub("\"", "\\\\\"", as.character(x))) }
  else if (is.logical(x)) v <- ifelse(is.na(x), "null", ifelse(x, "true", "false"))
  else v <- ifelse(is.finite(x), sprintf("%.17g", x), "null")
  if (length(x) == 1 && is.null(attr(x, "vec"))) v else paste0("[", paste(v, collapse=","), "]")
}
V <- function(x) { attr(x, "vec") <- TRUE; x }
fit <- function(d, method.tau="DL", sm="MD") {
  n <- netmeta(TE, seTE, treat1, treat2, studlab, data=d, method.tau=method.tau, sm=sm, warn=FALSE)
  ns <- netsplit(n)
  dd <- decomp.design(n)
  r1 <- netrank(n, small.values="desirable"); r2 <- netrank(n, small.values="undesirable")
  list(method=method.tau, trts=V(n$trts), TEc=n$TE.common, sec=n$seTE.common, TEr=n$TE.random, ser=n$seTE.random,
       tau2=n$tau2, Q=n$Q, df=n$df.Q, pQ=n$pval.Q, I2=n$I2, Qhet=n$Q.heterogeneity, dfhet=n$df.Q.heterogeneity,
       Qinc=n$Q.inconsistency, dfinc=n$df.Q.inconsistency,
       psc_des=V(unname(r1$ranking.common)), psr_des=V(unname(r1$ranking.random)), psc_und=V(unname(r2$ranking.common)), psr_und=V(unname(r2$ranking.random)),
       split=list(comp=V(ns$comparison), k=V(ns$k), dirc=V(ns$direct.common$TE), dircse=V(ns$direct.common$seTE), indc=V(ns$indirect.common$TE), indcse=V(ns$indirect.common$seTE),
                  dirr=V(ns$direct.random$TE), dirrse=V(ns$direct.random$seTE), indr=V(ns$indirect.random$TE), indrse=V(ns$indirect.random$seTE),
                  pc=V(ns$compare.common$p), pr=V(ns$compare.random$p)),
       Qdesign=dd$Q.decomp$Q[3], dfdesign=dd$Q.decomp$df[3], Qwithin=dd$Q.decomp$Q[2], dfwithin=dd$Q.decomp$df[2],
       Qinc_re=dd$Q.inc.random$Q, tau_within=dd$tau.within)
}
out <- list()
add <- function(id, d, sm) { d <- as.data.frame(d)[, c("studlab","treat1","treat2","TE","seTE")]; d$studlab <- as.character(d$studlab)
  out[[id]] <<- list(sm=sm, data=list(studlab=V(d$studlab), treat1=V(as.character(d$treat1)), treat2=V(as.character(d$treat2)), TE=V(d$TE), seTE=V(d$seTE)),
    fits=list(fit(d,"DL",sm), fit(d,"REML",sm), fit(d,"ML",sm))) }
data(Senn2013); add("senn", Senn2013, "MD")
data(smokingcessation)
p <- pairwise(list(treat1,treat2,treat3), event=list(event1,event2,event3), n=list(n1,n2,n3), data=smokingcessation, sm="OR")
add("smoking", p, "OR")
set.seed(11); tr <- c("A","B","C","D"); risk <- c(A=.0100,B=.0114,C=.0090,D=.0125)
des <- list(c("A","B"),c("A","B"),c("A","C"),c("A","C"),c("B","C"),c("A","D"),c("B","D"),c("C","D"),c("A","B","C"),c("A","C","D"),c("A","B"),c("B","D"))
rows <- do.call(rbind, lapply(seq_along(des), function(i) { t <- des[[i]]; n <- round(runif(length(t), 90000, 110000)); pr <- risk[t] + rnorm(1, 0, .0004)
  data.frame(study=paste0("S", i), t=t, n=n, e=rbinom(length(t), n, pr)) }))
p2 <- pairwise(treat=t, event=e, n=n, studlab=study, data=rows, sm="RD")
cat("RD SE range:", range(p2$seTE), "\n", file=stderr())
add("rd100k", p2, "RD")
# single design / star / two treatments / k=1 per comparison
add("star", data.frame(studlab=paste0("s",1:6), treat1=c("B","C","D","B","C","D"), treat2="A", TE=c(.2,.5,-.1,.35,.4,.1), seTE=c(.1,.2,.15,.12,.25,.2)), "MD")
add("two", data.frame(studlab=paste0("s",1:5), treat1="B", treat2="A", TE=c(.2,.5,-.1,.35,.4), seTE=c(.1,.2,.15,.12,.25)), "MD")
add("k1tri", data.frame(studlab=paste0("s",1:3), treat1=c("A","A","B"), treat2=c("B","C","C"), TE=c(.2,.5,.1), seTE=c(.1,.2,.15)), "MD")
writeLines(js(out), "rbug-nm-core-networks.json")
cat("done\n")
