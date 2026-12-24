suppressMessages(library(weightr)); cat("weightr", as.character(packageVersion("weightr")), "\n")
suppressMessages(library(metafor))
set.seed(20261224)
k <- 40; v <- runif(k, .01, .2); eff <- rnorm(k, .3, sqrt(v + .04))
# keep mostly significant ones to mimic selection
p1 <- 1 - pnorm(eff/sqrt(v)); keep <- p1 < .025 | runif(k) < .5; eff <- eff[keep]; v <- v[keep]; k <- length(eff)
cat("k =", k, " n sig =", sum(1-pnorm(eff/sqrt(v)) < .025), "\n")
q <- function(f) { r <- f$adj_est; names(r) <- NULL; signif(c(r), 7) }
f0 <- suppressWarnings(weightfunct(eff, v))
cat("\n## W-A baseline adj par (tau2, mu, w2):", q(f0), "\n")
sm <- selmodel(rma(eff, v, method="ML"), type="stepfun", steps=.025)
cat("metafor selmodel: tau2", signif(sm$tau2,7), "mu", signif(c(sm$beta),7), "delta2", signif(sm$delta[2],7), "\n")

cat("\n## W-1 QEp df\n")
cat("QE", f0$QE, "stored QEp", f0$QEp, " pchisq(QE,k-1)", pchisq(f0$QE, k-1, lower.tail=FALSE), " pchisq(QE,k)", pchisq(f0$QE, k, lower.tail=FALSE), "\n")

cat("\n## W-2 unsorted steps with user weights\n")
a <- suppressWarnings(weightfunct(eff, v, steps=c(.025,.5,1), weights=c(1,.5,.1)))
b <- suppressWarnings(weightfunct(eff, v, steps=c(.5,.025,1), weights=c(.5,1,.1)))
cat("sorted  : mu", a$adj_est[2], " weights stored", a$weights, "\n")
cat("unsorted: mu", b$adj_est[2], " weights stored", b$weights, " steps", b$steps, "\n")

cat("\n## W-3 pval not subset on NA rows\n")
eff2 <- eff; eff2[3] <- NA; pv <- 1 - pnorm(eff/sqrt(v))
r <- tryCatch({f <- suppressWarnings(weightfunct(eff2, v, pval=pv)); c(k=f$k, np=length(f$p), mu=f$adj_est[2])}, error=function(e) conditionMessage(e))
print(r)
fref <- suppressWarnings(weightfunct(eff[-3], v[-3], pval=pv[-3])); cat("correct (row 3 dropped everywhere): mu", fref$adj_est[2], "\n")
# moderator NA
x <- rnorm(k); x[5] <- NA
r <- tryCatch({f <- suppressWarnings(weightfunct(eff, v, mods=~x, pval=pv)); c(k=f$k, np=length(f$p), f$adj_est)}, error=function(e) conditionMessage(e)); print(r)
fref <- suppressWarnings(weightfunct(eff[-5], v[-5], mods=~x[-5], pval=pv[-5])); cat("correct:", fref$adj_est, "\n")

cat("\n## W-4 Vevea-Woods leaves unused weight pars\n"); print(c(a$output_adj$par)); 

cat("\n## W-S scale invariance (effect*c, v*c^2): mu/c, tau2/c^2, weight should not change\n")
for (cc in c(1, 1e-4, 1e-2, 10, 1e3)) {
  f <- tryCatch(suppressWarnings(weightfunct(eff*cc, v*cc^2)), error=function(e) NULL)
  if (is.null(f)) { cat("c =", cc, "ERROR\n"); next }
  cat(sprintf("c=%g  unadj tau2/c^2=%.6g mu/c=%.6g | adj tau2/c^2=%.6g mu/c=%.6g w=%.6g | se(mu)/c=%.6g | LRT=%.5g conv=%d/%d\n", cc,
     f$unadj_est[1]/cc^2, f$unadj_est[2]/cc, f$adj_est[1]/cc^2, f$adj_est[2]/cc, f$adj_est[3], f$adj_se[2]/cc,
     2*abs(f$output_unadj$value - f$output_adj$value), f$output_unadj$convergence, f$output_adj$convergence))
}
cat("\n## W-O row order\n"); o <- sample(k); fo <- suppressWarnings(weightfunct(eff[o], v[o])); cat(q(fo), " vs ", q(f0), "\n")

cat("\n## W-9 LRT sign: negative log-likelihoods\n"); cat("unadj", f0$output_unadj$value, "adj", f0$output_adj$value, "\n")
# case engineered: more steps, check if adj ever worse
set.seed(3); worse <- 0; n <- 0
for (i in 1:60) { kk <- 12; vv <- runif(kk,.01,.3); ee <- rnorm(kk,0,sqrt(vv+.3)); f <- tryCatch(suppressWarnings(weightfunct(ee, vv, steps=c(.025,.5,1))), error=function(e) NULL); if (is.null(f)) next; n <- n+1; if (f$output_adj$value > f$output_unadj$value + 1e-6) { worse <- worse+1; if (worse <= 3) cat("adj fits WORSE: unadj nll", f$output_unadj$value, "adj nll", f$output_adj$value, " adj par", f$adj_est, "\n") } }
cat("adjusted model worse than unadjusted in", worse, "of", n, "random small sets (abs() hides sign)\n")

cat("\n## W-8 start: without mods weights start 0 (below bound .01), with mods start 1\n")
z <- rep(0, k); z[1:(k/2)] <- 1
fm <- suppressWarnings(weightfunct(eff, v, mods=~z)); cat("with mods adj:", fm$adj_est, "\n")

cat("\n## W-edge: v = 0, steps with 0, p at cutpoint, k small\n")
for (lab in c("v0","step0","k2","k1","allsig","nonesig","tie")) {
  r <- tryCatch({
    f <- switch(lab,
      v0 = weightfunct(c(eff,0.2), c(v,0)),
      step0 = weightfunct(eff, v, steps=c(0,.025,1)),
      k2 = weightfunct(eff[1:2], v[1:2]), k1 = weightfunct(eff[1], v[1]),
      allsig = weightfunct(c(.5,.6,.7,.8,.9), rep(.01,5)),
      nonesig = weightfunct(c(.01,-.02,.03,0,.02), rep(.04,5)),
      tie = weightfunct(c(qnorm(.975)*.1, .1,.3,.05,.4,.25), rep(.01,6)))
    paste("adj:", paste(signif(f$adj_est,5), collapse=" "), "| se:", paste(signif(f$adj_se,4), collapse=" "), "| conv", f$output_adj$convergence, f$output_adj$message)
  }, error=function(e) paste("ERROR", conditionMessage(e)), warning=function(w) paste("WARNING", conditionMessage(w)))
  cat(lab, ":", r, "\n")
}
cat("\n## W-P user two-sided p-values: likelihood incoherent? no-selection simulation, true mu 0.3, tau2 0\n")
set.seed(11); res <- t(replicate(200, { kk <- 60; vv <- runif(kk,.02,.2); ee <- rnorm(kk,.3,sqrt(vv)); p2 <- 2*pnorm(-abs(ee/sqrt(vv)));
  a <- tryCatch(suppressWarnings(weightfunct(ee, vv, steps=c(.05,1), fe=TRUE))$adj_est[1], error=function(e) NA)
  b <- tryCatch(suppressWarnings(weightfunct(ee, vv, steps=c(.05,1), pval=p2, fe=TRUE))$adj_est[1], error=function(e) NA)
  c(a,b,sum(ee/vv)/sum(1/vv)) }))
cat("mean adj mu: computed one-sided p", mean(res[,1],na.rm=TRUE), " user two-sided p", mean(res[,2],na.rm=TRUE), " unadjusted", mean(res[,3]), "\n")
