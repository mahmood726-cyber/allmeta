# rf lane: reproduction script for rf_register.csv (metafor 5.2-1 publication-bias functions, metaviz 0.4.0)
# Run on pc2: R 4.6.0, CRAN binaries. Each block prints observed vs expected for one register No.
library(metafor); library(numDeriv)
cat("metafor", as.character(packageVersion("metafor")), "; metaviz", tryCatch(as.character(packageVersion("metaviz")), error=function(e) "not installed"), ";", R.version.string, "\n")
BODY <- r"---(
tc <- function(expr) withCallingHandlers(tryCatch(expr, error=function(e) {cat("  ERROR:", conditionMessage(e), "\n"); NULL}), warning=function(w) {cat("  WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")})
tl <- function(expr, s=45) { setTimeLimit(elapsed=s, transient=TRUE); on.exit(setTimeLimit(elapsed=Inf, transient=FALSE)); expr }
no <- function(n, s) cat("\n==================== No ", n, ": ", s, " ====================\n", sep="")
pr <- function(lbl, s, cc=1) if (!is.null(s)) cat(sprintf("%-34s b=%.6f se=%s tau2=%.6f se.tau2=%s delta=%s se.d=%s ll=%.5f LRT=%.4f p=%.4g\n", lbl, s$beta[1]/cc, format(s$se[1]/cc, digits=6), s$tau2/cc^2, format(s$se.tau2/cc^2, digits=6), paste(format(s$delta, digits=6), collapse=","), paste(format(s$se.delta, digits=5), collapse=","), s$ll, s$LRT, s$LRTp))
# own step-function likelihood (alternative = greater); par = c(beta, tau2, delta[-1])
cumP <- function(mu, sd, sei, steps) sapply(steps, function(s) if (s >= 1) rep(1, length(sei)) else pnorm((qnorm(s, lower.tail=FALSE)*sei - mu)/sd, lower.tail=FALSE))
myll <- function(par, yi, vi, steps, dfix=NULL, sub=rep(TRUE,length(yi))) { beta <- par[1]; tau2 <- par[2]; if (tau2 < 0) return(-1e10); delta <- if (is.null(dfix)) c(1, par[-(1:2)]) else dfix; if (any(delta < 0)) return(-1e10)
  sei <- sqrt(vi); sd <- sqrt(vi+tau2); pv <- pnorm(yi/sei, lower.tail=FALSE); grp <- sapply(pv, function(q) which(q <= steps)[1]); cp <- cumP(beta, sd, sei, steps); P <- cp - cbind(0, cp[,-ncol(cp),drop=FALSE])
  A <- c(P %*% delta); l <- dnorm(yi, beta, sd, log=TRUE); l[sub] <- l[sub] + log(delta[grp[sub]]) - log(A[sub]); sum(l) }
myfit <- function(yi, vi, steps, ...) { nd <- length(steps)-1; best <- NULL; s2 <- var(yi)
  for (s in list(c(sum(yi/vi)/sum(1/vi), .01*s2, rep(1,nd)), c(0, s2, rep(.2,nd)), c(mean(yi), s2/10, rep(3,nd)), c(mean(yi)/2, s2/3, rep(.05,nd)))) {
    o <- tryCatch(nlminb(s, function(q) -myll(q, yi, vi, steps, ...), lower=c(-Inf, 0, rep(0,nd)), upper=c(Inf, Inf, rep(100,nd)), scale=1/c(sd(yi), s2, rep(1,nd)), control=list(eval.max=5000, iter.max=5000, rel.tol=1e-14, x.tol=1e-12)), error=function(e) NULL)
    if (!is.null(o) && (is.null(best) || o$objective < best$objective)) best <- o }; best }
myse <- function(o, yi, vi, steps, cc) { H <- hessian(function(q) -myll(q*c(cc, cc^2, rep(1, length(q)-2)), yi, vi, steps), o$par/c(cc, cc^2, rep(1, length(o$par)-2))); tryCatch(sqrt(diag(solve(H))), error=function(e) rep(NA, length(o$par))) }
gen <- function(k, mu=.2, tau2=.03, d=.2, seed=1, vr=c(.01,.2)) { set.seed(seed); y <- v <- numeric(0); while (length(y) < k) { vi <- runif(1, vr[1], vr[2]); yi <- rnorm(1, mu, sqrt(vi+tau2)); if (yi/sqrt(vi) > qnorm(.975) || runif(1) < d) { y <- c(y, yi); v <- c(v, vi) } }; data.frame(yi=y, vi=v) }
dat <- gen(30, seed=1)     # 30 studies, SE 0.10-0.45, simulated under a 3PSM (mu .2, tau2 .03, delta .2)
set.seed(42); vi0 <- runif(30, .01, .2); yi0 <- rnorm(30, .2, sqrt(vi0 + .03))   # 30 studies, no selection

no(1, "selmodel(): estimates, LRT and SEs change with the unit of the effect size (default optimiser)")
cat("Same data multiplied by c (yi*c, vi*c^2); everything is scaled back, so every line should be identical. 3PSM, steps=.025.\n")
for (cc in c(1, .1, .01, .001, 100, 1000)) { yi <- dat$yi*cc; vi <- dat$vi*cc^2; cat(sprintf("c=%g (study SEs %.3g to %.3g)\n", cc, min(sqrt(vi)), max(sqrt(vi))))
  s <- tc(selmodel(rma(yi, vi, method="ML"), type="stepfun", steps=.025)); pr("  selmodel default", s, cc)
  o <- myfit(yi, vi, c(.025,1)); se <- myse(o, yi, vi, c(.025,1), cc); cat(sprintf("%-34s b=%.6f se=%.6f tau2=%.6f se.tau2=%.6f delta=%.6f se.d=%.5f ll=%.5f\n", "  expected (own ML, multi-start)", o$par[1]/cc, se[1], o$par[2]/cc^2, se[2], o$par[3], se[3], -o$objective))
  if (!is.null(s)) cat(sprintf("  log-likelihood of selmodel's estimates is %.4f below the maximum\n", -o$objective - myll(c(s$beta[1], s$tau2, s$delta[2]), yi, vi, c(.025,1))))
  s2 <- tc(selmodel(rma(yi, vi, method="ML"), type="stepfun", steps=.025, control=list(optimizer="nlminb"))); pr("  selmodel, optimizer='nlminb'", s2, cc) }
cat("Second data set (no selection, k=30), c = 1 and 1000:\n"); for (cc in c(1, 1000)) { s <- tc(selmodel(rma(yi0*cc, vi0*cc^2, method="ML"), type="stepfun", steps=.025)); pr(paste0("  selmodel default c=", cc), s, cc); o <- myfit(yi0*cc, vi0*cc^2, c(.025,1)); cat(sprintf("  expected: b=%.6f tau2=%.6f delta=%.6f ll=%.5f ; unadjusted ML estimate/c = %.6f\n", o$par[1]/cc, o$par[2]/cc^2, o$par[3], -o$objective, rma(yi0*cc, vi0*cc^2, method="ML")$beta[1]/cc)) }

no(2, "selmodel(): standard errors from the numerical Hessian are wrong on small-scale data even where the estimates are right")
cat("3PSM fitted with optimizer='nlminb' (estimates agree with own ML, see No 1); SEs scaled back; expected = SEs at c=1.\n")
for (cc in c(1, .01, .001, 1e-4)) { yi <- dat$yi*cc; vi <- dat$vi*cc^2; s <- tc(selmodel(rma(yi, vi, method="ML"), type="stepfun", steps=.025, control=list(optimizer="nlminb"))); pr(paste0("  c=", cc), s, cc) }

no(3, "selmodel(), continuous selection functions: results change with the unit, including wrong SEs and a spurious LRT, without warning")
wfun <- list(halfnorm=function(p, d) exp(-d*p^2), negexp=function(p, d) exp(-d*p), power=function(p, d) (1-p)^d)
llc <- function(q, yi, vi, ty) { mu <- q[1]; t2 <- q[2]; d <- q[3]; if (t2 < 0 || d < 0) return(-1e10); s <- 0; for (i in seq_along(yi)) { sd <- sqrt(vi[i]+t2); sei <- sqrt(vi[i])
  A <- tryCatch(integrate(function(y) wfun[[ty]](pnorm(y/sei, lower.tail=FALSE), d)*dnorm(y, mu, sd), mu-10*sd, mu+10*sd, rel.tol=1e-9, subdivisions=1000L, stop.on.error=FALSE)$value, error=function(e) NA); if (is.na(A) || A <= 0) return(-1e10)
  s <- s + log(wfun[[ty]](pnorm(yi[i]/sei, lower.tail=FALSE), d)) + dnorm(yi[i], mu, sd, log=TRUE) - log(A) }; s }
own <- function(yi, vi, ty, cc) { best <- NULL; for (st in list(c(.08*cc, .06*cc^2, .01), c(-.18*cc, .09*cc^2, 1.9), c(0, .05*cc^2, .5))) { o <- tryCatch(nlminb(st, function(q) -llc(q, yi, vi, ty), lower=c(-Inf,0,0), upper=c(Inf,Inf,100), scale=c(1/cc, 1/cc^2, 1), control=list(rel.tol=1e-12)), error=function(e) {cat("   (own fit start failed:", conditionMessage(e), ")\n"); NULL}); if (!is.null(o) && (is.null(best) || o$objective < best$objective)) best <- o }
  if (is.null(best)) return(NULL); H <- tryCatch(hessian(function(q) -llc(q*c(cc, cc^2, 1), yi, vi, ty), best$par/c(cc, cc^2, 1)), error=function(e) NULL); se <- tryCatch(sqrt(diag(solve(H))), error=function(e) rep(NA,3), warning=function(w) rep(NA,3))
  cat(sprintf("%-34s b=%.6f se=%.6f tau2=%.6f se.tau2=%.6f delta=%.6f se.d=%.5f ll=%.5f\n", "  expected (own ML, finite-range integration)", best$par[1]/cc, se[1], best$par[2]/cc^2, se[2], best$par[3], se[3], -best$objective)); best }
for (case in list(list("negexp", 1), list("negexp", .01), list("power", 1), list("power", .1), list("halfnorm", 1), list("halfnorm", .001))) { ty <- case[[1]]; cc <- case[[2]]; yi <- yi0*cc; vi <- vi0*cc^2; cat(sprintf("%s, c=%g (study SEs %.3g to %.3g)\n", ty, cc, min(sqrt(vi)), max(sqrt(vi))))
  s <- tc(tl(selmodel(rma(yi, vi, method="ML"), type=ty))); pr("  selmodel", s, cc); o <- own(yi, vi, ty, cc); if (!is.null(s)) cat(sprintf("  own log-likelihood at selmodel's estimates: %.5f ; log-likelihood of the model without selection: %.5f\n", llc(c(s$beta[1], s$tau2, s$delta), yi, vi, ty), c(logLik(rma(yi, vi, method="ML"))))) }
cat("negexp with steps=.025, c = 1 and 10 (SE scaled back should be equal):\n"); for (cc in c(1,10)) { s <- tc(tl(selmodel(rma(yi0*cc, vi0*cc^2, method="ML"), type="negexp", steps=.025))); pr(paste0("  selmodel c=", cc), s, cc) }
cat("Cause shown directly: integrate() over (-Inf, Inf), as used for the normalising constant, on a normal density (true value 1):\n")
for (p in list(c(0,.3), c(2e-4,3e-4), c(2e-5,3e-5), c(.05,.001), c(5,.1))) cat(sprintf("  mean %g, sd %g: %s\n", p[1], p[2], tryCatch(format(integrate(function(y) dnorm(y, p[1], p[2]), -Inf, Inf, rel.tol=.Machine$double.eps^.25)$value, digits=6), error=function(e) conditionMessage(e))))

no(4, "selmodel(subset=) on a model not fitted with ML (rma default is REML): wrong studies or an error")
set.seed(1); k <- 40; ds <- data.frame(vi=runif(k,.01,.2)); ds$yi <- rnorm(k,.2,sqrt(ds$vi+.03)); ds$prereg <- rep(c(0,1),c(25,15))
ds2 <- ds; ds2$yi[c(2,5)] <- NA; resML2 <- suppressWarnings(rma(yi, vi, data=ds2, method="ML")); resRE2 <- suppressWarnings(rma(yi, vi, data=ds2)); idx <- which(ds2$prereg==0)
a <- tc(selmodel(resML2, type="stepfun", steps=.025, subset=idx)); pr("ML object, numeric subset", a); cat("   studies under selection:", a$k1, "\n")
b <- tc(selmodel(resRE2, type="stepfun", steps=.025, subset=idx)); pr("REML object, same call", b); cat("   studies under selection:", b$k1, " (expected 23: 25 non-preregistered minus 2 with missing yi)\n")
ok <- !is.na(ds2$yi); o <- myfit(ds2$yi[ok], ds2$vi[ok], c(.025,1), sub=(ds2$prereg==0)[ok]); cat("   expected (own ML, correct subset): b, tau2, delta, ll:", format(c(o$par, -o$objective), digits=7), "\n")
wrong <- rep(FALSE, sum(ok)); wrong[idx] <- TRUE; o <- myfit(ds2$yi[ok], ds2$vi[ok], c(.025,1), sub=wrong); cat("   own ML when the indices are applied after the NA rows were dropped: ", format(c(o$par, -o$objective), digits=7), "\n")
cat("REML object, logical subset of the original length: "); invisible(tc(selmodel(resRE2, type="stepfun", steps=.025, subset=ds2$prereg==0)))
cat("REML object, subset given by a variable of the data frame (as in the help example): "); x <- tc(selmodel(rma(yi, vi, data=ds), type="stepfun", steps=.025, subset=prereg==0)); cat("ML object, same call: "); x <- tc(selmodel(rma(yi, vi, data=ds, method="ML"), type="stepfun", steps=.025, subset=prereg==0)); if (!is.null(x)) cat("works, k1 =", x$k1, "\n")
cat("rma(subset=1:30) REML object, selmodel(subset=c(1:10,31:40)): "); x <- tc(selmodel(rma(yi, vi, data=ds, subset=1:30), type="stepfun", steps=.025, subset=c(1:10,31:40))); cat("ML object: k1 =", tc(selmodel(rma(yi, vi, data=ds, subset=1:30, method="ML"), type="stepfun", steps=.025, subset=c(1:10,31:40)))$k1, "\n")

no(5, "confint() and profile() of a selection model fitted with subset= ignore the subset")
resML <- rma(yi, vi, data=ds, method="ML"); s1 <- selmodel(resML, type="stepfun", steps=.025, subset=prereg==0); s0 <- selmodel(resML, type="stepfun", steps=.025)
ci1 <- tc(confint(s1, delta=2)); ci0 <- tc(confint(s0, delta=2)); cat("model with subset:    delta", s1$delta[2], " confint:", ci1$random[1,2:3], "\n"); cat("model without subset: delta", s0$delta[2], " confint:", ci0$random[1,2:3], "\n")
prof <- function(dv, sub) { o <- nlminb(c(.2,.03), function(q) -myll(c(q, dv), ds$yi, ds$vi, c(.025,1), sub=sub), lower=c(-Inf,0), control=list(rel.tol=1e-14)); -o$objective }
sub <- ds$prereg==0; o <- myfit(ds$yi, ds$vi, c(.025,1), sub=sub); f <- function(dv) 2*(-o$objective - prof(dv, sub)) - qchisq(.95,1); cat("expected profile-likelihood CI for the model with subset (own):", uniroot(f, c(1e-6, o$par[3]), tol=1e-10)$root, uniroot(f, c(o$par[3], 100), tol=1e-10)$root, "\n")
cat("LRT minus critical value at the estimate itself (must be -3.8415): with subset", metafor:::.profile.rma.uni.selmodel(s1$delta[2], obj=s1, comp="delta", delta.pos=2, confint=TRUE, objective=qchisq(.95,1)), "; without subset", metafor:::.profile.rma.uni.selmodel(s0$delta[2], obj=s0, comp="delta", delta.pos=2, confint=TRUE, objective=qchisq(.95,1)), "\n")
pdf(NULL); p1 <- tc(profile(s1, delta=2, steps=5, progbar=FALSE, plot=FALSE)); if (!is.null(p1)) cat("profile(): largest profiled log-likelihood", max(p1$ll, na.rm=TRUE), " vs log-likelihood of the fitted model", s1$ll, "\n")

no(6, "selmodel(type='stepfun', delta=) with a fixed first weight other than 1: likelihood not normalised")
r <- rma(yi, vi, data=dat, method="ML"); cat("Weights (1,.5,.1), (.5,.25,.05) and (2,1,.2) describe the same selection function; expected: identical estimates.\n")
for (dl in list(c(1,.5,.1), c(.5,.25,.05), c(2,1,.2))) { a <- tc(selmodel(r, type="stepfun", steps=c(.025,.5,1), delta=dl)); pr(paste("  delta =", paste(dl, collapse=", ")), a) }
o <- nlminb(c(.2,.03), function(q) -myll(q, dat$yi, dat$vi, c(.025,.5,1), dfix=c(.5,.25,.05)), lower=c(-Inf,0), control=list(rel.tol=1e-14)); cat("  expected for all three (own ML): b, tau2:", format(o$par, digits=7), "\n")
a <- tc(selmodel(r, type="stepfun", steps=c(.025,1), delta=c(.5,NA))); cat("  delta=c(.5, NA): reported delta", a$delta, " (3PSM estimate with first weight 1:", selmodel(r, type="stepfun", steps=.025)$delta[2], ")\n")

no(7, "selmodel(type='truncest'): returned cut point and estimates are not the maximum-likelihood solution")
llt <- function(q, cut) { sd <- sqrt(dat$vi+q[2]); sum(ifelse(dat$yi > cut, 0, log(q[3])) + dnorm(dat$yi, q[1], sd, log=TRUE) - log(1 - (1-q[3])*pnorm(cut, q[1], sd))) }
a <- tc(selmodel(r, type="truncest")); pr("  selmodel truncest", a); if (!is.null(a)) cat("   own log-likelihood at these estimates:", llt(c(a$beta[1], a$tau2, a$delta[1]), a$delta[2]), "\n")
best <- -Inf; for (g in sort(c(dat$yi-1e-9, dat$yi+1e-9))) { if (g < min(dat$yi)-sd(dat$yi) || g > max(dat$yi)) next; o <- nlminb(c(.2,.03,.5), function(q) -llt(q, g), lower=c(-Inf,0,0), upper=c(Inf,Inf,100)); if (-o$objective > best) { best <- -o$objective; bp <- c(o$par, g) } }; cat("   expected (own search over cut points at the data values): b, tau2, delta, cut:", format(bp, digits=6), " ll", best, "\n")

no(8, "selmodel(type=): matched as a regular expression anywhere in the name (same class as metafor register M29)")
cat("type='t' ->", tc(tl(selmodel(r, type="t", skiphes=TRUE, skiphet=TRUE)))$type, "; type='.' ->", tc(tl(selmodel(r, type=".", skiphes=TRUE, skiphet=TRUE)))$type, "; type='norm' ->", tc(tl(selmodel(r, type="norm", skiphes=TRUE, skiphet=TRUE)))$type, " (expected: an error, or a unique prefix match)\n")

no(9, "hc(): fails for confidence levels other than 95% (root search fixed to the interval 0 to 2)")
set.seed(3); y <- rnorm(20, .3, .1); v <- rep(.01,20)
for (lv in c(95,98,99)) { cat("homogeneous data, k=20, level", lv, ": "); h <- tc(hc(rma(y, v, level=lv))); if (!is.null(h)) cat("CI", h$ci.lb, h$ci.ub, "\n") }
set.seed(4); nf <- 0; for (i in 1:300) { k <- sample(4:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.2,sqrt(v+sample(c(0,.02,.1),1))); h <- tryCatch(hc(rma(y, v, level=99)), error=function(e) NULL); if (is.null(h)) nf <- nf+1 }; cat("level=99: hc() failed for", nf, "of 300 random data sets (expected 0)\n")
nf <- 0; for (i in 1:300) { k <- sample(4:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.2,sqrt(v+sample(c(0,.02,.1),1))); h <- tryCatch(hc(rma(y, v, level=95)), error=function(e) NULL); if (is.null(h)) nf <- nf+1 }; cat("level=95: failed for", nf, "of 300\n")

no(10, "trimfill(): equal sampling variances and no 'side' gives an uninformative error")
dz <- escalc(measure="ZCOR", ri=c(.1,.3,.35,.2,.5,.45,.6,.25), ni=rep(50,8)); rz <- rma(yi, vi, data=dz); cat("8 correlations, all n=50, trimfill(res): "); t <- tc(trimfill(rz)); cat("with side='left': k0 =", tc(trimfill(rz, side="left"))$k0, "\n")

no(11, "trimfill(estimator='Q0'): square root of a negative number, then an uninformative error")
rq <- rma(c(0.10,0.35,0.5,0.62,0.9,1.3), c(.0004,.04,.05,.06,.08,.1), method="EE")
for (e in c("L0","R0","Q0")) { cat(e, ": "); t <- tc(trimfill(rq, side="left", estimator=e)); if (!is.null(t)) cat("k0 =", t$k0, "\n") }
set.seed(5); nq <- 0; nl <- 0; nn <- 0; for (i in 1:1000) { k <- sample(5:30,1); v <- exp(runif(k, log(.001), log(.5))); y <- rnorm(k,.3,sqrt(v+.02)); keep <- y/sqrt(v) > rnorm(k,.5,1); if (sum(keep)<5) next; y <- y[keep]; v <- v[keep]; rr <- rma(y, v, method="EE"); nn <- nn+1
  a <- tryCatch(suppressWarnings(trimfill(rr, estimator="Q0"))$k0, error=function(e) NA); b <- tryCatch(suppressWarnings(trimfill(rr, estimator="L0"))$k0, error=function(e) NA); if (is.na(a)) nq <- nq+1; if (is.na(b)) nl <- nl+1 }
cat("simulated data sets with selection and widely varying precision (EE model):", nn, "; Q0 failed in", nq, "; L0 failed in", nl, "\n")

no(12, "trimfill(): result depends on row order when estimates are tied")
y <- c(-.2,.1,.3,.3,.3,.5,.9,1.2); v <- c(.01,.02,.03,.2,.05,.1,.2,.3)
for (o in list(1:8, c(1,2,5,4,3,6,7,8))) { t <- trimfill(rma(y[o], v[o], method="EE"), side="left"); cat("row order", o, ": k0", t$k0, " adjusted estimate", t$beta[1], "\n") }

no(13, "rma.uni() full-rank check uses an absolute eigenvalue threshold (evtol=1e-07): regtest() and trimfill() stop on precise studies")
set.seed(101); k <- 10; sei <- seq(.010, .020, length.out=k); yi <- rnorm(k, .05, sei) + 1.5*sei; vi <- sei^2
cat("k=10, SE 0.010 to 0.020; smallest eigenvalue of X'X for X=[1, vi]:", min(eigen(crossprod(cbind(1, vi)))$values), "\n regtest(predictor='vi'): "); a <- tc(regtest(yi, vi, predictor="vi", method="EE"))
X <- cbind(1, vi); W <- diag(1/vi); bh <- solve(t(X)%*%W%*%X, t(X)%*%W%*%yi); cat(" expected (hand, EE meta-regression on vi): z", bh[2]/sqrt(solve(t(X)%*%W%*%X)[2,2]), " limit estimate", bh[1], "\n same data x100: "); a <- tc(regtest(yi*100, vi*1e4, predictor="vi", method="EE")); if (!is.null(a)) cat("z", a$zval, " limit estimate/100", a$est/100, "\n")
n <- c(5000, 8000, 12000, 20000, 30000, 50000, 80000, 100000); set.seed(102); vi2 <- 4/n; yi2 <- rnorm(8, .02, sqrt(vi2)); cat("k=8, n 5,000 to 100,000: regtest(predictor='ninv'): "); a <- tc(regtest(yi2, vi2, ni=n, predictor="ninv")); cat(" model='lm' on the same data: t =", tc(regtest(yi2, vi2, ni=n, predictor="ninv", model="lm"))$zval, "\n")
set.seed(103); sei3 <- runif(12, 1e-4, 2e-4); yi3 <- rnorm(12, 1e-3, sei3); cat("k=12, SE 1e-4 to 2e-4: regtest(): "); a <- tc(regtest(yi3, sei=sei3)); cat(" trimfill() without side: "); a <- tc(trimfill(rma(yi3, sei=sei3))); cat(" trimfill(side='left'): k0 =", tc(trimfill(rma(yi3, sei=sei3), side="left"))$k0, "\n")

no(14, "fsn(type='General'): returned N versus the smallest N that meets the criterion")
gen2 <- metafor:::.fsn.gen; d <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
chk <- function(yi, vi, target=NULL) { a <- tryCatch(if (is.null(target)) fsn(yi, vi, type="General") else fsn(yi, vi, type="General", target=target), error=function(e) NULL); if (is.null(a)) return(c(NA,NA)); tmp <- rma(yi, vi); vt <- 1/mean(1/vi); N <- a$fsnum; if (N==0 || N > 3000) return(c(NA,NA))
  f <- function(n) { g <- gen2(n, yi=yi, vi=vi, vt=vt, est=tmp$beta[1], tau2=tmp$tau2, tau2fix=NULL, test="z", weighted=TRUE, target=if (is.null(target)) NULL else sign(tmp$beta[1])*abs(target), alpha=.05, exact=FALSE, method="REML", mumiss=0, upperint=1e3, maxint=1e7, newest=TRUE); if (is.null(target)) g$pval.fsn >= .05 else abs(g$est.fsn) <= abs(target) }
  c(N, which(sapply(1:(N+2), f))[1]) }
set.seed(21); res <- NULL; for (i in 1:150) { k <- sample(5:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.25,sqrt(v+sample(c(0,.02,.08),1))); res <- rbind(res, chk(y, v)) }; res <- res[!is.na(res[,1]),,drop=FALSE]; cat("p-value criterion:", nrow(res), "data sets; returned N minus smallest N:"); print(table(res[,1]-res[,2]))
set.seed(22); res <- NULL; for (i in 1:150) { k <- sample(5:30,1); v <- runif(k,.01,.2); y <- rnorm(k,.25,sqrt(v+sample(c(0,.02,.08),1))); res <- rbind(res, chk(y, v, target=.05)) }; res <- res[!is.na(res[,1]),,drop=FALSE]; cat("target criterion (target=.05):", nrow(res), "data sets; returned N minus smallest N:"); print(table(res[,1]-res[,2]))

no(15, "fsn(type='Binomial') stops when vi is not given, although the method does not use it")
cat("fsn(yi, type='Binomial'): "); a <- tc(fsn(d$yi, type="Binomial")); cat("fsn(yi, vi, type='Binomial'):", fsn(d$yi, d$vi, type="Binomial")$fsnum, "\n")

no(16, "metaviz: rma objects with a categorical moderator stop with an R >= 4.3 error ('||' on a matrix)")
if (requireNamespace("metaviz", quietly=TRUE)) { rmod <- rma(yi, vi, mods=~factor(alloc), data=d)
  cat("viz_funnel: "); p <- tc(metaviz::viz_funnel(rmod)); cat(if (is.null(p)) "failed" else "ok", "\nfunnelinf: "); p <- tc(metaviz::funnelinf(rmod, n=4)); cat(if (is.null(p)) "failed" else "ok", "\nviz_forest: "); p <- tc(metaviz::viz_forest(rmod)); cat(if (is.null(p)) "failed" else "ok", "\nintercept-only object, viz_funnel: "); p <- tc(metaviz::viz_funnel(rma(yi, vi, data=d))); cat(if (is.null(p)) "failed" else "ok", "\n") }

no(17, "metaviz::viz_funnel(contours_type=<invalid>): warns that FEM is used, then stops")
if (requireNamespace("metaviz", quietly=TRUE)) { p <- tc(metaviz::viz_funnel(data.frame(d$yi, sqrt(d$vi)), contours_type="RE")); cat(if (is.null(p)) "failed" else "ok", "\n") }

no(18, "selmodel(type='beta') on an equal-effects model: run time at ordinary scale (60 s limit)")
t0 <- proc.time()[3]; s <- tc(tl(selmodel(rma(yi0, vi0, method="EE"), type="beta"), 60)); cat("elapsed", round(proc.time()[3]-t0,1), "s\n"); pr("  beta, EE", s)
t0 <- proc.time()[3]; s <- tc(tl(selmodel(rma(yi0, vi0, method="ML"), type="beta"), 60)); cat("random-effects model: elapsed", round(proc.time()[3]-t0,1), "s\n"); pr("  beta, ML", s)
cat("\nDONE\n")
)---"
for (.e in parse(text=BODY, keep.source=FALSE)) tryCatch(eval(.e, globalenv()), error=function(err) cat("  STATEMENT ERROR:", conditionMessage(err), "\n"))
cat("\nEND OF SCRIPT\n")
