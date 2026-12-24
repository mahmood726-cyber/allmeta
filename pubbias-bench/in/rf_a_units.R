# rf lane: selmodel unit invariance (metafor 5.2-1), pc2
library(metafor)
cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
set.seed(42)
k <- 30
vi <- runif(k, .01, .2); yi <- rnorm(k, .2, sqrt(vi + .03))
show <- function(s, cc) cat(sprintf("  c=%g: b/c=%.7g se/c=%.7g tau2/c^2=%.7g se.tau2/c^2=%.7g delta=%s se.d=%s ll=%.5f LRT=%.5f LRTp=%.5f\n", cc, s$beta[1]/cc, s$se[1]/cc, s$tau2/cc^2, s$se.tau2/cc^2, paste(signif(s$delta,7),collapse=","), paste(signif(s$se.delta,7),collapse=","), s$ll, s$LRT, s$LRTp))
types <- list(stepfun=list(type="stepfun", steps=.025), stepfun2=list(type="stepfun", steps=c(.025,.5)),
              beta=list(type="beta"), halfnorm=list(type="halfnorm"), negexp=list(type="negexp"),
              logistic=list(type="logistic"), power=list(type="power"), negexppow=list(type="negexppow"),
              halfnorm_prec=list(type="halfnorm", prec="sei"), halfnorm_prec_noscale=list(type="halfnorm", prec="sei", scaleprec=FALSE),
              negexp_step=list(type="negexp", steps=.025), trunc=list(type="trunc"), truncest=list(type="truncest"))
for (nm in names(types)) {
  cat("TYPE", nm, "\n")
  for (cc in c(1, 1e-4, 1e-3, 1e-2, 1e-1, 10, 1e2, 1e3)) {
    withCallingHandlers(tryCatch({
      res <- rma(yi*cc, vi*cc^2, method="ML")
      s <- do.call(selmodel, c(list(res), types[[nm]]))
      show(s, cc)
    }, error=function(e) cat("  c=", cc, " ERROR:", conditionMessage(e), "\n")),
    warning=function(w) {cat("  c=", cc, " WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")})
  }
}
cat("\n== EE models ==\n")
for (nm in c("stepfun","beta","halfnorm")) {
  cat("TYPE", nm, "(EE)\n")
  for (cc in c(1, 1e-4, 1e-2, 10, 1e3)) {
    withCallingHandlers(tryCatch({
      res <- rma(yi*cc, vi*cc^2, method="EE")
      s <- do.call(selmodel, c(list(res), types[[nm]]))
      show(s, cc)
    }, error=function(e) cat("  c=", cc, " ERROR:", conditionMessage(e), "\n")),
    warning=function(w) {cat("  c=", cc, " WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")})
  }
}
