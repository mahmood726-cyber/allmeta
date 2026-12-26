# Generates effect-size-converter/tests/fixtures/b8-disjoint-datasets.json (printed as CONV[...] and EVAL[...]).
# Needs metafor, metadat and the unmodified EValue 4.1.4 sources in srcdir (R/utils.R, EValue.R, effect_measures.R from cran/EValue).
# Run in the allmeta webR bundle (metafor 4.8.0, metadat 1.4.0): the harness copies the EValue sources to /ev.
suppressMessages({library(metafor); library(metadat)})
srcdir <- "/ev"   # EValue source copied into webR FS by harness
ev <- new.env(parent=globalenv())
for (f in c("utils.R","EValue.R","effect_measures.R")) {
  p <- file.path(srcdir,f); if (file.exists(p)) sys.source(p, envir=ev)
}
dn <- data(package="metadat")$results[,"Item"]
dn <- dn[order(dn)]
ok <- list()
for (n in dn) {
  d <- tryCatch(get(n, envir=asNamespace("metadat")), error=function(e) NULL)
  if (is.null(d) || !is.data.frame(d)) next
  nm <- names(d)
  if (all(c("ai","bi","ci","di") %in% nm)) { a<-d$ai;b<-d$bi;c<-d$ci;dd<-d$di }
  else if (all(c("ai","n1i","ci","n2i") %in% nm)) { a<-d$ai;b<-d$n1i-d$ai;c<-d$ci;dd<-d$n2i-d$ci }
  else next
  if (!is.numeric(a)||!is.numeric(b)||!is.numeric(c)||!is.numeric(dd)) next
  keep <- is.finite(a)&is.finite(b)&is.finite(c)&is.finite(dd)&a>=0&b>=0&c>=0&dd>=0&(a+b)>0&(c+dd)>0&(a+c)>0&(b+dd)>0
  if (sum(keep) < 2) next
  ok[[n]] <- data.frame(ds=n, ai=a[keep], bi=b[keep], ci=c[keep], di=dd[keep])
}
cat("datasets with 2x2:", length(ok), "\n")
nms <- names(ok); A <- nms[seq(1,length(nms),by=2)]; B <- nms[seq(2,length(nms),by=2)]
cat("A", length(A), "B", length(B), "\n")
j <- function(x) if (is.na(x)||!is.finite(x)) "null" else sprintf("%.17g", x)
# converter set A: escalc measures
meas <- c("OR","RR","RD","PETO","AS","PHI","ZPHI","YUQ","YUY","PBIT","OR2DN","OR2DL")
out <- character()
for (n in A) { d <- ok[[n]]
  for (m in meas) {
    e <- tryCatch(suppressWarnings(escalc(measure=m, ai=ai,bi=bi,ci=ci,di=di,data=d)), error=function(e) NULL)
    if (is.null(e)) next
    for (i in seq_len(nrow(d))) out <- c(out, sprintf('{"ds":"%s","m":"%s","a":%s,"b":%s,"c":%s,"d":%s,"yi":%s,"vi":%s}', n, m, j(d$ai[i]),j(d$bi[i]),j(d$ci[i]),j(d$di[i]), j(e$yi[i]), j(e$vi[i])))
  }
}
writeLines(paste0("CONV[", paste(out, collapse=",\n"), "]"))
# E-value set B
out <- character()
for (n in B) { d <- ok[[n]]
  for (m in c("OR","RR")) {
    e <- tryCatch(suppressWarnings(escalc(measure=m, ai=ai,bi=bi,ci=ci,di=di,data=d, add=1/2, to="only0")), error=function(e) NULL)
    if (is.null(e)) next
    for (i in seq_len(nrow(d))) {
      est <- exp(e$yi[i]); se <- sqrt(e$vi[i]); lo <- exp(e$yi[i]-qnorm(.975)*se); hi <- exp(e$yi[i]+qnorm(.975)*se)
      if (!all(is.finite(c(est,lo,hi)))) next
      for (rare in c(TRUE,FALSE)) {
        r <- tryCatch(suppressMessages(if (m=="RR") ev$evalues.RR(est,lo,hi) else ev$evalues.OR(est,lo,hi,rare=rare)), error=function(e) NULL)
        if (is.null(r)) next
        if (m=="RR" && !rare) next
        out <- c(out, sprintf('{"ds":"%s","m":"%s","rare":%s,"est":%s,"lo":%s,"hi":%s,"ep":%s,"ec":%s}', n, m, tolower(rare), j(est), j(lo), j(hi), j(r[2,1]), j(min(r[2,2:3], na.rm=TRUE))))
      }
    }
  }
}
writeLines(paste0("EVAL[", paste(out, collapse=",\n"), "]"))
cat("VERSIONS", as.character(packageVersion("metafor")), as.character(packageVersion("metadat")), "\n")
