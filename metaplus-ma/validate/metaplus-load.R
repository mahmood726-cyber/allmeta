suppressMessages({library(stats4);library(metafor);library(boot);library(numDeriv);library(MASS);library(lattice);library(Matrix);library(mvtnorm);library(lme4)})
gchol <- function(x,...) stop("gchol shim")
rowMaxs <- function(x,value=FALSE) apply(x,1,max)
gaussHermiteData <- function(n) NULL
detectCores <- function(...) 1L
`%||%` <- function(a,b) if(is.null(a)) b else a
for (f in c("mle2-class.R","mle.R","mle2-methods.R","profile.R","confint.R","update.R","IC.R","dists.R","predict.R","slice.R","impsamp.R")) {
  r <- try(sys.source(file.path("/host/cran/bbmle/R",f), envir=globalenv()), silent=TRUE)
  if (inherits(r,"try-error")) cat("bbmle",f,"FAIL",conditionMessage(attr(r,"condition")),"\n")
}
for (f in list.files("/host/cran/metaplus/R",pattern="\\.[Rr]$",full.names=TRUE)) {
  r <- try(sys.source(f, envir=globalenv()), silent=TRUE)
  if (inherits(r,"try-error")) cat("metaplus",basename(f),"FAIL",conditionMessage(attr(r,"condition")),"\n")
}
