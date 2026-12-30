# Generates nma-design-inconsistency-r-validation.json from netmeta's own example data sets.
`%||%` <- function(a,b) if (is.null(a)) b else a
suppressMessages({library(netmeta); library(meta); library(jsonlite)})
get_pw <- function(nm) {
  switch(nm,
   Senn2013 = { data(Senn2013); list(pw=Senn2013, sm="MD") },
   smokingcessation = { data(smokingcessation); list(pw=pairwise(list(treat1,treat2,treat3), event=list(event1,event2,event3), n=list(n1,n2,n3), data=smokingcessation, sm="OR"), sm="OR") },
   Woods2010 = { data(Woods2010); list(pw=pairwise(treat=treatment, event=r, n=N, studlab=author, data=Woods2010, sm="OR"), sm="OR") },
   Baker2009 = { data(Baker2009); list(pw=pairwise(treat=treatment, event=exac, n=total, studlab=study, data=Baker2009, sm="OR"), sm="OR") },
   Dong2013 = { data(Dong2013); list(pw=pairwise(treat=treatment, event=death, n=randomized, studlab=id, data=Dong2013, sm="OR"), sm="OR") },
   Stowe2010 = { data(Stowe2010); list(pw=pairwise(list(t1,t2,t3), mean=list(y1,y2,y3), sd=list(sd1,sd2,sd3), n=list(n1,n2,n3), studlab=study, data=Stowe2010, sm="MD"), sm="MD") },
   Franchini2012 = { data(Franchini2012); list(pw=pairwise(list(Treatment1,Treatment2,Treatment3), mean=list(y1,y2,y3), sd=list(sd1,sd2,sd3), n=list(n1,n2,n3), studlab=Study, data=Franchini2012, sm="MD"), sm="MD") })
}
sets <- c("Senn2013","smokingcessation","Woods2010","Baker2009","Dong2013","Stowe2010","Franchini2012")
res <- lapply(sets, function(s) {
  g <- get_pw(s); pw <- g$pw
  pw <- pw[!is.na(pw$TE) & !is.na(pw$seTE), ]
  # keep only studies whose full set of pairwise contrasts is present (multi-arm studies with a missing arm are dropped)
  keep <- sapply(split(seq_len(nrow(pw)), pw$studlab), function(ix) { k <- length(unique(c(pw$treat1[ix], pw$treat2[ix]))); length(ix) == k*(k-1)/2 })
  pw <- pw[pw$studlab %in% names(keep)[keep], ]
  nm <- suppressWarnings(netmeta(TE, seTE, treat1, treat2, studlab, data=pw, sm=g$sm, common=TRUE, random=TRUE, details.chkmultiarm=FALSE))
  d <- suppressWarnings(decomp.design(nm))
  ns <- suppressWarnings(netsplit(nm, common=TRUE, random=TRUE))
  list(name=s, sm=g$sm,
       data=list(studlab=as.character(pw$studlab), treat1=as.character(pw$treat1), treat2=as.character(pw$treat2), TE=pw$TE, seTE=pw$seTE),
       nm=list(tau2=nm$tau^2, Q=nm$Q, dfQ=nm$df.Q, n=nm$n, k=nm$k, m=nm$m, trts=nm$trts),
       decomp=list(Q=as.list(as.data.frame(d$Q.decomp)), rows=rownames(d$Q.decomp), Qinc_random=as.list(as.data.frame(d$Q.inc.random)), tau_within=d$Q.inc.random$tau.within,
                   het=list(design=as.character(d$Q.het.design$design), Q=d$Q.het.design$Q, df=d$Q.het.design$df),
                   detach=list(design=names(d$Q.inc.detach$Q.inc.detach %||% NULL))),
       detach=if (!is.null(d$Q.inc.detach)) as.list(as.data.frame(d$Q.inc.detach)) else NULL,
       netsplit=list(comparison=ns$comparison, direct=ns$direct.common$TE, directSE=ns$direct.common$seTE, indirect=ns$indirect.common$TE, indirectSE=ns$indirect.common$seTE, diff=ns$compare.common$TE, diffSE=ns$compare.common$seTE, p=ns$compare.common$p,
                     directR=ns$direct.random$TE, directSER=ns$direct.random$seTE, indirectR=ns$indirect.random$TE, indirectSER=ns$indirect.random$seTE, diffR=ns$compare.random$TE, pR=ns$compare.random$p))
})
`%||%` <- function(a,b) if (is.null(a)) b else a
write(toJSON(list(meta=list(R=R.version.string, netmeta=as.character(packageVersion("netmeta")), meta=as.character(packageVersion("meta"))), sets=res), digits=NA, auto_unbox=TRUE, null="null", na="null"), "nma-design-inconsistency-r-validation.json")
cat("done\n")
