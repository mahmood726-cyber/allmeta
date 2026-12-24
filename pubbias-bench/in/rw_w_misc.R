## ---- preamble: load weightr (installed on pc2; sourced from CRAN files in cloud webR) ----
if (requireNamespace("weightr", quietly=TRUE)) { suppressWarnings(suppressMessages(library(weightr))); cat("weightr", as.character(packageVersion("weightr")), "(installed)  ") 
} else { for (f in c("weightfunct.R","misc.func.hidden.R","print.weightfunct.R","predict.weightfunct.R")) source(file.path("/host/cran/weightr/R", f)); cat("weightr 2.0.2 (sourced)  ") }
suppressWarnings(suppressMessages({library(metafor); library(numDeriv)})); cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
wf <- function(...) { w <- character(0); r <- withCallingHandlers(tryCatch(weightfunct(...), error=function(e) structure(list(err=conditionMessage(e)), class="wferr")),
        warning=function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }); attr(r, "warn") <- w; r }
iserr <- function(r) inherits(r, "wferr")
## weightr's own likelihood (R/weightfunct.R:144-194), random-effects, no moderators; par = (tau2, mu, w2..wJ)
nll_w <- function(par, y, v, steps, fe=FALSE) { J <- length(steps); if (fe) { vc <- 0; mu <- par[1]; w <- c(1, par[-1]) } else { vc <- par[1]; mu <- par[2]; w <- c(1, par[-(1:2)]) }
  if (any(v + vc <= 0) || any(w <= 0)) return(NA_real_)
  si <- sqrt(v); eta <- sqrt(v + vc); p <- 1 - pnorm(y/si); wt <- findInterval(p, c(-Inf, steps), left.open=TRUE)
  cuts <- c(Inf, -qnorm(steps[-J]), -Inf)            # z cutpoints, decreasing
  B <- sapply(1:J, function(j) pnorm((si*cuts[j] - mu)/eta) - pnorm((si*cuts[j+1] - mu)/eta))
  -sum(log(w[wt])) + sum(((y - mu)/eta)^2)/2 + sum(log(eta)) + sum(log(B %*% w)) }
## tight optimisation of that likelihood on a standardised scale (several starts), exact-as-possible Hessian by numDeriv
tight <- function(y, v, steps=c(.025,1), fe=FALSE, wlow=.01) { s <- sqrt(median(v)); ys <- y/s; vs <- v/s^2; J <- length(steps)
  f <- function(q) { r <- nll_w(q, ys, vs, steps, fe); if (is.na(r)) 1e10 else r }
  best <- NULL
  for (st in list(c(.25, mean(ys), rep(1, J-1)), c(.01, mean(ys), rep(.3, J-1)), c(2, 0, rep(.05, J-1)), c(1, median(ys), rep(3, J-1)))) {
    if (fe) st <- st[-1]
    lo <- c(if (!fe) 0, -Inf, rep(wlow, J-1))
    o <- nlminb(st, f, lower=lo, control=list(rel.tol=1e-14, x.tol=1e-12, iter.max=2000, eval.max=4000))
    if (is.null(best) || o$objective < best$objective) best <- o }
  par <- best$par; H <- tryCatch(hessian(function(q) nll_w(q, ys, vs, steps, fe), par, method.args=list(eps=1e-4, d=1e-4)), error=function(e) NULL)
  se <- if (is.null(H) || any(!is.finite(H))) rep(NA, length(par)) else tryCatch(suppressWarnings(sqrt(diag(solve(H)))), error=function(e) rep(NA, length(par)))
  sc <- if (fe) c(s, rep(1, J-1)) else c(s^2, s, rep(1, J-1))
  list(par=par*sc, se=se*sc, nll=best$objective + length(y)*log(s)) }
## simulate k studies from the three-parameter selection model (one-sided p < .025 always published, others with prob w)
sim3 <- function(k, mu, tau2, w, rv) { y <- v <- numeric(0); while (length(y) < k) { vv <- rv(4*k); yy <- rnorm(4*k, mu, sqrt(vv + tau2)); keep <- (1 - pnorm(yy/sqrt(vv)) < .025) | (runif(4*k) < w); y <- c(y, yy[keep]); v <- c(v, vv[keep]) }
  list(y=y[1:k], v=v[1:k]) }
RMISC <- 1000; RMISC2 <- 300; RMISC3 <- 2000
try({
cat("\n==== rw_w_misc: weightr 2.0.2, pasted rows 1-10 re-run and further checks ====\n")
set.seed(20261224)
k <- 40; v <- runif(k, .01, .2); eff <- rnorm(k, .3, sqrt(v + .04)); p1 <- 1 - pnorm(eff/sqrt(v)); keep <- p1 < .025 | runif(k) < .5; eff <- eff[keep]; v <- v[keep]; k <- length(eff)
f0 <- wf(eff, v); cat("data: k =", k, ", significant (one-sided p<.025):", sum(1 - pnorm(eff/sqrt(v)) < .025), "\n")

})
try({
cat("\n## [paste 1] QEp uses df = k\n")
x <- rnorm(k); fm <- wf(eff, v, mods=~x); r0 <- rma(eff, v, method="ML"); r1 <- rma(eff, v, mods=~x, method="ML")
cat(sprintf("no moderators : QE %.4f  weightr QEp %.5f | pchisq(QE, k-1) %.5f (metafor QEp %.5f) | pchisq(QE, k) %.5f\n", f0$QE, f0$QEp, pchisq(f0$QE, k-1, lower.tail=FALSE), r0$QEp, pchisq(f0$QE, k, lower.tail=FALSE)))
cat(sprintf("one moderator : QE %.4f  weightr QEp %.5f | pchisq(QE, k-2) %.5f (metafor QEp %.5f) | pchisq(QE, k) %.5f\n", fm$QE, fm$QEp, pchisq(fm$QE, k-2, lower.tail=FALSE), r1$QEp, pchisq(fm$QE, k, lower.tail=FALSE)))
cat("printed line: ", grep("^Q\\(df", capture.output(print(fm)), value=TRUE)[1], "\n")

})
try({
cat("\n## [paste 2] user weights are not reordered when steps are given unsorted\n")
a <- wf(eff, v, steps=c(.025,.5,1), weights=c(1,.5,.1)); b <- wf(eff, v, steps=c(.5,.025,1), weights=c(.5,1,.1))
cat("steps .025,.5,1 weights 1,.5,.1 : adj mu", a$adj_est[2], " stored weights", a$weights, "\n")
cat("steps .5,.025,1 weights .5,1,.1 : adj mu", b$adj_est[2], " stored steps", b$steps, " stored weights", b$weights, " (same model, should give the same mu)\n")

})
try({
cat("\n## [paste 3] pval is not subset when a row with NA is dropped\n")
pv <- 1 - pnorm(eff/sqrt(v)); cnt <- 0; for (i in 1:k) { e2 <- eff; e2[i] <- NA; f <- wf(e2, v, pval=pv); g <- wf(eff[-i], v[-i], pval=pv[-i]); if (!iserr(f) && abs(f$adj_est[2] - g$adj_est[2]) > 1e-6) { cnt <- cnt + 1; if (cnt == 1) cat(sprintf("effect[%d] = NA with pval supplied: k = %d but length(p) = %d ; adj mu %.5f ; correct (row dropped everywhere) %.5f\n", i, f$k, length(f$p), f$adj_est[2], g$adj_est[2])) } }
cat("adjusted mean differs from the correct one for", cnt, "of", k, "choices of the missing row (the likelihood uses the first k-1 p-values, i.e. drops the LAST study's p-value instead of the missing one)\n")
pna <- pv; pna[2] <- NA; f <- wf(eff, v, pval=pna); cat("NA in pval itself:", if (iserr(f)) paste("ERROR:", f$err) else "ran", "\n")

})
try({
cat("\n## [paste 4] Vevea-Woods fit returns placeholder weight parameters 0.01 in adj_est / output_adj$par\n")
cat("output_adj$par:", a$output_adj$par, " | adj_est:", c(a$adj_est), " | user weights:", a$weights, "\n")

})
try({
cat("\n## [new] likelihood with user-supplied pval: interval counts come from pval, normalising constants from one-sided z cutpoints\n")
p2 <- 2*pnorm(-abs(eff/sqrt(v))); f1 <- wf(eff, v, steps=c(.05,1)); f2 <- wf(eff, v, steps=c(.05,1), pval=p2); f3 <- wf(eff, v, steps=c(.05,1), pval=pv)
cat(sprintf("this data set, steps=.05: computed p: adj mu %.4f w %.4f | pval = two-sided p: adj mu %.4f w %.4f | pval = the same one-sided p: adj mu %.4f\n", f1$adj_est[2], f1$adj_est[3], f2$adj_est[2], f2$adj_est[3], f3$adj_est[2]))
set.seed(11); R <- if (exists("RMISC")) RMISC else 1000
res <- t(replicate(R, { kk <- 60; vv <- runif(kk,.02,.2); ee <- rnorm(kk,.3,sqrt(vv)); pp <- 2*pnorm(-abs(ee/sqrt(vv))); a <- wf(ee, vv, steps=c(.05,1), fe=TRUE); b <- wf(ee, vv, steps=c(.05,1), pval=pp, fe=TRUE)
  tt <- ee/sqrt(vv); pt1 <- pt(tt, df=20, lower.tail=FALSE); cc <- wf(ee, vv, steps=c(.025,1), pval=pt1, fe=TRUE); c0 <- wf(ee, vv, steps=c(.025,1), fe=TRUE)
  c(if (iserr(a)) NA else a$adj_est[1], if (iserr(b)) NA else b$adj_est[1], sum(ee/vv)/sum(1/vv), if (iserr(b)) NA else b$adj_est[2], if (iserr(cc)) NA else cc$adj_est[1], if (iserr(c0)) NA else c0$adj_est[1],
    if (iserr(b)) NA else 2*abs(b$output_unadj$value - b$output_adj$value) > qchisq(.95,1), if (iserr(a)) NA else 2*abs(a$output_unadj$value - a$output_adj$value) > qchisq(.95,1)) }))
cat(sprintf("simulation, NO selection, true mu .3, tau2 0, k 60, %d replicates (fe=TRUE, steps=.05):\n  mean adjusted mu: p computed by weightr %.4f | user two-sided p %.4f | unadjusted %.4f  (MC SE %.4f)\n  mean weight with two-sided p %.3f (should be near 1) ; LRT rejects no-selection at .05 in %.1f%% (computed p: %.1f%%)\n", R, mean(res[,1],na.rm=TRUE), mean(res[,2],na.rm=TRUE), mean(res[,3]), sd(res[,2],na.rm=TRUE)/sqrt(R), mean(res[,4],na.rm=TRUE), 100*mean(res[,7],na.rm=TRUE), 100*mean(res[,8],na.rm=TRUE)))
cat(sprintf("  one-sided p from a t-test with 20 df (steps=.025): mean adjusted mu %.4f vs %.4f with weightr's own z-based p\n", mean(res[,5],na.rm=TRUE), mean(res[,6],na.rm=TRUE)))

})
try({
cat("\n## [paste 5,6,4] density(): what is drawn\n")
if (requireNamespace("ggplot2", quietly=TRUE) && "package:weightr" %in% search()) {
  dd <- function(f) { g <- weightr::density(f); d <- g$data; d }
  f <- f0; if (f$adj_est[1] < 1e-6) { set.seed(5); kk <- 60; vv <- runif(kk,.01,.2); ee <- rnorm(kk,.4,sqrt(vv+.09)); kp <- (1-pnorm(ee/sqrt(vv)) < .025) | runif(kk) < .3; f <- wf(ee[kp], vv[kp]) }
  d <- dd(f); ad <- d[d$model == "Adjusted", ]; un <- d[d$model == "Unadjusted", ]
  vi <- median(f$v); jump <- ad$xval[which.max(abs(diff(ad$density)))]
  cat(sprintf("fit: unadj tau2 %.4f mu %.4f | adj tau2 %.4f mu %.4f w %.4f | median v %.4f\n", f$unadj_est[1], f$unadj_est[2], f$adj_est[1], f$adj_est[2], f$adj_est[3], vi))
  cat(sprintf("discontinuity of the 'Adjusted' curve at x = %.3f ; the model's cutpoint for a study with the median v is 1.96*sqrt(v) = %.3f ; 1.96*sqrt(v + adj tau2) = %.3f\n", jump + .005, qnorm(.975)*sqrt(vi), qnorm(.975)*sqrt(vi + f$adj_est[1])))
  right <- ad[ad$xval > jump + .02, ]; unr <- un[match(round(right$xval, 2), round(un$xval, 2)), ]
  cat(sprintf("right of the cutpoint the 'Adjusted' curve is proportional to the UNADJUSTED normal density: ratio adjusted/unadjusted has range %.5f to %.5f (constant => same mean and variance as unadjusted)\n", min(right$density/unr$density, na.rm=TRUE), max(right$density/unr$density, na.rm=TRUE)))
  tru <- dnorm(right$xval, f$adj_est[2], sqrt(vi + f$adj_est[1])); cat(sprintf("ratio to a normal density with the ADJUSTED mean and variance (what the help describes): range %.3f to %.3f\n", min(right$density/tru), max(right$density/tru)))
  d <- tryCatch(dd(a), error=function(e) conditionMessage(e)); if (is.character(d)) cat("Vevea-Woods fit: density() error:", d, "\n") else { ad <- d[d$model == "Adjusted", ]; i <- which(abs(diff(ad$density)) > .2*max(ad$density)); cat("Vevea-Woods fit with weights 1, .5, .1: density ratio across the two cutpoints (right/left):", paste(round(ad$density[i+1]/ad$density[i], 2), collapse=", "), " ; expected from the user's weights 1/.5 = 2 and .5/.1 = 5 ; from the placeholders .01: 1 and 100\n") }
  ffe <- wf(eff, v, fe=TRUE); d <- tryCatch(dd(ffe), error=function(e) paste("ERROR:", conditionMessage(e)), warning=function(w) paste("WARNING:", conditionMessage(w)))
  cat("fe=TRUE fit (unadj par =", ffe$output_unadj$par, "; adj par =", ffe$output_adj$par, "): density() ->", if (is.character(d)) d else paste("data rows", nrow(d), "; unadjusted rows", sum(d$model == "Unadjusted"), "; adjusted curve peaks at x =", d$xval[d$model == "Adjusted"][which.max(d$density[d$model == "Adjusted"])]), "\n")
  for (cc in c(.01, 100)) { fs <- wf(f$effect*cc, f$v*cc^2); d <- if (iserr(fs)) fs$err else tryCatch(dd(fs), error=function(e) paste("ERROR:", conditionMessage(e)), warning=function(w) paste("WARNING:", conditionMessage(w)))
    cat("same data in units *", cc, ": density() ->", if (is.character(d)) d else paste("plotted points per curve:", sum(d$model == "Unadjusted"), "/", sum(d$model == "Adjusted"), "; x range of the grid", round(min(d$xval), 2), "to", round(max(d$xval), 2), "; data range", round(min(fs$effect), 2), "to", round(max(fs$effect), 2)), "\n") }
  cat("\n## [paste 7] masking\n")
  if ("package:metafor" %in% search()) { detach("package:weightr"); suppressWarnings(suppressMessages(library(weightr))) }
  cat("search order:", paste(grep("weightr|metafor|stats", search(), value=TRUE), collapse=" > "), "\n")
  r <- tryCatch({ density(rnorm(50)); "ran" }, error=function(e) paste("ERROR:", conditionMessage(e))); cat("density(rnorm(50)) with weightr attached:", r, "\n")
  r <- tryCatch({ pdf(NULL); funnel(rma(eff, v)); dev.off(); "ran" }, error=function(e) { dev.off(); paste("ERROR:", conditionMessage(e)) }); cat("funnel(rma(eff, v)) with weightr attached after metafor:", r, "\n")
} else cat("skipped here (needs the installed package with ggplot2)\n")

})
try({
cat("\n## [paste 8] start values (weights start at 0 without moderators, at 1 with) and [paste 9] LRT uses abs()\n")
set.seed(77); st8 <- c(.01,.025,.05,.1,.2,.3,.5,1); R2 <- if (exists("RMISC2")) RMISC2 else 300; gap <- worse <- numeric(0); nerr <- 0; shown <- 0
for (r in 1:R2) { d <- sim3(100, .2, .04, .5, function(n) runif(n,.01,.2)); f <- wf(d$y, d$v, steps=st8); if (iserr(f)) { nerr <- nerr + 1; next }; tg <- tight(d$y, d$v, steps=st8)
  gap <- c(gap, f$output_adj$value - tg$nll); worse <- c(worse, f$output_adj$value - f$output_unadj$value) }
cat(sprintf("8 cutpoints of the help example, k=100, %d data sets: errors %d ; weightr adjusted nll minus tight optimum: median %.2g, 95%% %.2g, max %.3g ; share with gap > 0.05: %.1f%% ; adjusted fit worse than unadjusted: %d\n", R2, nerr, median(gap), quantile(gap,.95), max(gap), 100*mean(gap > .05), sum(worse > 1e-6)))
set.seed(78); worse <- 0; n <- 0; ex <- NULL; bysc <- NULL
for (r in 1:(2*R2)) { kk <- sample(8:15, 1); sc <- sample(c(1, 30, 100, 1000), 1); vv <- runif(kk,.01,.3)*sc^2; ee <- rnorm(kk, 0, sqrt(vv + .3*sc^2)); f <- wf(ee, vv, steps=c(.025,.05,.5,1)); if (iserr(f)) next; n <- n + 1; bysc <- rbind(bysc, c(sc, f$output_adj$value > f$output_unadj$value + 1e-4))
  if (f$output_adj$value > f$output_unadj$value + 1e-4) { worse <- worse + 1; if (is.null(ex)) ex <- list(ee=ee, vv=vv, f=f, sc=sc) } }
cat(sprintf("small sets (k 8-15, 3 cutpoints, units x1/x30/x100/x1000): adjusted model has a HIGHER negative log-likelihood than the unadjusted one in %d of %d fits\n", worse, n))
cat("  by unit multiplier (worse / fits):", paste(sapply(sort(unique(bysc[,1])), function(z) sprintf("x%g: %d/%d", z, sum(bysc[bysc[,1] == z, 2]), sum(bysc[,1] == z))), collapse=" ; "), "\n")
if (!is.null(ex)) { cat("  example (unit x", ex$sc, "): unadj nll", ex$f$output_unadj$value, " adj nll", ex$f$output_adj$value, " => true 2*(l_adj - l_unadj) =", 2*(ex$f$output_unadj$value - ex$f$output_adj$value), "; printed:", grep("^X\\^2", capture.output(suppressWarnings(print(ex$f))), value=TRUE), "\n")
  cat("  dput: effect <-", deparse(signif(ex$ee, 6), width.cutoff=500), "; v <-", deparse(signif(ex$vv, 6), width.cutoff=500), "\n") }

})
try({
cat("\n## [paste 10] adjusted-model moderator test QM2 uses a weighted-least-squares covariance, not the selection model's Hessian\n")
set.seed(31); kk <- 60; xm <- rbinom(kk, 1, .5); vv <- runif(kk,.01,.2); ee <- rnorm(kk, .1 + .25*xm, sqrt(vv + .04)); kp <- (1-pnorm(ee/sqrt(vv)) < .025) | runif(kk) < .2; ee <- ee[kp]; vv <- vv[kp]; xm <- xm[kp]
f <- wf(ee, vv, mods=~xm); Hi <- solve(f$output_adj$hessian); wald <- f$adj_est[3]^2/Hi[3,3]
sm <- tryCatch(selmodel(rma(ee, vv, mods=~xm, method="ML"), type="stepfun", steps=.025), error=function(e) NULL)
cat(sprintf("k=%d: adjusted slope %.4f, SE from the adjusted Hessian %.4f => Wald chi2 %.3f (p %.4f) ; weightr QM2 %.3f (p %.4f)%s\n", length(ee), f$adj_est[3], sqrt(Hi[3,3]), wald, pchisq(wald,1,lower.tail=FALSE), f$QM2, f$QMp2, if (is.null(sm)) "" else sprintf(" ; metafor selmodel QM %.3f (p %.4f)", sm$QM, sm$QMp)))
cat("  the same print() shows both: ", paste(grep("^QM|^xm", capture.output(suppressWarnings(print(f))), value=TRUE), collapse=" || "), "\n")
fmod <- f; ee0 <- ee; vv0 <- vv; xm0 <- xm
R3 <- if (exists("RMISC3")) RMISC3 else 2000; set.seed(32); o <- matrix(NA, R3, 3)
for (r in 1:R3) { kk <- 40; y <- vv <- xm <- numeric(0); while (length(y) < kk) { x1 <- rbinom(200,1,.5); v1 <- ifelse(x1 == 1, runif(200,.01,.05), runif(200,.1,.3)); y1 <- rnorm(200, .1, sqrt(v1 + .02)); kp <- (1-pnorm(y1/sqrt(v1)) < .025) | runif(200) < .1; y <- c(y, y1[kp]); vv <- c(vv, v1[kp]); xm <- c(xm, x1[kp]) }
  y <- y[1:kk]; vv <- vv[1:kk]; xm <- xm[1:kk]; if (length(unique(xm)) < 2) next; fs <- wf(y, vv, mods=~xm); if (iserr(fs)) next; Hi <- tryCatch(solve(fs$output_adj$hessian), error=function(e) NULL); if (is.null(Hi) || !is.finite(Hi[3,3]) || Hi[3,3] <= 0) next
  o[r, ] <- c(fs$QMp2 < .05, pchisq(fs$adj_est[3]^2/Hi[3,3], 1, lower.tail=FALSE) < .05, fs$QMp < .05) }
cat(sprintf("type I error of the moderator test, true slope 0, moderator related to study precision, strong selection (weight .1), k=40, %d usable replicates:\n  adjusted model QM2 as printed %.3f | Wald test from the adjusted model's own Hessian %.3f | unadjusted QM %.3f  (nominal .05, MC SE %.3f)\n", sum(!is.na(o[,1])), mean(o[,1],na.rm=TRUE), mean(o[,2],na.rm=TRUE), mean(o[,3],na.rm=TRUE), sqrt(.05*.95/sum(!is.na(o[,1])))))

})
try({
cat("\n## [new] z-test printed for each weight tests H0: weight = 0\n")
sm0 <- tryCatch(selmodel(rma(eff, v, method="ML"), type="stepfun", steps=.025), error=function(e) NULL)
cat(sprintf("weight %.4f, SE %.4f: weightr z %.3f, p %.4g  | test of weight = 1 (no selection): z %.3f, p %.4f | LRT p %.4f%s\n", f0$adj_est[3], f0$adj_se[3], f0$z_adj[3], f0$p_adj[3], (f0$adj_est[3]-1)/f0$adj_se[3], 2*pnorm(-abs((f0$adj_est[3]-1)/f0$adj_se[3])), pchisq(2*abs(f0$output_unadj$value - f0$output_adj$value), 1, lower.tail=FALSE),
  if (is.null(sm0)) "" else sprintf(" | metafor delta.2 zval %.3f pval %.4f", sm0$zval.delta[2], sm0$pval.delta[2])))

})
try({
cat("\n## mirror: -effect with steps = .975 must give -mu, same tau2, weight 1/w\n")
g <- wf(-eff, v, steps=c(.975, 1)); cat(sprintf("original: tau2 %.5f mu %.5f w %.5f | mirrored: tau2 %.5f mu %.5f w %.5f (1/w = %.5f) | LRT %.4f vs %.4f\n", f0$adj_est[1], f0$adj_est[2], f0$adj_est[3], g$adj_est[1], g$adj_est[2], g$adj_est[3], 1/g$adj_est[3], 2*abs(f0$output_unadj$value - f0$output_adj$value), 2*abs(g$output_unadj$value - g$output_adj$value)))
})
try({
cat("\n## fe = TRUE and moderators vs metafor selmodel\n")
ffe <- wf(eff, v, fe=TRUE); sfe <- tryCatch(selmodel(rma(eff, v, method="EE"), type="stepfun", steps=.025), error=function(e) tryCatch(selmodel(rma(eff, v, method="FE"), type="stepfun", steps=.025), error=function(e) NULL))
cat(sprintf("fe=TRUE: mu %.5f se %.5f w %.5f se %.5f%s\n", ffe$adj_est[1], ffe$adj_se[1], ffe$adj_est[2], ffe$adj_se[2], if (is.null(sfe)) "" else sprintf(" | metafor: mu %.5f se %.5f w %.5f se %.5f", c(sfe$beta), sfe$se, sfe$delta[2], sfe$se.delta[2])))
f <- fmod; ee <- ee0; vv <- vv0; xm <- xm0
if (!is.null(sm)) cat(sprintf("moderator model (k=%d): weightr tau2 %.5f b0 %.5f b1 %.5f w %.5f ; se %.5f %.5f %.5f | metafor tau2 %.5f b0 %.5f b1 %.5f w %.5f ; se %.5f %.5f %.5f\n", length(ee), f$adj_est[1], f$adj_est[2], f$adj_est[3], f$adj_est[4], f$adj_se[2], f$adj_se[3], f$adj_se[4], sm$tau2, sm$beta[1], sm$beta[2], sm$delta[2], sm$se[1], sm$se[2], sm$se.delta[2]))
})
try({
cat("\n## predict()\n"); pr <- predict(f, values=c(0, 1)); rm1 <- rma(ee, vv, mods=~xm, method="ML"); pm <- predict(rm1, newmods=c(0,1))
cat("unadjusted: weightr pred", round(pr$unadjusted[,1], 5), "se", round(pr$unadjusted[,2], 5), "| metafor ML pred", round(pm$pred, 5), "se", round(pm$se, 5), "\n")
nlu <- function(q) { eta <- sqrt(vv + q[1]); sum(((ee - q[2] - q[3]*xm)/eta)^2)/2 + sum(log(eta)) }; Hu <- solve(hessian(nlu, f$output_unadj$par)); cat("            exact observed-information SE (numDeriv on the unadjusted likelihood):", round(sqrt(c(Hu[2,2], Hu[2,2] + 2*Hu[2,3] + Hu[3,3])), 5), "\n")
if (!is.null(sm)) { ps <- tryCatch(predict(sm, newmods=c(0,1)), error=function(e) NULL); cat("adjusted:   weightr pred", round(pr$adjusted[,1], 5), "se", round(pr$adjusted[,2], 5), if (!is.null(ps)) paste("| metafor selmodel pred", paste(round(ps$pred, 5), collapse=" "), "se", paste(round(ps$se, 5), collapse=" ")), "\n") }

})
try({
cat("\n## edge cases\n")
edge <- function(lab, expr) { r <- tc2(expr); cat(sprintf("%-38s: %s\n", lab, r)) }
tc2 <- function(expr) { w <- character(0); r <- withCallingHandlers(tryCatch({ f <- expr; paste("adj:", paste(signif(c(f$adj_est), 5), collapse=" "), "| se:", paste(signif(c(f$adj_se), 4), collapse=" "), "| conv", f$output_adj$convergence) }, error=function(e) paste("ERROR:", conditionMessage(e))), warning=function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }); if (length(w)) paste(r, "| warnings:", length(w), substr(w[1], 1, 60)) else r }
edge("one study with v = 0", weightfunct(c(eff, .2), c(v, 0)))
edge("steps = c(0, .025, 1)", weightfunct(eff, v, steps=c(0,.025,1)))
edge("steps = 1 only", weightfunct(eff, v, steps=1))
edge("steps = c(.5, .025) unsorted, no weights", weightfunct(eff, v, steps=c(.5,.025)))
edge("k = 1", weightfunct(eff[1], v[1])); edge("k = 2", weightfunct(eff[1:2], v[1:2])); edge("k = 3", weightfunct(eff[1:3], v[1:3]))
edge("all significant (k=5)", weightfunct(c(.5,.6,.7,.8,.9), rep(.01,5))); edge("none significant (k=5)", weightfunct(c(.01,-.02,.03,0,.02), rep(.04,5)))
edge("one study exactly at z = 1.96", weightfunct(c(qnorm(.975)*.1, .1,.3,.05,.4,.25,.21,.33), rep(.01,8)))
edge("one study z = 50 (tiny SE)", weightfunct(c(eff, .5), c(v, 1e-4)))
edge("one study SE = 1e-6", weightfunct(c(eff, .2), c(v, 1e-12)))
edge("two tied studies", weightfunct(c(eff, eff[1:2]), c(v, v[1:2])))
edge("effect identical to v (legit data)", weightfunct(c(.04,.04,.09), c(.04,.04,.09)))
o <- sample(k); g <- wf(eff[o], v[o]); cat("row order: ", signif(c(g$adj_est), 7), " vs ", signif(c(f0$adj_est), 7), "\n")
tb <- capture.output(suppressWarnings(print(wf(eff, v, steps=c(.025,.5,1), table=TRUE)))); cat("table=TRUE labels:", paste(tb[(length(tb)-2):length(tb)], collapse=" | "), "\n")

})
try({
cat("\n==== rw_w_shiny: the model code of the bundled Shiny app (inst/shiny/weightfunction.R), called as server.R calls it ====\n")
shdir <- if (nzchar(system.file("shiny", package="weightr"))) system.file("shiny", package="weightr") else "/host/cran/weightr/inst/shiny"
set.seed(20261224); k <- 40; v <- runif(k, .01, .2); eff <- rnorm(k, .3, sqrt(v + .04)); p1 <- 1 - pnorm(eff/sqrt(v)); keep <- p1 < .025 | runif(k) < .5; eff <- eff[keep]; v <- v[keep]; k <- length(eff); p <- 1 - pnorm(eff/sqrt(v)); x <- rnorm(k); XX <- model.matrix(~x)
app <- new.env(); sys.source(file.path(shdir, "weightfunction.R"), envir=app)
run <- function(lab, expr) { r <- tryCatch({ o <- expr; paste("ran:", paste(signif(o[[2]], 5), collapse=" ")) }, error=function(e) paste("ERROR:", conditionMessage(e))); cat(sprintf("%-58s %s\n", lab, r)) }
cat("R version:", R.version.string, "\n")
run("unadjusted, no moderators   (server.R:121)", app$weightfunction(effect=eff, v=v, npred=0, 600, 600, p=p))
run("adjusted, no moderators     (server.R:194)", app$weightfunction(effect=eff, v=v, npred=0, steps=c(.025, 1), 600, p=p))
run("unadjusted, one moderator   (server.R:168)", app$weightfunction(effect=eff, v=v, 1, steps=600, XX=XX, prednames=colnames(XX), p=p))
run("adjusted, one moderator     (server.R:241)", app$weightfunction(effect=eff, v=v, 1, steps=c(.025, 1), XX=XX, colnames(XX), p=p))
run("Vevea-Woods, no moderators  (server.R:191)", app$weightfunction(effect=eff, v=v, npred=0, steps=c(.025, .5, 1), 600, weights=c(1, .5, .1), p=p))
r <- tryCatch(app$likelihoodfunct(effect=eff, v=v, npred=0, steps=c(.025, 1), 600, p=p), error=function(e) paste("ERROR:", conditionMessage(e))); cat(sprintf("%-58s %s\n", "likelihood-ratio table, no moderators (server.R:642)", if (is.character(r)) r else paste("ran:", paste(signif(unlist(r), 5), collapse=" "))))
r <- tryCatch(app$likelihoodfunct(effect=eff, v=v, npred=1, steps=c(.025, 1), XX, p=p), error=function(e) paste("ERROR:", conditionMessage(e))); cat(sprintf("%-58s %s\n", "likelihood-ratio table, one moderator (server.R:659)", if (is.character(r)) r else paste("ran:", paste(signif(unlist(r), 5), collapse=" "))))
})
try({
cat("\n-- the same code with the length-1 conditions repaired (steps == 600 -> identical(steps, 600) etc.), to see what the app computed on R < 4.2 --\n")
src <- readLines(file.path(shdir, "weightfunction.R")); src <- gsub("steps == 600", "identical(steps, 600)", src, fixed=TRUE); src <- gsub("steps != 600", "!identical(steps, 600)", src, fixed=TRUE); src <- gsub("XX == 600", "identical(XX, 600)", src, fixed=TRUE); src <- gsub("XX != 600", "!identical(XX, 600)", src, fixed=TRUE)
app2 <- new.env(); eval(parse(text=src), envir=app2)
a1 <- app2$weightfunction(effect=eff, v=v, npred=0, steps=c(.025, 1), 600, p=p); pk <- wf(eff, v); cat("adjusted, no moderators: app", signif(a1[[2]], 6), "| package weightfunct()", signif(c(pk$adj_est), 6), "\n")
a2 <- app2$weightfunction(effect=eff, v=v, 1, steps=c(.025, 1), XX=XX, colnames(XX), p=p); pk2 <- wf(eff, v, mods=~x); cat("adjusted, one moderator: app", signif(a2[[2]], 6), "| package", signif(c(pk2$adj_est), 6), "\n")
l1 <- app2$likelihoodfunct(effect=eff, v=v, npred=0, steps=c(.025, 1), 600, p=p); cat("LRT: app 2*Difference", signif(l1[[3]], 6), "| package", signif(2*abs(pk$output_unadj$value - pk$output_adj$value), 6), "\n")
})
try({
cat("\n-- the app's density plot (server.R makeDensityPlot), run with stubbed reactives and intercepted lines() --\n")
sv <- readLines(file.path(shdir, "server.R")); i1 <- grep("^makeDensityPlot <- function", sv); i2 <- grep('print("TEST")', sv, fixed=TRUE)
if (length(i1) == 1 && length(i2) == 1) { set.seed(5); kk <- 60; vv <- runif(kk,.01,.2); ee <- rnorm(kk,.4,sqrt(vv+.09)); kp <- (1-pnorm(ee/sqrt(vv)) < .025) | runif(kk) < .3; f <- wf(ee[kp], vv[kp])
  rec <- list(); e2 <- new.env(); e2$unadjustweightnomods <- function() data.frame(lab=c("a","b"), est=c(f$unadj_est)); e2$adjustweightnomods <- function() data.frame(lab=c("a","b","c"), est=c(f$adj_est))
  e2$lines <- function(x, y, ...) rec[[length(rec) + 1]] <<- list(x=x, y=y); e2$plot <- e2$box <- e2$axis <- e2$abline <- e2$print <- function(...) invisible(NULL)
  eval(parse(text=sv[i1:(i2 + 1)]), envir=e2); e2$makeDensityPlot(f$effect, f$v, c(.025, 1)); un <- rec[[1]]; ad <- rec[[2]]; vi <- median(f$v); j <- which.max(abs(diff(ad$y)))
  cat(sprintf("fit: unadj tau2 %.4f mu %.4f | adj tau2 %.4f mu %.4f w %.4f | median v %.4f\n", f$unadj_est[1], f$unadj_est[2], f$adj_est[1], f$adj_est[2], f$adj_est[3], vi))
  cat(sprintf("discontinuity of the adjusted curve at x = %.3f ; model cutpoint 1.96*sqrt(v) = %.3f ; 1.96*sqrt(v + adj tau2) = %.3f\n", ad$x[j] + .005, qnorm(.975)*sqrt(vi), qnorm(.975)*sqrt(vi + f$adj_est[1])))
  rt <- which(ad$x > ad$x[j] + .02 & ad$y > 1e-3); m <- match(round(ad$x[rt], 2), round(un$x, 2)); rr <- ad$y[rt]/un$y[m]; cat(sprintf("right of it, adjusted/unadjusted curve ratio: %.5f to %.5f (constant => the 'adjusted' curve uses the unadjusted mean and variance) ; ratio to N(adj mu, v + adj tau2): %.3f to %.3f\n", min(rr), max(rr), min(ad$y[rt]/dnorm(ad$x[rt], f$adj_est[2], sqrt(vi + f$adj_est[1]))), max(ad$y[rt]/dnorm(ad$x[rt], f$adj_est[2], sqrt(vi + f$adj_est[1])))))
} else cat("makeDensityPlot not found in server.R\n")
})
try({
cat("\n-- cutpoints typed into the app are sorted as text (server.R:179 sort(input$steps) before as.numeric) --\n")
cat('as.numeric(sort(c("0.025", ".5")))   =', as.numeric(sort(c("0.025", ".5"))), "\n"); cat('as.numeric(sort(c("0.025", "1e-3"))) =', as.numeric(sort(c("0.025", "1e-3"))), "\n")

})
