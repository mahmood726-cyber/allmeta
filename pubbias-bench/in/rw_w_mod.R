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
RMOD <- 200
cat("\n==== rw_w_mod: weightfunct() with a moderator on its natural scale (publication year, sample size) ====\n")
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
