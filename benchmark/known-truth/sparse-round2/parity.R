stopifnot(requireNamespace("metafor"), requireNamespace("meta"), requireNamespace("jsonlite"))
sets <- jsonlite::fromJSON(paste(readLines(file("stdin"), warn=FALSE), collapse="\n"), simplifyVector=FALSE)
fits <- lapply(sets, function(s) {
  x <- do.call(rbind, lapply(s, as.data.frame))
  f <- metafor::rma.mh(measure="OR", ai=e1, n1i=n1, ci=e0, n2i=n0, data=x)
  R <- with(x, e1 * (n0-e0)/(n1+n0)); S <- with(x, e0 * (n1-e1)/(n1+n0))
  keep <- R != 0 | S != 0; R <- R[keep]; S <- S[keep]; k <- length(R)
  loo <- vapply(seq_len(k), function(i) log(sum(R[-i])/sum(S[-i])), numeric(1))
  half <- qt(.975, k-1) * sqrt((k-1)/k * sum((loo-mean(loo))^2))
  est <- as.numeric(f$b)
  list(est=est, lo=est-half, hi=est+half)
})
cat(jsonlite::toJSON(list(fits=fits, versions=list(R=R.version.string,
  metafor=as.character(packageVersion("metafor")), meta=as.character(packageVersion("meta")))),
  auto_unbox=TRUE, digits=17))
