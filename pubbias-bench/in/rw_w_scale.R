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
RSC <- 300
cat("\n==== rw_w_scale: is weightfunct() invariant to the unit of the effect size? ====\n")
set.seed(20261224)
k <- 40; v <- runif(k, .01, .2); eff <- rnorm(k, .3, sqrt(v + .04)); p1 <- 1 - pnorm(eff/sqrt(v)); keep <- p1 < .025 | runif(k) < .5; eff <- eff[keep]; v <- v[keep]; k <- length(eff)
cat("\n## A. one data set (k =", k, "), effect*c and v*c^2. Columns are back-scaled, so every row should be identical.\n")
tg <- tight(eff, v); cat(sprintf("tight optimum of weightr's likelihood: tau2=%.6g mu=%.6g w=%.6g se(mu)=%.6g nll=%.6f\n", tg$par[1], tg$par[2], tg$par[3], tg$se[2], tg$nll))
sm <- selmodel(rma(eff, v, method="ML"), type="stepfun", steps=.025); cat(sprintf("metafor selmodel:                       tau2=%.6g mu=%.6g w=%.6g se(mu)=%.6g\n", sm$tau2, c(sm$beta), sm$delta[2], sm$se))
for (cc in c(1e-4, 1e-2, .1, .3, 1, 10, 100, 1e3)) { f <- wf(eff*cc, v*cc^2)
  if (iserr(f)) { cat(sprintf("c=%-6g ERROR: %s\n", cc, f$err)); next }
  cat(sprintf("c=%-6g unadj tau2=%.5g mu=%.5g | adj tau2=%.5g mu=%.5g w=%.5g se(mu)=%.5g | LRT=%.4f | optim conv %d/%d, iterations %d/%d, nll gap to tight %.3g\n", cc, f$unadj_est[1]/cc^2, f$unadj_est[2]/cc,
     f$adj_est[1]/cc^2, f$adj_est[2]/cc, f$adj_est[3], f$adj_se[2]/cc, 2*abs(f$output_unadj$value - f$output_adj$value), f$output_unadj$convergence, f$output_adj$convergence,
     f$output_unadj$counts[1], f$output_adj$counts[1], f$output_adj$value - k*log(cc) - tg$nll)) }
cat("\n## B. cause of the error: optim(hessian=TRUE) differentiates with fixed absolute steps ndeps = 1e-3 and ignores the lower bound,\n##    so the likelihood is evaluated at tau2 - 0.002 < -min(v)  => sqrt(negative) => 'non-finite finite-difference value'\n")
y <- c(.05,.03,.06,.02,.05,.04,.07,.03); se <- c(.02,.03,.04,.02,.04,.03,.04,.02)
f <- wf(y, se^2); cat("8 log odds ratios, SE .02-.04 (min v =", min(se^2), "): ", if (iserr(f)) paste("ERROR:", f$err) else "ran", "\n")
f <- wf(y*10, (se*10)^2); cat("same data multiplied by 10: ", if (iserr(f)) paste("ERROR:", f$err) else sprintf("ran, adj mu/10 = %.5f, unadj mu/10 = %.5f", f$adj_est[2]/10, f$unadj_est[2]/10), "\n")
cat("rma(y, se^2, method='ML') on the same data: mu =", round(c(rma(y, se^2, method="ML")$beta), 5), "\n")
cat("\n## C. realistic scales: 300 data sets per scenario from the 3-parameter selection model (k = 30, weight .3 for one-sided p > .025).\n")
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
