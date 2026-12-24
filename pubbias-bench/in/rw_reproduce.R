## rw_reproduce.R - evidence script for the register rw_register.csv (lane rw: weightr 2.0.2 incl. its Shiny app, selectMeta 1.0.9)
## Self-contained: needs weightr, selectMeta (with DEoptim), metafor, numDeriv. Every section header names the register rows it supports ("[reg N]").
## Each section prints what the package returns next to what it should return (exact formula, metafor, a tight optimum of the package's own
## likelihood, or the same data in other units). Sections are independent (wrapped in try). Run time on a 4-core PC: about 20-30 minutes.
T0 <- proc.time()[3]; stamp <- function(x) cat(sprintf("\n######## %s  [elapsed %.0f s] ########\n", x, proc.time()[3] - T0))
## ---- preamble: load weightr (installed on pc2; sourced from CRAN files in cloud webR) ----
if (requireNamespace("weightr", quietly=TRUE)) { suppressWarnings(suppressMessages(library(weightr))); cat("weightr", as.character(packageVersion("weightr")), "(installed)  ") 
} else { for (f in c("weightfunct.R","misc.func.hidden.R","print.weightfunct.R","predict.weightfunct.R")) source(file.path("/host/cran/weightr/R", f)); cat("weightr 2.0.2 (sourced)  ") }
suppressWarnings(suppressMessages({library(metafor); library(numDeriv)})); cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
if ("package:weightr" %in% search()) { DD <- function(f) weightr::density(f)$data } else { .s <- readLines("/host/cran/weightr/R/density.R"); .i1 <- grep("^density <- function", .s); .i2 <- grep("^  ggplot\\(data", .s); DD <- eval(parse(text=c(sub("^density", "DDf", .s[.i1:(.i2-1)]), "  test2 }"))); cat("(cloud: R/density.R evaluated up to its ggplot() call, returning the plotted data)\n") }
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
stamp("weightr: units of the effect size (reg 13, 14)"); RSC <- 100
try({
cat("\n==== rw_w_scale: is weightfunct() invariant to the unit of the effect size? ====\n")
set.seed(20261224)
k <- 40; v <- runif(k, .01, .2); eff <- rnorm(k, .3, sqrt(v + .04)); p1 <- 1 - pnorm(eff/sqrt(v)); keep <- p1 < .025 | runif(k) < .5; eff <- eff[keep]; v <- v[keep]; k <- length(eff)
})
try({
cat("\n## [reg 13, 14] A. one data set (k =", k, "), effect*c and v*c^2. Columns are back-scaled, so every row should be identical.\n")
tg <- tight(eff, v); cat(sprintf("tight optimum of weightr's likelihood: tau2=%.6g mu=%.6g w=%.6g se(mu)=%.6g nll=%.6f\n", tg$par[1], tg$par[2], tg$par[3], tg$se[2], tg$nll))
sm <- selmodel(rma(eff, v, method="ML"), type="stepfun", steps=.025); cat(sprintf("metafor selmodel:                       tau2=%.6g mu=%.6g w=%.6g se(mu)=%.6g\n", sm$tau2, c(sm$beta), sm$delta[2], sm$se))
for (cc in c(1e-4, 1e-2, .1, .3, 1, 10, 100, 1e3)) { f <- wf(eff*cc, v*cc^2)
  if (iserr(f)) { cat(sprintf("c=%-6g ERROR: %s\n", cc, f$err)); next }
  cat(sprintf("c=%-6g unadj tau2=%.5g mu=%.5g | adj tau2=%.5g mu=%.5g w=%.5g se(mu)=%.5g | LRT=%.4f | optim conv %d/%d, iterations %d/%d, nll gap to tight %.3g\n", cc, f$unadj_est[1]/cc^2, f$unadj_est[2]/cc,
     f$adj_est[1]/cc^2, f$adj_est[2]/cc, f$adj_est[3], f$adj_se[2]/cc, 2*abs(f$output_unadj$value - f$output_adj$value), f$output_unadj$convergence, f$output_adj$convergence,
     f$output_unadj$counts[1], f$output_adj$counts[1], f$output_adj$value - k*log(cc) - tg$nll)) }
})
try({
cat("\n## [reg 13] B. cause of the error: optim(hessian=TRUE) differentiates with fixed absolute steps ndeps = 1e-3 and ignores the lower bound,\n##    so the likelihood is evaluated at tau2 - 0.002 < -min(v)  => sqrt(negative) => 'non-finite finite-difference value'\n")
y <- c(.05,.03,.06,.02,.05,.04,.07,.03); se <- c(.02,.03,.04,.02,.04,.03,.04,.02)
f <- wf(y, se^2); cat("8 log odds ratios, SE .02-.04 (min v =", min(se^2), "): ", if (iserr(f)) paste("ERROR:", f$err) else "ran", "\n")
f <- wf(y*10, (se*10)^2); cat("same data multiplied by 10: ", if (iserr(f)) paste("ERROR:", f$err) else sprintf("ran, adj mu/10 = %.5f, unadj mu/10 = %.5f", f$adj_est[2]/10, f$unadj_est[2]/10), "\n")
nl <- function(p) { eta <- sqrt(se^2 + p[1]); sum(((y - p[2])/eta)^2)/2 + sum(log(eta)) }   # the unadjusted likelihood of R/weightfunct.R:121-139
o <- optim(c(mean(se^2)/4, mean(y)), nl, lower=c(0, -Inf), method="L-BFGS-B"); cat("the same optim() call without hessian=TRUE runs: tau2 =", o$par[1], " mu =", round(o$par[2], 5), "; optimHess() at that point:", tryCatch({ suppressWarnings(optimHess(o$par, nl)); "ran" }, error=function(e) paste("ERROR:", conditionMessage(e))), "; likelihood at tau2 - 0.002 =", suppressWarnings(nl(c(o$par[1] - .002, o$par[2]))), "\n")
cat("rma(y, se^2, method='ML') on the same data: mu =", round(c(rma(y, se^2, method="ML")$beta), 5), "\n")
})
try({
cat("\n## [reg 13, 14] C. realistic scales:", if (exists("RSC")) RSC else 300, "data sets per scenario from the 3-parameter selection model (k = 30, weight .3 for one-sided p > .025).\n")
cat("##    'std' = the same data divided by sqrt(median v) before weightfunct (results scaled back) ; 'tight' = tight optimum of weightr's likelihood.\n")
scen <- list(
  "SMD (v .01-.2, tau .2, mu .2)"                 = list(mu=.2,  tau=.2,  rv=function(n) runif(n,.01,.2)),
  "log OR, mid-size trials (SE .05-.3, tau .1)"    = list(mu=.1,  tau=.1,  rv=function(n) runif(n,.05,.3)^2),
  "log OR, large trials (SE .02-.05, tau .03)"     = list(mu=.03, tau=.03, rv=function(n) runif(n,.02,.05)^2),
  "log OR, large trials, tau 0 (SE .02-.1)"        = list(mu=.03, tau=0,   rv=function(n) runif(n,.02,.1)^2),
  "Fisher z (n 100-1000, tau .05, mu .05)"         = list(mu=.05, tau=.05, rv=function(n) 1/(runif(n,100,1000)-3)),
  "Fisher z (n 30-300, tau .1, mu .1)"             = list(mu=.1,  tau=.1,  rv=function(n) 1/(runif(n,30,300)-3)),
  "risk difference (SE .005-.03, tau .01)"         = list(mu=.01, tau=.01, rv=function(n) runif(n,.005,.03)^2),
  "mean diff mmHg (SE 1-5, tau 2, mu 2)"           = list(mu=2,   tau=2,   rv=function(n) runif(n,1,5)^2),
  "mean diff, score 0-100 (SE 2-10, tau 5, mu 4)"  = list(mu=4,   tau=5,   rv=function(n) runif(n,2,10)^2),
  "mean diff, grams (SE 20-100, tau 40, mu 40)"    = list(mu=40,  tau=40,  rv=function(n) runif(n,20,100)^2))
R <- if (exists("RSC")) RSC else 300
cat(sprintf("%-46s %5s %5s | %s\n", "scenario", "err%", "NaNse", "medians over runs that returned: |mu-tight|/SE, max same, share >0.25 SE | SE(mu)/tight SE: 5%,50%,95% | |LRT-tight| median, max | p flips at .05 | conv!=0 | same 3 summaries for 'std' fit: |mu-tight|/SE max, SE ratio 50%, LRT max"))
for (nm in names(scen)) { s <- scen[[nm]]; set.seed(101); res <- NULL; nerr <- 0; msg <- character(0); cmsg <- character(0)
  for (r in 1:R) { d <- sim3(30, s$mu, s$tau^2, .3, s$rv); f <- wf(d$y, d$v); sc <- sqrt(median(d$v)); g <- wf(d$y/sc, d$v/sc^2); tg <- tight(d$y, d$v); tu <- rma(d$y, d$v, method="ML", control=list(maxiter=1000, stepadj=.5))
    lrt_t <- 2*((sum(dnorm(d$y, c(tu$beta), sqrt(d$v + tu$tau2), log=TRUE)) * -1 - length(d$y)*log(2*pi)/2) - tg$nll)
    if (iserr(f)) { nerr <- nerr + 1; msg <- c(msg, f$err); next }
    lr <- 2*abs(f$output_unadj$value - f$output_adj$value); lrg <- if (iserr(g)) NA else 2*abs(g$output_unadj$value - g$output_adj$value)
    res <- rbind(res, c(dmu=abs(f$adj_est[2] - tg$par[2])/tg$se[2], ser=f$adj_se[2]/tg$se[2], dlr=abs(lr - lrt_t), flip=(lr > qchisq(.95,1)) != (lrt_t > qchisq(.95,1)), conv=f$output_adj$convergence != 0 | f$output_unadj$convergence != 0,
       gmu=if (iserr(g)) NA else abs(g$adj_est[2]*sc - tg$par[2])/tg$se[2], gser=if (iserr(g)) NA else g$adj_se[2]*sc/tg$se[2], glr=abs(lrg - lrt_t), nase=!is.finite(f$adj_se[2]),
       umu=abs(f$unadj_est[2] - c(tu$beta))/tu$se, utau=sqrt(f$unadj_est[1]) - sqrt(tu$tau2), user=f$unadj_se[2]/tu$se, dw=abs(log(f$adj_est[3]/tg$par[3])), dtau=abs(sqrt(f$adj_est[1]) - sqrt(tg$par[1]))/s$tau))
    cmsg <- c(cmsg, f$output_adj$message) }
  if (is.null(res)) { cat(sprintf("%-46s %5.1f   -   | all runs stopped: %s\n", nm, 100*nerr/R, names(sort(table(msg), decreasing=TRUE))[1])); next }
  q <- function(x, p) quantile(x, p, na.rm=TRUE)
  cat(sprintf("%-46s %5.1f %5.1f | %.3f, %.2f, %.1f%% | %.2f, %.2f, %.2f | %.3f, %.2f | %.1f%% | %.1f%% | std: %.3f, %.3f, %.3f\n", nm, 100*nerr/R, 100*mean(res[,"nase"]), q(res[,"dmu"],.5), max(res[,"dmu"], na.rm=TRUE), 100*mean(res[,"dmu"] > .25, na.rm=TRUE),
     q(res[,"ser"],.05), q(res[,"ser"],.5), q(res[,"ser"],.95), q(res[,"dlr"],.5), max(res[,"dlr"], na.rm=TRUE), 100*mean(res[,"flip"]), 100*mean(res[,"conv"]), max(res[,"gmu"], na.rm=TRUE), q(res[,"gser"],.5), max(res[,"glr"], na.rm=TRUE)))
  cat(sprintf("      unadjusted model vs metafor rma(method='ML'): |mu-rma|/SE median %.3f max %.2f ; tau-tau_rma median %.4g, range %.4g to %.4g ; SE(mu)/rma SE median %.3f | adjusted: |log(w/w_tight)| median %.3f max %.2f ; |tau-tau_tight|/true tau median %.3f max %.2f\n",
     q(res[,"umu"],.5), max(res[,"umu"]), q(res[,"utau"],.5), min(res[,"utau"]), max(res[,"utau"]), q(res[,"user"],.5), q(res[,"dw"],.5), max(res[,"dw"]), q(res[,"dtau"],.5), max(res[,"dtau"])))
  cat("      optim messages (adjusted fit):", paste(names(table(cmsg)), table(cmsg), sep=" x", collapse=" ; "), "\n")
  if (nerr) cat("      most frequent error:", names(sort(table(msg), decreasing=TRUE))[1], "\n") }

})
stamp("weightr: moderators on their natural scale (reg 15)"); RMOD <- 100
try({
cat("\n==== [reg 15] rw_w_mod: weightfunct() with a moderator on its natural scale (publication year, sample size) ====\n")
cat("The unadjusted model is an ordinary ML meta-regression, so metafor rma(method='ML') is the exact reference; the adjusted model is compared with metafor selmodel() and with the same weightfunct() call after centring/scaling the moderator (the model is equivalent, the fitted values must agree).\n")
set.seed(404); R <- if (exists("RMOD")) RMOD else 200
one <- function(mk) { kk <- 40; y <- v <- x <- numeric(0); while (length(y) < kk) { x1 <- mk(200); v1 <- runif(200, .01, .2); y1 <- rnorm(200, .2, sqrt(v1 + .04)); kp <- (1 - pnorm(y1/sqrt(v1)) < .025) | runif(200) < .4; y <- c(y, y1[kp]); v <- c(v, v1[kp]); x <- c(x, x1[kp]) }; list(y=y[1:kk], v=v[1:kk], x=x[1:kk]) }
for (nm in c("year 1990-2020", "total sample size 20-800", "mean age 20-70", "dose 0-1 (control)")) { mk <- switch(nm, "year 1990-2020"=function(n) sample(1990:2020, n, TRUE), "total sample size 20-800"=function(n) round(runif(n, 20, 800)), "mean age 20-70"=function(n) runif(n, 20, 70), "dose 0-1 (control)"=function(n) runif(n))
  o <- NULL; nerr <- 0; msg <- character(0); ex <- NULL
  for (r in 1:R) { d <- one(mk); x <- d$x; xs <- (x - mean(x))/sd(x); f <- wf(d$y, d$v, mods=~x); g <- wf(d$y, d$v, mods=~xs); m <- tryCatch(rma(d$y, d$v, mods=~x, method="ML", control=list(maxiter=1000, stepadj=.5)), error=function(e) NULL)
    if (iserr(f)) { nerr <- nerr + 1; msg <- c(msg, f$err); next }; if (iserr(g) || is.null(m)) next
    pa <- f$adj_est[2] + f$adj_est[3]*mean(x); pg <- g$adj_est[2]                     # adjusted prediction at the mean of x, raw vs standardised moderator
    row <- c(us=abs(f$unadj_est[3] - m$beta[2])/m$se[2], upm=abs(f$unadj_est[2] + f$unadj_est[3]*mean(x) - predict(m, newmods=mean(x))$pred)/predict(m, newmods=mean(x))$se, utau=sqrt(f$unadj_est[1]) - sqrt(m$tau2), unll=f$output_unadj$value - g$output_unadj$value,
       as=abs(f$adj_est[3] - g$adj_est[3]/sd(x))/(g$adj_se[3]/sd(x)), apm=abs(pa - pg)/g$adj_se[2], anll=f$output_adj$value - g$output_adj$value, ser=f$adj_se[3]/(g$adj_se[3]/sd(x)), qm=f$QMp < .05, qmm=m$QMp < .05, lr=2*abs(f$output_unadj$value - f$output_adj$value) - 2*abs(g$output_unadj$value - g$output_adj$value), cv=f$output_adj$convergence)
    o <- rbind(o, row); if (is.null(ex) && row["us"] > 1) ex <- list(d=d, f=f, m=m, g=g) }
  cat(sprintf("\n%s: %d data sets (k = 40), errors %d %s\n", nm, R, nerr, if (nerr) paste("(", names(sort(table(msg), decreasing=TRUE))[1], ")") else ""))
  if (is.null(o)) next; q <- function(z, p) quantile(z, p, na.rm=TRUE)
  cat(sprintf("  unadjusted vs rma ML: |slope - rma|/SE median %.2f, 90%% %.2f, max %.1f ; |prediction at mean x - rma|/SE median %.2f, max %.1f ; tau - tau_rma median %.3f ; negative log-lik minus the standardised fit's: median %.3g, max %.3g ; QM p<.05: weightr %.1f%% vs rma %.1f%%\n", q(o[,"us"],.5), q(o[,"us"],.9), max(o[,"us"]), q(o[,"upm"],.5), max(o[,"upm"]), q(o[,"utau"],.5), q(o[,"unll"],.5), max(o[,"unll"]), 100*mean(o[,"qm"]), 100*mean(o[,"qmm"])))
  cat(sprintf("  adjusted vs the same call with the standardised moderator: |slope diff|/SE median %.2f, 90%% %.2f, max %.1f ; |prediction at mean x diff|/SE median %.2f, 90%% %.2f, max %.1f ; neg. log-lik gap median %.3g, max %.3g ; SE(slope) ratio 5%%/50%%/95%% %.2f/%.2f/%.2f ; LRT difference median %.3g, range %.3g to %.3g ; optim convergence code != 0: %.1f%%\n", q(o[,"as"],.5), q(o[,"as"],.9), max(o[,"as"], na.rm=TRUE), q(o[,"apm"],.5), q(o[,"apm"],.9), max(o[,"apm"], na.rm=TRUE), q(o[,"anll"],.5), max(o[,"anll"]), q(o[,"ser"],.05), q(o[,"ser"],.5), q(o[,"ser"],.95), q(o[,"lr"],.5), min(o[,"lr"]), max(o[,"lr"]), 100*mean(o[,"cv"] != 0)))
  if (!is.null(ex)) { cat(sprintf("  example: unadjusted intercept, slope: weightr %.5g, %.5g (SE %.3g) ; rma ML %.5g, %.5g (SE %.3g) ; weightr with standardised moderator, back-transformed slope %.5g ; optim message: %s, %d iterations\n", ex$f$unadj_est[2], ex$f$unadj_est[3], ex$f$unadj_se[3], ex$m$beta[1], ex$m$beta[2], ex$m$se[2], ex$g$unadj_est[3]/sd(ex$d$x), ex$f$output_unadj$message, ex$f$output_unadj$counts[1]))
    sm <- tryCatch(selmodel(ex$m, type="stepfun", steps=.025), error=function(e) NULL)
    cat(sprintf("           adjusted intercept, slope, weight: weightr %.5g, %.5g (SE %.3g), %.4f ; with standardised moderator (slope back-transformed) %.5g (SE %.3g), weight %.4f%s ; weightr LRT %.3f vs %.3f\n", ex$f$adj_est[2], ex$f$adj_est[3], ex$f$adj_se[3], ex$f$adj_est[4], ex$g$adj_est[3]/sd(ex$d$x), ex$g$adj_se[3]/sd(ex$d$x), ex$g$adj_est[4],
      if (is.null(sm)) "" else sprintf(" ; metafor selmodel slope %.5g (SE %.3g), weight %.4f", sm$beta[2], sm$se[2], sm$delta[2]), 2*abs(ex$f$output_unadj$value - ex$f$output_adj$value), 2*abs(ex$g$output_unadj$value - ex$g$output_adj$value)))
    cat("           data: y <-", deparse(round(ex$d$y, 3), width.cutoff=500), "; v <-", deparse(round(ex$d$v, 4), width.cutoff=500), "; x <-", deparse(ex$d$x, width.cutoff=500), "\n") } }

})
stamp("weightr: pasted rows 1-10 and further checks (reg 1-10, 16, 17)"); RMISC <- 500; RMISC2 <- 60; RMISC3 <- 600
try({
cat("\n==== rw_w_misc: weightr 2.0.2, pasted rows 1-10 re-run and further checks ====\n")
set.seed(20261224)
k <- 40; v <- runif(k, .01, .2); eff <- rnorm(k, .3, sqrt(v + .04)); p1 <- 1 - pnorm(eff/sqrt(v)); keep <- p1 < .025 | runif(k) < .5; eff <- eff[keep]; v <- v[keep]; k <- length(eff)
f0 <- wf(eff, v); cat("data: k =", k, ", significant (one-sided p<.025):", sum(1 - pnorm(eff/sqrt(v)) < .025), "\n")

})
try({
cat("\n## [reg 1; paste 1] QEp uses df = k\n")
x <- rnorm(k); fm <- wf(eff, v, mods=~x); r0 <- rma(eff, v, method="ML"); r1 <- rma(eff, v, mods=~x, method="ML")
cat(sprintf("no moderators : QE %.4f  weightr QEp %.5f | pchisq(QE, k-1) %.5f (metafor QEp %.5f) | pchisq(QE, k) %.5f\n", f0$QE, f0$QEp, pchisq(f0$QE, k-1, lower.tail=FALSE), r0$QEp, pchisq(f0$QE, k, lower.tail=FALSE)))
cat(sprintf("one moderator : QE %.4f  weightr QEp %.5f | pchisq(QE, k-2) %.5f (metafor QEp %.5f) | pchisq(QE, k) %.5f\n", fm$QE, fm$QEp, pchisq(fm$QE, k-2, lower.tail=FALSE), r1$QEp, pchisq(fm$QE, k, lower.tail=FALSE)))
cat("printed line: ", grep("^Q\\(df", capture.output(print(fm)), value=TRUE)[1], "\n")

})
try({
cat("\n## [reg 2; paste 2] user weights are not reordered when steps are given unsorted\n")
a <- wf(eff, v, steps=c(.025,.5,1), weights=c(1,.5,.1)); b <- wf(eff, v, steps=c(.5,.025,1), weights=c(.5,1,.1))
cat("steps .025,.5,1 weights 1,.5,.1 : adj mu", a$adj_est[2], " stored weights", a$weights, "\n")
cat("steps .5,.025,1 weights .5,1,.1 : adj mu", b$adj_est[2], " stored steps", b$steps, " stored weights", b$weights, " (same model, should give the same mu)\n")

})
try({
cat("\n## [reg 3; paste 3] pval is not subset when a row with NA is dropped\n")
pv <- 1 - pnorm(eff/sqrt(v)); cnt <- 0; for (i in 1:k) { e2 <- eff; e2[i] <- NA; f <- wf(e2, v, pval=pv); g <- wf(eff[-i], v[-i], pval=pv[-i]); if (!iserr(f) && abs(f$adj_est[2] - g$adj_est[2]) > 1e-6) { cnt <- cnt + 1; if (cnt == 1) cat(sprintf("effect[%d] = NA with pval supplied: k = %d but length(p) = %d ; adj mu %.5f ; correct (row dropped everywhere) %.5f\n", i, f$k, length(f$p), f$adj_est[2], g$adj_est[2])) } }
cat("adjusted mean differs from the correct one for", cnt, "of", k, "choices of the missing row (the likelihood uses the first k-1 p-values, i.e. drops the LAST study's p-value instead of the missing one)\n")
pna <- pv; pna[2] <- NA; f <- wf(eff, v, pval=pna); cat("NA in pval itself:", if (iserr(f)) paste("ERROR:", f$err) else "ran", "\n")

})
try({
cat("\n## [reg 4; paste 4] Vevea-Woods fit returns placeholder weight parameters 0.01 in adj_est / output_adj$par\n")
cat("output_adj$par:", a$output_adj$par, " | adj_est:", c(a$adj_est), " | user weights:", a$weights, "\n")

})
try({
cat("\n## [reg 16; new] likelihood with user-supplied pval: interval counts come from pval, normalising constants from one-sided z cutpoints\n")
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
cat("\n## [reg 4, 5, 6; paste 4, 5, 6] density(): what is drawn\n")
if (exists("DD")) {
  dd <- function(f) DD(f)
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
  cat("\n## [reg 7; paste 7] masking\n")
  if (!("package:weightr" %in% search())) cat("needs the installed package (pc2 only)\n") else {
  if ("package:metafor" %in% search()) { detach("package:weightr"); suppressWarnings(suppressMessages(library(weightr))) }
  cat("search order:", paste(grep("weightr|metafor|stats", search(), value=TRUE), collapse=" > "), "\n")
  r <- tryCatch({ density(rnorm(50)); "ran" }, error=function(e) paste("ERROR:", conditionMessage(e))); cat("density(rnorm(50)) with weightr attached:", r, "\n")
  r <- tryCatch({ pdf(NULL); funnel(rma(eff, v)); dev.off(); "ran" }, error=function(e) { dev.off(); paste("ERROR:", conditionMessage(e)) }); cat("funnel(rma(eff, v)) with weightr attached after metafor:", r, "\n") }
}

})
try({
cat("\n## [reg 8, 9; paste 8, 9] start values (weights start at 0 without moderators, at 1 with) and LRT uses abs()\n")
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
cat("\n## [reg 10; paste 10] adjusted-model moderator test QM2 uses a weighted-least-squares covariance, not the selection model's Hessian\n")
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
cat("\n## [reg 17; new] z-test printed for each weight tests H0: weight = 0\n")
sm0 <- tryCatch(selmodel(rma(eff, v, method="ML"), type="stepfun", steps=.025), error=function(e) NULL)
cat(sprintf("weight %.4f, SE %.4f: weightr z %.3f, p %.4g  | test of weight = 1 (no selection): z %.3f, p %.4f | LRT p %.4f%s\n", f0$adj_est[3], f0$adj_se[3], f0$z_adj[3], f0$p_adj[3], (f0$adj_est[3]-1)/f0$adj_se[3], 2*pnorm(-abs((f0$adj_est[3]-1)/f0$adj_se[3])), pchisq(2*abs(f0$output_unadj$value - f0$output_adj$value), 1, lower.tail=FALSE),
  if (is.null(sm0)) "" else sprintf(" | metafor delta.2 zval %.3f pval %.4f", sm0$zval.delta[2], sm0$pval.delta[2])))

})
try({
cat("\n## [checks, no defect] mirror: -effect with steps = .975 must give -mu, same tau2, weight 1/w\n")
g <- wf(-eff, v, steps=c(.975, 1)); cat(sprintf("original: tau2 %.5f mu %.5f w %.5f | mirrored: tau2 %.5f mu %.5f w %.5f (1/w = %.5f) | LRT %.4f vs %.4f\n", f0$adj_est[1], f0$adj_est[2], f0$adj_est[3], g$adj_est[1], g$adj_est[2], g$adj_est[3], 1/g$adj_est[3], 2*abs(f0$output_unadj$value - f0$output_adj$value), 2*abs(g$output_unadj$value - g$output_adj$value)))
})
try({
cat("\n## [checks, no defect] fe = TRUE and moderators vs metafor selmodel\n")
ffe <- wf(eff, v, fe=TRUE); sfe <- tryCatch(selmodel(rma(eff, v, method="EE"), type="stepfun", steps=.025), error=function(e) tryCatch(selmodel(rma(eff, v, method="FE"), type="stepfun", steps=.025), error=function(e) NULL))
cat(sprintf("fe=TRUE: mu %.5f se %.5f w %.5f se %.5f%s\n", ffe$adj_est[1], ffe$adj_se[1], ffe$adj_est[2], ffe$adj_se[2], if (is.null(sfe)) "" else sprintf(" | metafor: mu %.5f se %.5f w %.5f se %.5f", c(sfe$beta), sfe$se, sfe$delta[2], sfe$se.delta[2])))
f <- fmod; ee <- ee0; vv <- vv0; xm <- xm0
if (!is.null(sm)) cat(sprintf("moderator model (k=%d): weightr tau2 %.5f b0 %.5f b1 %.5f w %.5f ; se %.5f %.5f %.5f | metafor tau2 %.5f b0 %.5f b1 %.5f w %.5f ; se %.5f %.5f %.5f\n", length(ee), f$adj_est[1], f$adj_est[2], f$adj_est[3], f$adj_est[4], f$adj_se[2], f$adj_se[3], f$adj_se[4], sm$tau2, sm$beta[1], sm$beta[2], sm$delta[2], sm$se[1], sm$se[2], sm$se.delta[2]))
})
try({
cat("\n## [checks, no defect] predict()\n"); pr <- predict(f, values=c(0, 1)); rm1 <- rma(ee, vv, mods=~xm, method="ML"); pm <- predict(rm1, newmods=c(0,1))
cat("unadjusted: weightr pred", round(pr$unadjusted[,1], 5), "se", round(pr$unadjusted[,2], 5), "| metafor ML pred", round(pm$pred, 5), "se", round(pm$se, 5), "\n")
nlu <- function(q) { eta <- sqrt(vv + q[1]); sum(((ee - q[2] - q[3]*xm)/eta)^2)/2 + sum(log(eta)) }; Hu <- solve(hessian(nlu, f$output_unadj$par)); cat("            exact observed-information SE (numDeriv on the unadjusted likelihood):", round(sqrt(c(Hu[2,2], Hu[2,2] + 2*Hu[2,3] + Hu[3,3])), 5), "\n")
if (!is.null(sm)) { ps <- tryCatch(predict(sm, newmods=c(0,1)), error=function(e) NULL); cat("adjusted:   weightr pred", round(pr$adjusted[,1], 5), "se", round(pr$adjusted[,2], 5), if (!is.null(ps)) paste("| metafor selmodel pred", paste(round(ps$pred, 5), collapse=" "), "se", paste(round(ps$se, 5), collapse=" ")), "\n") }

})
try({
cat("\n## [minor, not counted] edge cases\n")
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
stamp("weightr: Shiny app (reg 11, 12, 19)")
try({
cat("\n==== [reg 11, 12, 19; second paste rows 1, 2] rw_w_shiny: the model code of the bundled Shiny app (inst/shiny/weightfunction.R), called as server.R calls it ====\n")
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
cat("\n-- [reg 12] the app's density plot (server.R makeDensityPlot), run with stubbed reactives and intercepted lines() --\n")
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
cat("\n-- [reg 19] cutpoints typed into the app are sorted as text (server.R:179 sort(input$steps) before as.numeric) --\n")
cat('as.numeric(sort(c("0.025", ".5")))   =', as.numeric(sort(c("0.025", ".5"))), "\n"); cat('as.numeric(sort(c("0.025", "1e-3"))) =', as.numeric(sort(c("0.025", "1e-3"))), "\n")

})
stamp("weightr: coverage of the Wald CI (reg 18)"); RCOV <- 400; SCSEL <- c(1, 4)
try({
cat("\n==== [reg 18] rw_w_cov: coverage of weightfunct()'s 95% Wald CI for the adjusted mean, data generated from the model it fits (3PSM, cutpoint .025) ====\n")
cat("v ~ U(.01,.2) (standardised mean differences). 'weightr' = ci.lb_adj/ci.ub_adj as returned; 'exact-H' = same Wald CI from a tight optimum and numDeriv Hessian of weightr's likelihood;\n")
cat("'LR' = likelihood-ratio (profile) interval membership of the true mean, from the tight optimiser. Monte-Carlo SE of a coverage near .95 with R replicates = sqrt(.95*.05/R).\n")
R <- if (exists("RCOV")) RCOV else 2000
prof_ok <- function(d, mu0, tg) { # is mu0 inside the 95% profile-likelihood interval?
  s <- sqrt(median(d$v)); f <- function(q) { r <- nll_w(c(q[1], mu0/s, q[2]), d$y/s, d$v/s^2, c(.025,1)); if (is.na(r)) 1e10 else r }
  b <- Inf; for (st in list(c(tg$par[1]/s^2, tg$par[3]), c(.5, 1), c(.01, .1))) { o <- nlminb(st, f, lower=c(0, .01)); b <- min(b, o$objective) }
  2*(b + length(d$y)*log(s) - tg$nll) <= qchisq(.95, 1) }
cat(sprintf("\n%-34s %4s %5s | %7s %7s %7s | %6s %6s | %7s %7s | %7s %6s | %s\n", "truth", "k", "R", "weightr", "exact-H", "LR", "err%", "NaN%", "bias mu", "med mu", "cov w", "LRT rej", "tau2hat=0 %, coverage of weightr CI when tau2hat=0 / >0"))
for (sc in list(list(mu=.2, tau2=.04, w=.3), list(mu=.2, tau2=.04, w=1), list(mu=0, tau2=.1, w=.1), list(mu=.3, tau2=0, w=.3))[SCSEL]) for (k in c(20, 50, 100)) {
  set.seed(4000 + k); o <- matrix(NA, R, 10)
  for (r in 1:R) { d <- sim3(k, sc$mu, sc$tau2, sc$w, function(n) runif(n, .01, .2)); f <- wf(d$y, d$v); tg <- tight(d$y, d$v)
    cw <- if (iserr(f)) c(NA, NA, NA, NA, NA, NA) else c(f$ci.lb_adj[2] <= sc$mu & sc$mu <= f$ci.ub_adj[2], f$adj_est[2], f$ci.lb_adj[3] <= sc$w & sc$w <= f$ci.ub_adj[3], 2*abs(f$output_unadj$value - f$output_adj$value) > qchisq(.95,1), f$adj_est[1] < 1e-8, is.finite(f$adj_se[2]))
    o[r, ] <- c(cw, abs(tg$par[2] - sc$mu) <= qnorm(.975)*tg$se[2], prof_ok(d, sc$mu, tg), iserr(f), tg$par[2]) }
  fin <- !is.na(o[,6]) & o[,6] == 1; cv <- o[,1]; cv[!fin] <- FALSE   # a CI that is NaN or missing does not cover
  cat(sprintf("mu=%.1f tau2=%.2f weight=%.1f %9s %4d %5d | %7.3f %7.3f %7.3f | %6.1f %6.1f | %7.3f %7.3f | %7.3f %6.3f | %.1f%%, %.3f / %.3f\n", sc$mu, sc$tau2, sc$w, "", k, R, mean(cv), mean(o[,7], na.rm=TRUE), mean(o[,8], na.rm=TRUE), 100*mean(o[,9]), 100*mean(!fin & !o[,9]),
     mean(o[,2], na.rm=TRUE) - sc$mu, median(o[,2], na.rm=TRUE), mean(o[,3], na.rm=TRUE), mean(o[,4], na.rm=TRUE), 100*mean(o[,5], na.rm=TRUE), mean(cv[which(o[,5] == 1)]), mean(cv[which(o[,5] == 0)]))) }
cat("\n(LRT rej = share of weightr likelihood-ratio tests with p < .05; with weight = 1 this is the type I error rate and should be .05.)\n")

})
stamp("selectMeta (reg 20-28)")
## ---- preamble: load selectMeta (installed on pc2; sourced from CRAN files in cloud webR, where DEoptim is missing) ----
if (requireNamespace("selectMeta", quietly=TRUE)) { suppressWarnings(suppressMessages(library(selectMeta))); HAVE_DE <- TRUE; cat("selectMeta", as.character(packageVersion("selectMeta")), "(installed), DEoptim", as.character(packageVersion("DEoptim")), R.version.string, "\n"); data(education); data(passive_smoking)
} else { for (f in list.files("/host/cran/selectMeta/R", full.names=TRUE)) source(f); load("/host/cran/selectMeta/data/education.rda"); load("/host/cran/selectMeta/data/passive_smoking.rda"); HAVE_DE <- FALSE; cat("selectMeta 1.0.9 (sourced, no DEoptim)\n") }
tc <- function(expr) { w <- character(0); r <- withCallingHandlers(tryCatch(expr, error=function(e) structure(list(err=conditionMessage(e)), class="xerr")), warning=function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }); attr(r, "warn") <- w; r }
iserr <- function(r) inherits(r, c("xerr", "wferr"))
quiet <- function(expr) { zz <- file(tempfile(), "w"); sink(zz); on.exit({sink(); close(zz)}); expr }
pex <- function(q, u, theta, sigma2) { eta <- sqrt(u^2+sigma2); z <- qnorm(1-q/2); pnorm((-u*z-theta)/eta) + 1 - pnorm((u*z-theta)/eta) }   # exact P(two-sided p <= q) when Y ~ N(theta, u^2+sigma2)
## the package's Dear-Begg log-likelihood for unsorted data, and a deterministic multi-start optimiser of it (mono=TRUE: weights non-decreasing in the package's order)
ll <- function(par, y, u, lam=2) { n <- length(y); k <- 1+floor(n/2); ts <- abs(y)/u; o <- rev(order(2*pnorm(-ts))); y <- y[o]; u <- u[o]; ts <- ts[o]; DearBeggLoglik(par[1:k], par[k+1], par[k+2], y, u, Hij(par[k+1], par[k+2], y, u, ts)$Hij, lam)$LL }
ref <- function(y, u, lam=2, nst=12, seed=1, mono=FALSE) { set.seed(seed); n <- length(y); k <- 1+floor(n/2); best <- NULL; s <- sd(y)
  tr <- function(p) if (mono) c(rev(cumprod(rev(p[1:k]))), p[k+1], p[k+2]) else p        # monotone: w_k = p_k, w_j = w_{j+1} * p_j, all p in (0,1]
  f <- function(p) { v <- tryCatch(-ll(tr(p), y, u, lam), error=function(e) 1e10); if (!is.finite(v)) 1e10 else v }
  for (i in 1:nst) { st <- c(if (mono) c(runif(k-1, .5, 1), runif(1,.3,1)) else runif(k, .05, 1), rnorm(1, mean(y), s/2), runif(1, 0, 2*s)); o <- nlminb(st, f, lower=c(rep(1e-8,k), -Inf, 0), upper=c(rep(1,k), Inf, Inf), control=list(iter.max=3000, eval.max=6000, rel.tol=1e-13)); if (is.null(best) || o$objective < best$objective) best <- o }
  p <- tr(best$par); list(w=p[1:k], theta=p[k+1], sigma=p[k+2], ll=-best$objective) }
NRP <- 1500
try({
cat("\n==== rw_s_a: selectMeta 1.0.9 - p-value distribution functions, Iyengar-Greenhouse, Dear-Begg ====\n")
})
try({
cat("\n## [reg 20] P1 pPval() against the closed form P(p<=q) = pnorm((-u z - theta)/eta) + 1 - pnorm((u z - theta)/eta), z = qnorm(1-q/2)\n")
q <- c(1e-6,.001,.05,.5,1)
for (a in list(c(.2,0,0), c(.2,.3,.04), c(.2,1,0), c(.2,1.6,0), c(.1,1,0), c(.05,1,0), c(.05,.4,.01), c(.02,.3,0), c(.1,.5,.25), c(1,0,25)))
  { r <- tc(pPval(q, a[1], a[2], a[3])); cat(sprintf("u=%-4g theta=%-3g sigma2=%-4g (theta/eta=%4.1f): pPval(q) = %s | exact = %s | class %s\n", a[1],a[2],a[3], a[2]/sqrt(a[1]^2+a[3]), if (iserr(r)) r$err else paste(format(r, digits=5), collapse=" "), paste(format(pex(q,a[1],a[2],a[3]), digits=5), collapse=" "), class(r))) }
cat("dPval() against the derivative of the closed-form cdf at p = 1e-4, .01, .2, .7 (max relative difference; the density itself is right): ")
for (a in list(c(.2,.3,.04), c(.2,1,0), c(.1,.5,.25))) { pg <- c(1e-4,.01,.2,.7); h <- 1e-4; nd <- (pex(pg*(1+h), a[1], a[2], a[3]) - pex(pg*(1-h), a[1], a[2], a[3]))/(2*pg*h); cat(format(max(abs(dPval(pg, a[1], a[2], a[3])/nd - 1)), digits=2), " ") }; cat("\n")
})
try({
cat("\n## [reg 21] P2 qPval()\n")
for (a in list(c(.2,.3,.04), c(.2,1,0), c(.2,1.6,0), c(.1,.5,.25))) for (pr in c(.01,.3,.9)) { r <- tc(qPval(pr, a[1],a[2],a[3]))
  qex <- tryCatch(uniroot(function(q) pex(q,a[1],a[2],a[3]) - pr, c(1e-300,1), tol=1e-14)$root, error=function(e) NA)
  cat(sprintf("u=%-3g theta=%-3g sigma2=%-4g prob=%-4g: qPval = %-12s exact quantile = %-11.5g  P(p < 1e-10) = %.3g\n", a[1],a[2],a[3],pr, if (iserr(r)) r$err else format(r, digits=6), qex, pex(1e-10,a[1],a[2],a[3]))) }
})
try({
cat("\n## [reg 22] P3 rPval(): rn = p-values, yn = effect sizes; yn should be N(theta, u^2+sigma2) and have two-sided p-value rn\n")
NR <- if (exists("NRP")) NRP else 3000
for (a in list(c(.5,0,0), c(.5,.5,0), c(.5,.5,.25), c(.5,1,0), c(.2,.3,.04), c(.2,.1,.01))) { r <- quiet(tc(rPval(NR, a[1], a[2], a[3], seed=3))); if (iserr(r)) { cat("ERR", r$err, "\n"); next }
  eta <- sqrt(a[1]^2+a[3]); y <- r$yn; pp <- 2*pnorm(-abs(y)/a[1])
  cat(sprintf("u=%-3g theta=%-3g sigma2=%-4g n=%d: mean(yn) %.3f (exp %.3f) sd(yn) %.3f (exp %.3f) P(yn<0) %.3f (exp %.3f) KS p vs N(theta,eta) %.1e | rn vs exact cdf: KS p %.2f | share of yn whose p-value equals rn: %.3f\n",
     a[1],a[2],a[3], NR, mean(y), a[2], sd(y), eta, mean(y<0), pnorm(-a[2]/eta), ks.test(y, pnorm, a[2], eta)$p.value, ks.test(r$rn, function(q) pex(q,a[1],a[2],a[3]))$p.value, mean(abs(pp - r$rn) < 1e-6*pmax(r$rn, 1e-12) + 1e-9))) }
r <- quiet(tc(rPval(1, u=.03, theta=.3, sigma2=.0025))); cat("one large study, u = .03, theta = .3, sigma = .05 (expected z = 10): rPval ->", if (iserr(r)) paste("ERROR:", r$err) else paste("rn", format(r$rn), "yn", format(r$yn), " (a typical draw has |y|/u near 10, p near 1e-23; exact median p =", format(uniroot(function(q) pex(q,.03,.3,.0025) - .5, c(1e-300,1), tol=1e-300)$root, digits=3), ")"), "\n")
r <- quiet(tc(rPval(1, u=.02, theta=.3, sigma2=0))); cat("u = .02, theta = .3, sigma = 0 (z = 15): rPval ->", if (iserr(r)) paste("ERROR:", r$err) else paste("rn", format(r$rn), "yn", format(r$yn)), "\n")
r <- quiet(tc(rPval(1, u=.1, theta=1, sigma2=0))); cat("u = .1, theta = 1, sigma = 0 (z = 10): rPval ->", if (iserr(r)) paste("ERROR:", r$err) else paste("rn", format(r$rn), "yn", format(r$yn)), "\n")
set.seed(99); a <- runif(3); r1 <- quiet(rPval(2, .5, .2, 0)); b <- runif(3); set.seed(99); a2 <- runif(3); b2 <- runif(3); cat("rPval() resets the session's RNG (seed = 1 by default): runif(3) after rPval =", round(b, 4), " ; without the call =", round(b2, 4), " ; two calls give identical draws:", identical(quiet(rPval(3,.5,.2,0))$rn, quiet(rPval(3,.5,.2,0))$rn), "\n")

t <- education$t; qd <- education$q; N <- education$N; y <- education$theta; u <- sqrt(2/N)
})
try({
cat("\n## [reg 23] I  IyenGreenMLE() on the education data (10 studies)\n")
for (ty in 1:2) { r <- quiet(tc(IyenGreenMLE(t, qd, N, type=ty))); cat(sprintf("type %d: theta %.5f beta %.5f loglik %.5f\n", ty, r$theta, r$beta, IyenGreenLoglikT(c(r$theta, r$beta), t, qd, N, ty)))
  r2 <- quiet(tc(IyenGreenMLE(t, qd, N, type=ty, alpha=.5))); r2b <- quiet(tc(IyenGreenMLE(t, qd, N, type=ty, alpha=.001))); cat(sprintf("   alpha = .5: theta %.5f beta %.5f ; alpha = .001: theta %.5f beta %.5f  (identical to alpha = .05 => argument ignored)\n", r2$theta, r2$beta, r2b$theta, r2b$beta))
  r3 <- quiet(tc(IyenGreenMLE(-t, qd, N, type=ty))); cat(sprintf("   mirrored t (expect -theta, same beta): theta %.5f beta %.5f loglik %.5f\n", r3$theta, r3$beta, IyenGreenLoglikT(c(r3$theta, r3$beta), -t, qd, N, ty)))
  o <- c(3,7,1,10,5,2,9,4,8,6); r4 <- quiet(tc(IyenGreenMLE(t[o], qd[o], N[o], type=ty))); cat(sprintf("   rows reordered: theta %.5f beta %.5f\n", r4$theta, r4$beta))
  best <- -Inf; for (st in list(c(1,1), c(0,0), c(.1,.5), c(-.5,2), c(.3,-.5), c(0,3))) { o2 <- tryCatch(optim(st, function(p) -IyenGreenLoglikT(p, t, qd, N, ty), method="Nelder-Mead", control=list(reltol=1e-13, maxit=3000)), error=function(e) NULL); if (!is.null(o2) && -o2$value > best) { best <- -o2$value; bp <- o2$par } }
  cat(sprintf("   multi-start Nelder-Mead on the package's log-likelihood: theta %.5f beta %.5f loglik %.5f\n", bp[1], bp[2], best)) }
for (ty in 1:2) { pr <- quiet(IyenGreenMLE(t, qd, N, type=ty)); d <- sapply(seq_along(t), function(i) { a1 <- integrate(normalizeT, -Inf, Inf, stop.on.error=FALSE, theta=pr$theta, b=pr$beta, q=qd[i], N=N[i], type=ty)$value; tc0 <- qt(.975, qd[i]); br <- c(-Inf, -tc0, 0, tc0, Inf); a2 <- sum(sapply(1:4, function(j) integrate(normalizeT, br[j], br[j+1], rel.tol=1e-10, theta=pr$theta, b=pr$beta, q=qd[i], N=N[i], type=ty)$value)); a1/a2 - 1 })
  cat(sprintf("type %d: normalising integral as computed (one integrate() over the whole line, discontinuous integrand) vs piecewise: max relative error %.2e\n", ty, max(abs(d)))) }
cat("returned p (2*pnorm(-|t|)) :", signif(quiet(IyenGreenMLE(t,qd,N))$p, 3), "\n t-distribution p          :", signif(2*pt(-abs(t), qd), 3), "\n")

})
try({
cat("\n## [reg 24, 25] D  DearBegg() (coordinate-wise optimisation) on the education data\n")
r <- tc(DearBegg(y, u, trace=FALSE)); b <- ref(y, u)
cat(sprintf("DearBegg: theta %.5f sigma %.5f loglik %.5f w %s\nmulti-start reference (nlminb, same likelihood): theta %.5f sigma %.5f loglik %.5f w %s\n", r$theta, r$sigma, r$loglik, paste(round(r$w,4), collapse=" "), b$theta, b$sigma, b$ll, paste(round(b$w,4), collapse=" ")))
cat("-- units: y*c, u*c (expect theta/c, sigma/c, w and loglik + n*log(c) unchanged) --\n")
for (cc in c(1e-4,1e-2,.1,10,30,1e3)) { r <- tc(DearBegg(y*cc, u*cc, trace=FALSE)); if (iserr(r)) { cat("c =", cc, "ERROR:", r$err, "\n"); next }
  cat(sprintf("c=%-6g theta/c %.5f sigma/c %.5f loglik+n*log(c) %.4f w %s\n", cc, r$theta/cc, r$sigma/cc, r$loglik + length(y)*log(cc), paste(round(r$w,3), collapse=" "))) }
r <- tc(DearBegg(-y, u, trace=FALSE)); cat(sprintf("mirrored (-y): theta %.5f sigma %.5f loglik %.5f w %s\n", r$theta, r$sigma, r$loglik, paste(round(r$w,3), collapse=" ")))
o <- c(3,7,1,10,5,2,9,4,8,6); r <- tc(DearBegg(y[o], u[o], trace=FALSE)); cat(sprintf("rows reordered: theta %.5f sigma %.5f loglik %.5f\n", r$theta, r$sigma, r$loglik))
r <- tc(DearBegg(y + 15, u, trace=FALSE)); cat("all effects + 15 (e.g. a mean on a 0-100 scale; mean y =", mean(y) + 15, "): theta =", if (iserr(r)) r$err else r$theta, "\n")
cat("-- small n, zero effect, duplicates --\n")
for (n in 2:5) { r <- tc(DearBegg(y[1:n], u[1:n], trace=FALSE)); cat("n =", n, ":", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta,4), "sigma", round(r$sigma,4), "w", paste(round(r$w,3), collapse=" ")), "\n") }
r <- tc(DearBegg(c(0, y[-1]), u, trace=FALSE)); cat("one y = 0:", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta,5), "w", paste(round(r$w,3), collapse=" ")), "\n")
r <- tc(DearBegg(c(y, y[1:3]), c(u, u[1:3]), trace=FALSE)); cat("3 duplicated studies:", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta,5), "w", paste(round(r$w,3), collapse=" ")), "\n")
yy <- passive_smoking$lnRR; uu <- passive_smoking$selnRR
r <- tc(DearBegg(yy, uu, trace=FALSE)); b2 <- ref(yy, uu, nst=6); cat(sprintf("passive smoking (n=37): DearBegg theta %.5f sigma %.5f loglik %.5f | reference theta %.5f sigma %.5f loglik %.5f\n", r$theta, r$sigma, r$loglik, b2$theta, b2$sigma, b2$ll))
cat("  DearBegg w :", round(r$w, 3), "\n  reference w:", round(b2$w, 3), "\n")
cat("sum of the log-weight multiplicities lambda (lam = 2):", sum(c(2, rep(2, 19-2), 1 + 37 %% 2)), "for n = 37 ;", sum(c(2, rep(2, 6-2), 1)), "for n = 10\n")

})
try({
cat("\n## [reg 26, 27] E  effectBias(): E[Y_i - theta | published] by direct numerical integration vs the function\n")
if (!iserr(r <- tc(DearBegg(y, u, trace=FALSE)))) { eta <- sqrt(r$sigma^2 + r$u^2); eb <- effectBias(r$y, r$u, r$w, r$theta, eta)$dat; k <- length(r$w); ts <- abs(r$y)/r$u
  wfun <- function(x, ui) { z <- abs(x)/ui; j <- findInterval(z, ts[2*(1:(k-1))]) + 1; r$w[j] }
  direct <- sapply(seq_along(r$y), function(i) { br <- sort(c(-Inf, -ts[2*(1:(k-1))]*r$u[i], ts[2*(1:(k-1))]*r$u[i], Inf)); num <- den <- 0; for (j in 1:(length(br)-1)) { num <- num + integrate(function(x) (x - r$theta)*wfun(x, r$u[i])*dnorm(x, r$theta, eta[i]), br[j], br[j+1])$value; den <- den + integrate(function(x) wfun(x, r$u[i])*dnorm(x, r$theta, eta[i]), br[j], br[j+1])$value }; num/den })
  print(cbind(eb[, c("y","u","bias")], direct.integration=round(direct, 4), sign.agrees=sign(eb[,"bias"]) == sign(direct)))
  o <- order(education$i); eb2 <- tc(effectBias(y, u, r$w, r$theta, sqrt(r$sigma^2 + u^2))); cat("called with the ORIGINAL data order (y, u as given to DearBegg) instead of res$y, res$u: bias =", if (iserr(eb2)) eb2$err else paste(eb2$dat[, "bias"], collapse=" "), "\n   same studies from the sorted call: ", paste(eb[match(round(y, 4), eb[, "y"]), "bias"], collapse=" "), "\n") }

})
try({
cat("\n## [reg 24, 28] M  DearBeggMonotone() (differential evolution): seed dependence, units, mirror, against a deterministic constrained optimum of the same likelihood\n")
if (HAVE_DE) {
  mono <- function(y, u, seed, ...) { set.seed(seed); tm <- system.time(r <- quiet(tc(DearBeggMonotone(y, u, trace=FALSE, ...))))[3]; r$time <- tm; r }
  show <- function(lab, r, cc=1, n=length(r$y)) cat(sprintf("%-34s theta/c %9.5f sigma/c %8.5f loglik+n*log(c) %10.4f  min w %.4f  monotone %s  (%.0f s)\n", lab, r$theta/cc, r$sigma/cc, r$loglik + n*log(cc), min(r$w), all(diff(r$w) >= 0), r$time))
  bm <- ref(y, u, mono=TRUE, nst=20); cat(sprintf("education, reference monotone optimum (nlminb, 20 starts): theta %.5f sigma %.5f loglik %.4f w %s\n", bm$theta, bm$sigma, bm$ll, paste(round(bm$w, 4), collapse=" ")))
  for (s in c(1, 2, 3, 1977)) { r <- mono(y, u, s); if (iserr(r)) cat("seed", s, "ERROR:", r$err, "\n") else show(paste("education default, seed", s), r) }
  r <- mono(y, u, 1977, maxiter=1000, CR=1); if (!iserr(r)) { show("help example (seed 1977, CR=1)", r); cat("   w:", round(r$w, 4), "\n") }
  for (cc in c(1e-4, 1e-2, 10, 100, 1e3)) { r <- mono(y*cc, u*cc, 1); if (iserr(r)) cat("c =", cc, "ERROR:", r$err, "\n") else show(paste0("education * ", cc, ", seed 1"), r, cc) }
  r <- mono(-y, u, 1); if (!iserr(r)) show("education mirrored (-y), seed 1", r)
  r <- mono(y + 25, u, 1); if (!iserr(r)) cat(sprintf("education + 25 (mean y = %.2f): theta %.4f sigma %.4f (search box for theta is [-20, 20])\n", mean(y) + 25, r$theta, r$sigma)) else cat("education + 25: ERROR:", r$err, "\n")
  for (n in 2:4) { r <- mono(y[1:n], u[1:n], 1); cat("n =", n, ":", if (iserr(r)) paste("ERROR:", r$err) else paste("theta", round(r$theta, 4), "w", paste(round(r$w, 3), collapse=" ")), "\n") }
  bm2 <- ref(yy, uu, mono=TRUE, nst=8); cat(sprintf("passive smoking (n=37, 21 parameters), reference monotone optimum: theta %.5f sigma %.5f loglik %.4f\n   w %s\n", bm2$theta, bm2$sigma, bm2$ll, paste(round(bm2$w, 3), collapse=" ")))
  for (s in 1:3) { r <- mono(yy, uu, s); if (iserr(r)) cat("seed", s, "ERROR:", r$err, "\n") else { show(paste("passive smoking default, seed", s), r); cat("   w:", round(r$w, 3), "\n") } }
  r <- mono(yy, uu, 1, maxiter=2000, CR=1); if (!iserr(r)) show("help example (seed 1, 2000, CR=1)", r)
} else cat("skipped: DEoptim not available here\n")
})
stamp("selectMeta: confidence interval and selection test (reg 29-31)")
try({
cat("\n==== [reg 29, 30, 31] rw_s_b: selectMeta 1.0.9 - DearBeggMonotoneCItheta() and DearBeggMonotonePvalSelection() (education data, 10 studies) ====\n")
T00 <- proc.time()[3]; el <- function() round(proc.time()[3] - T00)
y <- education$theta; u <- sqrt(2/education$N); n <- length(y); k <- 1 + floor(n/2)
if (HAVE_DE) {
  bm <- ref(y, u, mono=TRUE, nst=20); cat(sprintf("reference monotone optimum (nlminb, 20 starts): theta %.5f sigma %.5f loglik %.4f\n", bm$theta, bm$sigma, bm$ll))
  ## deterministic profile likelihood for theta under the monotone constraint
  prof <- function(th, nst=8) { set.seed(1); best <- Inf; f <- function(p) { v <- tryCatch(-ll(c(rev(cumprod(rev(p[1:k]))), th, p[k+1]), y, u), error=function(e) 1e10); if (!is.finite(v)) 1e10 else v }
    for (i in 1:nst) { st <- if (i == 1) c(pmin(pmax(c(bm$w[-k]/bm$w[-1], bm$w[k]), 1e-6), 1), bm$sigma) else c(runif(k-1, .5, 1), runif(1, .3, 1), runif(1, 0, 1)); o <- nlminb(st, f, lower=c(rep(1e-8, k), 0), upper=c(rep(1, k), Inf), control=list(iter.max=3000, eval.max=6000, rel.tol=1e-13)); best <- min(best, o$objective) }; -best }
  g <- function(th) prof(th) - bm$ll + .5*qchisq(.95, 1)
  lo <- tryCatch(uniroot(g, c(bm$theta - 3, bm$theta), tol=1e-6)$root, error=function(e) NA); up <- tryCatch(uniroot(g, c(bm$theta, bm$theta + 3), tol=1e-6)$root, error=function(e) NA)
  cat(sprintf("reference 95%% profile-likelihood interval for theta: %.4f to %.4f   [%d s]\n", lo, up, el()))
  set.seed(1977); res.edu <- quiet(DearBeggMonotone(y, u, lam=2, maxiter=1000, CR=1, trace=FALSE)); cat(sprintf("DearBeggMonotone as in the help (seed 1977, CR = 1): theta %.5f sigma %.5f loglik %.4f\n", res.edu$theta, res.edu$sigma, res.edu$loglik))
  cat("-- DearBeggProfileLL(z, res) = profile loglik(z) - loglik(max) + 1.92, evaluated repeatedly at the same z (its root is the CI limit) --\n")
  for (z in c(lo, up)) if (is.finite(z)) { vals <- sapply(1:4, function(s) { set.seed(s); DearBeggProfileLL(z, res.edu, lam=2) }); cat(sprintf("z = %.4f (a reference limit, exact value 0): %s   [%d s]\n", z, paste(round(vals, 4), collapse=" "), el())) }
  cat("-- DearBeggMonotoneCItheta(res.edu): same fitted object, different RNG seeds --\n")
  for (s in 1:3) { set.seed(s); tm <- system.time(ci <- quiet(tc(DearBeggMonotoneCItheta(res.edu, lam=2, conf.level=.95))))[3]; cat(sprintf("seed %d: %s   (%.0f s) [%d s]\n", s, if (iserr(ci)) paste("ERROR:", ci$err) else paste(round(ci$ci.theta, 4), collapse=" to "), tm, el())) }
  cat("-- the maxiter argument of DearBeggMonotoneCItheta (documented: iterations of the differential evolution; it is passed to uniroot(), whose own argument is called maxiter) --\n")
  cat("'maxiter' is a formal argument of uniroot():", "maxiter" %in% names(formals(uniroot)), "\n")
  set.seed(1); tm <- system.time(ci5 <- quiet(tc(DearBeggMonotoneCItheta(res.edu, lam=2, maxiter=5))))[3]; cat(sprintf("maxiter = 5: %s (%.0f s; a 5-iteration DE would take well under 1 s per evaluation) ; warnings: %s   [%d s]\n", if (iserr(ci5)) paste("ERROR:", ci5$err) else paste(round(ci5$ci.theta, 4), collapse=" to "), tm, paste(unique(attr(ci5, "warn")), collapse=" | "), el()))
  cat("-- data in other units: y*50, u*50 (theta-hat*50 is beyond the fixed search box [-20, 20]) --\n")
  set.seed(1); r50 <- quiet(tc(DearBeggMonotone(y*50, u*50, trace=FALSE))); if (iserr(r50)) cat("DearBeggMonotone ERROR:", r50$err, "\n") else { cat(sprintf("DearBeggMonotone: theta/50 %.5f sigma/50 %.5f (theta = %.3f)\n", r50$theta/50, r50$sigma/50, r50$theta))
    set.seed(1); ci <- quiet(tc(DearBeggMonotoneCItheta(r50, lam=2))); cat("DearBeggMonotoneCItheta:", if (iserr(ci)) paste("ERROR:", ci$err) else paste(round(ci$ci.theta/50, 4), collapse=" to "), sprintf("  (reference, rescaled: %.4f to %.4f) [%d s]\n", lo, up, el())) }

  cat("\n-- DearBeggMonotonePvalSelection(): null data are generated with rPval() --\n")
  w <- 1/u^2; th.fe <- sum(w*y)/sum(w); Q <- sum(w*(y - th.fe)^2); tau2 <- max(0, (Q - (n-1))/(sum(w) - sum(w^2)/sum(w))); ws <- 1/(u^2 + tau2); theta0 <- sum(ws*y)/sum(ws); sigma0 <- sqrt(tau2)
  cat(sprintf("null parameters (DerSimonian-Laird): theta0 %.4f sigma0 %.4f\n", theta0, sigma0)); MI <- 200
  set.seed(5); t1 <- system.time(r1 <- quiet(DearBeggMonotone(y, u, maxiter=MI, trace=FALSE)))[3]; cat(sprintf("one DearBeggMonotone run with maxiter = %d: %.1f s, loglik %.4f (reference %.4f)\n", MI, t1, r1$loglik, bm$ll))
  M <- max(20, min(120, floor(240/t1))); cat("M =", M, "\n")
  pA <- quiet(tc(DearBeggMonotonePvalSelection(y, u, theta0, sigma0, lam=2, M=M, maxiter=MI)))
  if (iserr(pA)) cat("ERROR:", pA$err, "\n") else { eta0 <- sqrt(u^2 + sigma0^2)
    cat(sprintf("package: p-value %.3f, T0 = min(w) = %.4f, simulated T: mean %.4f, quartiles %s   [%d s]\n", pA$pval, pA$T0, mean(pA$Ti), paste(round(quantile(pA$Ti, c(.25,.5,.75)), 4), collapse=" "), el()))
    cat("simulated null effects (ran.num), per study over the", M, "replicates: sd / sqrt(u^2+sigma0^2) =", round(apply(pA$ran.num, 1, sd)/eta0, 2), " ; pooled", round(sqrt(mean(apply(pA$ran.num, 1, var)/eta0^2)), 3), "(should be 1)\n")
    cat("   share of simulated effects below 0:", round(mean(pA$ran.num < 0), 3), " expected", round(mean(pnorm(-theta0/eta0)), 3), "\n")
    Tb <- rep(NA, M); for (i in 1:M) { seed0 <- (i + 10)^2; set.seed(seed0 + 5e5); yi <- rnorm(n, theta0, eta0); set.seed(seed0); e <- quiet(tc(DearBeggMonotone(y=yi, u=u, lam=2, maxiter=MI, CR=.9, NP=NA, trace=FALSE))); if (!iserr(e)) Tb[i] <- min(e$w) }
    cat(sprintf("same procedure with null effects drawn as rnorm(theta0, sqrt(u^2+sigma0^2)): p-value %.3f, simulated T: mean %.4f, quartiles %s   [%d s]\n", (1 + sum(Tb <= pA$T0, na.rm=TRUE))/(1 + sum(!is.na(Tb))), mean(Tb, na.rm=TRUE), paste(round(quantile(Tb, c(.25,.5,.75), na.rm=TRUE), 4), collapse=" "), el()))
    cat("two-sample tests of the two simulated null distributions of T: KS p =", signif(suppressWarnings(ks.test(pA$Ti, Tb)$p.value), 3), "; Wilcoxon p =", signif(suppressWarnings(wilcox.test(pA$Ti, Tb)$p.value), 3), "\n")
    t0s <- sapply(1:4, function(s) { set.seed(s); min(quiet(DearBeggMonotone(y=y, u=u, lam=2, maxiter=MI, CR=1, trace=FALSE))$w) }); cat("T0 (observed statistic; the function computes it with CR = 1 and no seed) for seeds 1-4:", round(t0s, 4), " => p-values", paste(round(sapply(t0s, function(t0) (1 + sum(pA$Ti <= t0))/(1 + length(pA$Ti))), 3), collapse=" "), sprintf("  [%d s]\n", el())) }
  cat("\n-- a meta-analysis with one large study (z about 10) --\n")
  y2 <- c(y, .30); u2 <- c(u, .03); r <- quiet(tc(DearBeggMonotonePvalSelection(y2, u2, theta0=.3, sigma0=.05, lam=2, M=2, maxiter=20))); cat("DearBeggMonotonePvalSelection(education + one study y = .30, u = .03; theta0 = .3, sigma0 = .05):", if (iserr(r)) paste("ERROR:", r$err) else paste("ran; simulated effects of the large study:", paste(round(r$ran.num[11, ], 4), collapse=" "), "(expected about N(.30, .058))"), sprintf("  [%d s]\n", el()))
} else cat("skipped: DEoptim not available here\n")
})
stamp("end")
