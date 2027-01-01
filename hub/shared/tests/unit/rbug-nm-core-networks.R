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
# Full sampling covariance for independent baseline contrasts in each study.
# This independently checks the engine's default likelihood, which differs from
# netmeta's diagonal-sampling-covariance likelihood for multi-arm studies.
exact_reml <- function(d) {
  blocks <- lapply(split(d, d$studlab), function(g) {
    baseline <- sort(unique(c(as.character(g$treat1), as.character(g$treat2))))[1]
    z <- g[g$treat1 == baseline | g$treat2 == baseline, ]
    flip <- z$treat2 == baseline
    other <- ifelse(flip, as.character(z$treat1), as.character(z$treat2))
    z$TE[flip] <- -z$TE[flip]
    z$treat1 <- baseline; z$treat2 <- other
    V <- diag(z$seTE^2, nrow(z))
    if (nrow(z) > 1) for (i in 2:nrow(z)) for (j in 1:(i - 1)) {
      between <- g[(g$treat1 == other[i] & g$treat2 == other[j]) |
                   (g$treat2 == other[i] & g$treat1 == other[j]), ]
      stopifnot(nrow(between) == 1)
      V[i,j] <- V[j,i] <- (z$seTE[i]^2 + z$seTE[j]^2 - between$seTE^2) / 2
    }
    list(data=z, V=V)
  })
  z <- do.call(rbind, lapply(blocks, `[[`, "data"))
  V <- as.matrix(Matrix::bdiag(lapply(blocks, `[[`, "V")))
  trts <- sort(unique(c(as.character(z$treat1), as.character(z$treat2))))
  X <- sapply(trts[-1], function(t) as.numeric(z$treat1 == t) - as.numeric(z$treat2 == t))
  z$comparison <- seq_len(nrow(z))
  f <- metafor::rma.mv(TE, V, mods=X, intercept=FALSE,
    random=~comparison | studlab, rho=0.5, data=z, method="REML",
    control=list(rel.tol=1e-10))
  unname(f$tau2)
}
add <- function(id, d, sm) { d <- as.data.frame(d)[, c("studlab","treat1","treat2","TE","seTE")]; d$studlab <- as.character(d$studlab)
  out[[id]] <<- list(sm=sm, data=list(studlab=V(d$studlab), treat1=V(as.character(d$treat1)), treat2=V(as.character(d$treat2)), TE=V(d$TE), seTE=V(d$seTE)),
    fits=list(fit(d,"DL",sm), fit(d,"REML",sm), fit(d,"ML",sm))) }
data(Senn2013); add("senn", Senn2013, "MD")
set.seed(11); tr <- c("A","B","C","D"); risk <- c(A=.0100,B=.0114,C=.0090,D=.0125)
des <- list(c("A","B"),c("A","B"),c("A","C"),c("A","C"),c("B","C"),c("A","D"),c("B","D"),c("C","D"),c("A","B","C"),c("A","C","D"),c("A","B"),c("B","D"))
rows <- do.call(rbind, lapply(seq_along(des), function(i) { t <- des[[i]]; n <- round(runif(length(t), 90000, 110000)); pr <- risk[t] + rnorm(1, 0, .0004)
  data.frame(study=paste0("S", i), t=t, n=n, e=rbinom(length(t), n, pr)) }))
p2 <- pairwise(treat=t, event=e, n=n, studlab=study, data=rows, sm="RD")
cat("RD SE range:", range(p2$seTE), "\n", file=stderr())
add("rd100k", p2, "RD")
# A synthetic binary network, including two three-arm trials.
p3 <- pairwise(treat=t, event=e, n=n, studlab=study, data=rows, sm="OR")
# Inflate the synthetic contrasts while preserving within-study contrast sums,
# so the likelihood comparison exercises positive heterogeneity.
p3$TE <- p3$TE * 6
add("simulated", p3, "OR")
out$simulated$exactREML <- exact_reml(p3)
# single design / star / two treatments / k=1 per comparison
add("star", data.frame(studlab=paste0("s",1:6), treat1=c("B","C","D","B","C","D"), treat2="A", TE=c(.2,.5,-.1,.35,.4,.1), seTE=c(.1,.2,.15,.12,.25,.2)), "MD")
add("two", data.frame(studlab=paste0("s",1:5), treat1="B", treat2="A", TE=c(.2,.5,-.1,.35,.4), seTE=c(.1,.2,.15,.12,.25)), "MD")
add("k1tri", data.frame(studlab=paste0("s",1:3), treat1=c("A","A","B"), treat2=c("B","C","C"), TE=c(.2,.5,.1), seTE=c(.1,.2,.15)), "MD")
writeLines(js(out), "hub/shared/tests/unit/rbug-nm-core-networks.json")
cat("done\n")
