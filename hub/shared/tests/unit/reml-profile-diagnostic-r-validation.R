# Generates reml-profile-diagnostic-r-validation.json: metafor REML profile log-likelihoods on a tau2 grid.
# Run: Rscript reml-profile-diagnostic-r-validation.R   (metafor 5.2.1, R 4.6.0 when the fixture was written)
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
sets <- list()
b <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
sets$bcg <- list(yi=b$yi, vi=b$vi)
n <- escalc(measure="SMD", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=dat.normand1999)
sets$normand1999 <- list(yi=n$yi, vi=n$vi)
sets$hackshaw1998 <- list(yi=dat.hackshaw1998$yi, vi=dat.hackshaw1998$vi)
sets$raudenbush1985 <- list(yi=dat.raudenbush1985$yi, vi=dat.raudenbush1985$vi)
sets$sparse_k3 <- list(yi=c(0.10,0.90,0.40), vi=c(0.05,0.02,0.30))
sets$sparse_k4_homog <- list(yi=c(0.20,0.25,0.18,0.22), vi=c(0.04,0.05,0.03,0.06))
# search for a small-k set whose REML profile has two local maxima (rare); deterministic seed
local_max <- function(ll, tol=1e-3){ n<-length(ll); idx<-which(c(FALSE, ll[-1]>ll[-n]) & c(ll[-n]>=ll[-1], FALSE) | (seq_len(n)==1 & ll[1]>ll[2])); idx }
set.seed(20261230); found <- NULL
for (it in 1:20000) {
  k <- sample(3:6,1); v <- exp(runif(k,-4,0)); y <- rnorm(k, 0, sqrt(v + runif(1,0,1)))
  if (!all(is.finite(y))) next
  g <- seq(0, max(10*var(y), 4*max(v)), length.out=401)
  ll <- sapply(g, function(t) { -0.5*(k-1)*log(2*pi)+0.5*log(k)-0.5*sum(log(v+t))-0.5*log(sum(1/(v+t)))-0.5*sum((y-sum(y/(v+t))/sum(1/(v+t)))^2/(v+t)) })
  m <- local_max(ll)
  if (length(m)>1) { d <- min(ll[m[1]], ll[m[2]]) - min(ll[m[1]:m[2]]); if (d>1e-3) { found <- list(yi=y, vi=v, depth=d); break } }
}
if (!is.null(found)) sets$searched_multimodal <- found[c("yi","vi")]
out <- list(meta=list(R=R.version.string, metafor=as.character(packageVersion("metafor")), searchedDepth=if(is.null(found)) NA else found$depth), sets=list())
for (nm in names(sets)) {
  s <- sets[[nm]]; k <- length(s$yi)
  upper <- max(10*max(var(s$yi)-mean(s$vi),0), 4*var(s$yi), 4*mean(s$vi), 1e-6)
  grid <- seq(0, upper, length.out=801)
  fit <- rma(s$yi, s$vi, method="REML", control=list(optimizer="optim"))
  ll <- sapply(grid, function(t) as.numeric(logLik(rma(s$yi, s$vi, tau2=t, method="REML"))))  # REML logLik at fixed tau2 = metafor profile value
  fit2 <- rma(s$yi, s$vi, method="REML", control=list(threshold=1e-10, maxiter=1000))
  out$sets[[nm]] <- list(yi=s$yi, vi=s$vi, k=k, upper=upper, grid=grid, ll=ll,
    tau2REML=fit2$tau2, llREML=as.numeric(logLik(fit2)))
}
write(toJSON(out, digits=NA, auto_unbox=TRUE), "reml-profile-diagnostic-r-validation.json")
cat("sets:", names(out$sets), " multimodal found:", !is.null(found), "\n")
