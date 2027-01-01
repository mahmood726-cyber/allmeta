# pc2 cross-check (R side, real data): Rscript pc2_real_r.R  -> r_out.json, then node pc2_compare.cjs r_out.json
suppressMessages({library(metaumbrella);library(metafor);library(jsonlite)})
sf <- function(x) as.numeric(x)
build <- function(d, name, usable_only) {
  d$id <- paste(trimws(d$author), d$year)
  if (usable_only) { d <- d[!is.na(d$value) & d$measure=="OR" & !is.na(d$ci_lo) & !is.na(d$ci_up) & d$value>0 & d$ci_lo>0 & d$ci_up>0,] }
  d <- d[!duplicated(d[,c("meta_review","id")]),]   # one citation per (review, study)
  revs <- sort(unique(d$meta_review)); ids <- sort(unique(d$id))
  m <- sapply(revs, function(r) as.integer(ids %in% d$id[d$meta_review==r])); if(!is.matrix(m)) m<-matrix(m,ncol=length(revs))
  keep <- colSums(m)>0; m<-m[,keep,drop=FALSE]; revs<-revs[keep]
  N<-sum(m); r<-nrow(m); cc<-ncol(m)
  cca <- if (cc>1 && r*cc-r>0) (N-r)/(r*cc-r) else NA
  out <- list(name=name, N=N, r=r, c=cc, cca=cca, reviews=lapply(seq_along(revs), function(j) list(label=revs[j], study_ids=I(ids[m[,j]==1]))))
  # pairwise shared counts via crossprod
  out$shared <- crossprod(m)
  if (usable_only) {
    d$y <- log(d$value); d$se <- (log(d$ci_up)-log(d$ci_lo))/(2*qnorm(.975))
    # effect per unique study: first occurrence
    first <- d[!duplicated(d$id),]; out$effects <- setNames(lapply(seq_len(nrow(first)), function(i) list(y=first$y[i], se=first$se[i])), first$id)
    # per-review IV pool (FE), then naive and GLS exact, all in R
    est<-numeric(cc); se<-numeric(cc); W<-numeric(cc)
    w_k <- setNames(1/first$se^2, first$id)
    for (j in seq_len(cc)) { sid <- ids[m[,j]==1]; yy<-sapply(out$effects[sid],`[[`,"y"); ss<-sapply(out$effects[sid],`[[`,"se"); f<-rma(yy,sei=ss,method="FE"); est[j]<-sf(f$beta); se[j]<-f$se; W[j]<-sum(1/ss^2)}
    S <- matrix(0,cc,cc); for(i in 1:cc) for(j in 1:cc){ if(i==j) S[i,j]<-se[i]^2 else { sh<-ids[m[,i]==1 & m[,j]==1]; S[i,j]<-sum(w_k[sh])/(W[i]*W[j]) } }
    if (cc>=2) {
      nv <- rma(est, sei=se, method="FE"); out$naive<-c(sf(nv$beta),nv$se)
      Si<-solve(S); one<-rep(1,cc); v<-1/sum(Si); out$gls<-c(sum(Si%*%est)*v, sqrt(v))
    }
    uq <- rma(first$y, sei=first$se, method="FE"); out$unique<-c(sf(uq$beta),uq$se)
    out$revEst <- list(est=est,se=se)
  }
  out
}
res <- list()
d <- df.radua2019
for (f in sort(unique(d$factor))) {
  res[[length(res)+1]] <- build(d[d$factor==f,], paste0("radua2019/",f,"/ALL-rows"), FALSE)
  b <- tryCatch(build(d[d$factor==f,], paste0("radua2019/",f,"/OR-with-effects"), TRUE), error=function(e) NULL)
  if(!is.null(b)) res[[length(res)+1]] <- b
}
# df.OR.multi: 8 reviews, 8 factors; each factor has its own review
for (nm in c("df.OR.multi")) { x<-get(nm); res[[length(res)+1]] <- build(x, "df.OR.multi/all-reviews", FALSE) }
cat(toJSON(res, auto_unbox=TRUE, digits=NA, na="null"), file="r_out.json")
cat("R", R.version.string, "metafor", as.character(packageVersion("metafor")), "metaumbrella", as.character(packageVersion("metaumbrella")),"\n")
