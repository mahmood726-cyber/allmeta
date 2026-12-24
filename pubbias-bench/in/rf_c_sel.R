# rf lane: selmodel() deep checks, metafor 5.2-1 on pc2
library(metafor); library(numDeriv)
cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
tc <- function(expr) withCallingHandlers(tryCatch(expr, error=function(e) {cat("  ERROR:", conditionMessage(e), "\n"); NULL}), warning=function(w) {cat("  WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")})
sec <- function(s) cat("\n==================== ", s, " ====================\n")
# own step-function likelihood (alternative = greater), par = c(beta (p), tau2, delta[-1]); X optional
cumP <- function(mu, sd, sei, steps) sapply(steps, function(s) if (s >= 1) rep(1, length(sei)) else pnorm((qnorm(s, lower.tail=FALSE)*sei - mu)/sd, lower.tail=FALSE))
myll <- function(par, yi, vi, steps, X=cbind(rep(1,length(yi))), dfix=NULL, tau2fix=NULL, sub=rep(TRUE,length(yi))) {
  p <- ncol(X); beta <- par[1:p]; tau2 <- if (is.null(tau2fix)) par[p+1] else tau2fix; if (tau2 < 0) return(-1e10)
  delta <- if (is.null(dfix)) c(1, par[-(1:(p+is.null(tau2fix)))]) else dfix; if (any(delta < 0)) return(-1e10)
  sei <- sqrt(vi); sd <- sqrt(vi+tau2); mu <- c(X %*% beta); pv <- pnorm(yi/sei, lower.tail=FALSE)
  grp <- sapply(pv, function(q) which(q <= steps)[1]); cp <- cumP(mu, sd, sei, steps); if (!is.matrix(cp)) cp <- matrix(cp, nrow=length(yi)); pr <- cp - cbind(0, cp[,-ncol(cp),drop=FALSE])
  A <- c(pr %*% delta); l <- dnorm(yi, mu, sd, log=TRUE); l[sub] <- l[sub] + log(delta[grp[sub]]) - log(A[sub]); sum(l) }
myfit <- function(yi, vi, steps, X=cbind(rep(1,length(yi))), starts=NULL, ...) {
  p <- ncol(X); nd <- length(steps)-1; best <- NULL
  if (is.null(starts)) starts <- list(c(coef(lm(yi~0+X, weights=1/vi)), .01*var(yi)+1e-8, rep(1,nd)), c(rep(0,p), var(yi), rep(.2,nd)), c(coef(lm(yi~0+X)), var(yi)/10, rep(3,nd)), c(coef(lm(yi~0+X))/2, var(yi)/3, rep(.05,nd)))
  for (s in starts) { ps <- abs(c(rep(sd(yi),p), var(yi), rep(1,nd)))
    o <- tryCatch(nlminb(s, function(q) -myll(q, yi, vi, steps, X, ...), lower=c(rep(-Inf,p), 0, rep(0,nd)), upper=c(rep(Inf,p), Inf, rep(100,nd)), scale=1/ps, control=list(eval.max=5000, iter.max=5000, rel.tol=1e-14, x.tol=1e-12)), error=function(e) NULL)
    if (!is.null(o) && (is.null(best) || o$objective < best$objective)) best <- o }
  best }
gen <- function(k, mu=.2, tau2=.03, d=.2, seed=1, vr=c(.01,.2)) { set.seed(seed); y <- v <- numeric(0); while (length(y) < k) { vi <- runif(1, vr[1], vr[2]); yi <- rnorm(1, mu, sqrt(vi+tau2)); if (yi/sqrt(vi) > qnorm(.975) || runif(1) < d) { y <- c(y, yi); v <- c(v, vi) } }; data.frame(yi=y, vi=v) }
pr <- function(lbl, s, cc=1) cat(sprintf("%-28s b=%.7f se=%.7f tau2=%.7f se.tau2=%s delta=%s se.d=%s ll=%.6f\n", lbl, s$beta[1]/cc, s$se[1]/cc, s$tau2/cc^2, format(s$se.tau2/cc^2, digits=7), paste(format(s$delta, digits=7), collapse=","), paste(format(s$se.delta, digits=6), collapse=","), s$ll))

sec("C1 3PSM: selmodel vs own likelihood (multi-start nlminb), Hessian SEs, weightr; by unit scale")
for (sd0 in 1:3) { dat <- gen(c(30,15,60)[sd0], seed=sd0); cat("dataset", sd0, "k =", nrow(dat), "\n")
 for (cc in c(1, .1, .01, 1e-3, 1e-4, 100)) { yi <- dat$yi*cc; vi <- dat$vi*cc^2
  s <- tc(selmodel(rma(yi, vi, method="ML"), type="stepfun", steps=.025)); if (is.null(s)) next
  o <- myfit(yi, vi, c(.025,1)); H <- hessian(function(q) -myll(q, yi, vi, c(.025,1)), o$par, method.args=list(eps=1e-4*min(1,cc), d=.01, r=6, zero.tol=1e-12)); se <- tryCatch(sqrt(diag(solve(H))), error=function(e) rep(NA,3), warning=function(w) rep(NA,3))
  cat(sprintf(" c=%g\n", cc)); pr("  selmodel (scaled back)", s, cc)
  cat(sprintf("%-28s b=%.7f se=%.7f tau2=%.7f se.tau2=%.7g delta=%.7g se.d=%.6g ll=%.6f\n", "  own ML (scaled back)", o$par[1]/cc, se[1]/cc, o$par[2]/cc^2, se[2]/cc^2, o$par[3], se[3], -o$objective))
  cat(sprintf("  ll(selmodel estimates) by own likelihood = %.6f ; rel diff SE(b) = %.2e ; rel diff SE(delta) = %.2e\n", myll(c(s$beta[1], s$tau2, s$delta[2]), yi, vi, c(.025,1)), s$se[1]/se[1]-1, s$se.delta[2]/se[3]-1)) }
 if (requireNamespace("weightr", quietly=TRUE)) { w <- tc(weightr::weightfunct(dat$yi, dat$vi, steps=c(.025,1))); if (!is.null(w)) cat("  weightr adj par (tau2, b, delta):", format(w[[2]]$par, digits=8), " SE from its Hessian:", format(sqrt(diag(solve(w[[2]]$hessian))), digits=7), "\n") } }

sec("C2 mirror / alternative")
dat <- gen(30, seed=1); r <- rma(yi, vi, data=dat, method="ML"); rn <- rma(-yi, vi, data=dat, method="ML")
a <- selmodel(r, type="stepfun", steps=c(.025,.5)); b <- selmodel(rn, type="stepfun", steps=c(.025,.5), alternative="less"); pr("greater, yi", a); pr("less, -yi", b)
a <- selmodel(r, type="stepfun", steps=c(.05)); b <- selmodel(rn, type="stepfun", steps=c(.05), alternative="two.sided"); a2 <- selmodel(r, type="stepfun", steps=c(.05), alternative="two.sided"); pr("two.sided, yi", a2); pr("two.sided, -yi", b)
cat("two-sided .05 own check: "); ll2 <- function(q) { mu <- q[1]; sd <- sqrt(dat$vi+q[2]); sei <- sqrt(dat$vi); sig <- abs(dat$yi/sei) >= qnorm(.975); Ps <- pnorm((qnorm(.975)*sei-mu)/sd, lower.tail=FALSE) + pnorm((-qnorm(.975)*sei-mu)/sd); sum(dnorm(dat$yi, mu, sd, log=TRUE) + ifelse(sig, 0, log(q[3])) - log(Ps + q[3]*(1-Ps))) }
o <- nlminb(c(.2,.03,.5), function(q) -ll2(q), lower=c(-Inf,0,0), control=list(rel.tol=1e-14)); cat(format(o$par, digits=8), -o$objective, "\n")
for (ty in c("halfnorm","beta")) { a <- tc(selmodel(r, type=ty)); b <- tc(selmodel(rn, type=ty, alternative="less")); pr(paste(ty,"greater, yi"), a); pr(paste(ty,"less, -yi"), b) }

sec("C3 row order; ties; p exactly at a step")
o <- sample(nrow(dat)); a <- selmodel(r, type="stepfun", steps=c(.025,.5)); b <- selmodel(rma(yi, vi, data=dat[o,], method="ML"), type="stepfun", steps=c(.025,.5)); pr("original order", a); pr("shuffled", b)
d2 <- rbind(dat, dat[1:5,]); a <- tc(selmodel(rma(yi, vi, data=d2, method="ML"), type="stepfun", steps=.025)); pr("5 duplicated rows (ties)", a); o2 <- myfit(d2$yi, d2$vi, c(.025,1)); cat("   own:", format(o2$par, digits=8), -o2$objective, "\n")
d3 <- dat; d3$yi[1] <- qnorm(.975)*sqrt(d3$vi[1]); d3$yi[2] <- qnorm(.975)*sqrt(d3$vi[2])*(1+1e-12); d3$yi[3] <- qnorm(.975)*sqrt(d3$vi[3])*(1-1e-12)
s3 <- selmodel(rma(yi, vi, data=d3, method="ML"), type="stepfun", steps=.025); cat("p - 0.025 for the 3 edge studies:", format(s3$pvals[1:3]-.025, digits=3), " interval assigned:", s3$pgrp[1:3], "\n"); print(s3$ptable)

sec("C4 steps: unsorted, duplicated, 0, 1; fixed delta with unsorted steps")
a <- selmodel(r, type="stepfun", steps=c(.025,.5,1)); b <- tc(selmodel(r, type="stepfun", steps=c(.5,1,.025))); c2 <- tc(selmodel(r, type="stepfun", steps=c(.025,.025,.5))); pr("sorted", a); pr("unsorted", b); pr("duplicated", c2)
cat("steps with 0: "); tc(selmodel(r, type="stepfun", steps=c(0,.025))); cat("steps > 1: "); tc(selmodel(r, type="stepfun", steps=c(.025,1.2))); cat("steps = 1 only: "); x <- tc(selmodel(r, type="stepfun", steps=1)); if (!is.null(x)) pr("steps=1", x)
a <- selmodel(r, type="stepfun", steps=c(.025,.5,1), delta=c(1,.5,.1)); b <- tc(selmodel(r, type="stepfun", steps=c(1,.5,.025), delta=c(.1,.5,1))); pr("fixed: steps .025,.5,1 d 1,.5,.1", a); pr("steps 1,.5,.025 d .1,.5,1", b)
o <- nlminb(c(.2,.03), function(q) -myll(q, dat$yi, dat$vi, c(.025,.5,1), dfix=c(1,.5,.1)), lower=c(-Inf,0), control=list(rel.tol=1e-14)); cat("   own ML with delta=(1,.5,.1):", format(o$par, digits=8), -o$objective, "\n")
o <- nlminb(c(.2,.03), function(q) -myll(q, dat$yi, dat$vi, c(.025,.5,1), dfix=c(.1,.5,1)), lower=c(-Inf,0), control=list(rel.tol=1e-14)); cat("   own ML with delta=(.1,.5,1):", format(o$par, digits=8), -o$objective, "\n")
cat("LRT for fixed-delta model: LRT", a$LRT, "df", a$LRTdf, "p", a$LRTp, "\n")
a <- selmodel(r, type="stepfun", steps=c(.025,.5)); cat("LRT 2 free deltas: LRT", a$LRT, " 2*(ll - ll0) =", 2*(a$ll - c(logLik(r))), " df", a$LRTdf, " p", a$LRTp, pchisq(a$LRT, 2, lower.tail=FALSE), "\n")
o <- myfit(dat$yi, dat$vi, c(.025,.5,1)); cat("   own 4PSM:", format(o$par, digits=8), -o$objective, " selmodel:", format(c(a$beta, a$tau2, a$delta[-1]), digits=8), a$ll, "\n")

sec("C5 extreme inputs: tiny SE, |z| > 38, k small")
d5 <- dat; d5$vi[1] <- 1e-12; x <- tc(selmodel(rma(yi, vi, data=d5, method="ML"), type="stepfun", steps=.025)); if (!is.null(x)) { pr("one study with SE 1e-6", x); o <- myfit(d5$yi, d5$vi, c(.025,1)); cat("   own:", format(o$par, digits=8), -o$objective, "\n") }
d5 <- dat; d5$yi[1] <- 45*sqrt(d5$vi[1]); x <- tc(selmodel(rma(yi, vi, data=d5, method="ML"), type="stepfun", steps=.025)); if (!is.null(x)) { pr("one study with z = 45", x); o <- myfit(d5$yi, d5$vi, c(.025,1)); cat("   own:", format(o$par, digits=8), -o$objective, "\n") }
x <- tc(selmodel(rma(yi, vi, data=d5, method="ML"), type="halfnorm")); if (!is.null(x)) pr("halfnorm, one z = 45", x)
for (k in 3:6) { dk <- gen(k, seed=10+k); cat("k =", k, ": "); x <- tc(selmodel(rma(yi, vi, data=dk, method="ML"), type="stepfun", steps=.025)); if (!is.null(x)) { pr("", x); o <- myfit(dk$yi, dk$vi, c(.025,1)); cat("   own:", format(o$par, digits=8), -o$objective, "\n") } }
cat("all significant: "); da <- dat[dat$yi/sqrt(dat$vi) > 1.96,]; x <- tc(selmodel(rma(yi, vi, data=da, method="ML"), type="stepfun", steps=.025)); if (!is.null(x)) pr("", x)
cat("none significant: "); dn <- dat[dat$yi/sqrt(dat$vi) < 1.96,]; x <- tc(selmodel(rma(yi, vi, data=dn, method="ML"), type="stepfun", steps=.025)); if (!is.null(x)) pr("", x)

sec("C6 optimiser start dependence: default vs other starts / optimisers vs own global optimum (40 datasets)")
nb <- 0; worst <- 0; nwarn <- 0; t0 <- proc.time()[3]
for (i in 1:40) { dd <- gen(sample(c(8,12,20,40),1), mu=sample(c(0,.2,.5),1), tau2=sample(c(0,.02,.1),1), d=sample(c(.05,.3,1),1), seed=100+i)
  s <- tryCatch(suppressWarnings(selmodel(rma(yi, vi, data=dd, method="ML"), type="stepfun", steps=.025)), error=function(e) NULL); o <- myfit(dd$yi, dd$vi, c(.025,1)); if (is.null(s)) { cat(" dataset", i, "selmodel error\n"); next }
  df <- -o$objective - s$ll; worst <- max(worst, df); if (df > 1e-4) { nb <- nb+1; cat(sprintf(" dataset %d k=%d: selmodel ll %.5f (b %.4f tau2 %.4f delta %.4f) vs own optimum ll %.5f (b %.4f tau2 %.4f delta %.4f)\n", i, nrow(dd), s$ll, s$beta, s$tau2, s$delta[2], -o$objective, o$par[1], o$par[2], o$par[3])) } }
cat("datasets where selmodel ll is > 1e-4 below the best found:", nb, "of 40; largest shortfall:", worst, " time", proc.time()[3]-t0, "\n")

sec("C7 moderators")
set.seed(5); dm <- gen(40, seed=5); dm$x <- rnorm(40); dm$yi <- dm$yi + .1*dm$x; rmod <- rma(yi, vi, mods=~x, data=dm, method="ML")
s <- tc(selmodel(rmod, type="stepfun", steps=.025)); print(round(cbind(b=c(s$beta), se=s$se), 6)); cat("tau2", s$tau2, "delta", s$delta, "ll", s$ll, "\n")
X <- cbind(1, dm$x); o <- myfit(dm$yi, dm$vi, c(.025,1), X=X); H <- hessian(function(q) -myll(q, dm$yi, dm$vi, c(.025,1), X=X), o$par); cat("own: ", format(o$par, digits=8), " SE:", format(sqrt(diag(solve(H))), digits=7), " ll", -o$objective, "\n")
dm$x2 <- dm$x*1000 + 5000; s2 <- tc(selmodel(rma(yi, vi, mods=~x2, data=dm, method="ML"), type="stepfun", steps=.025)); cat("rescaled moderator (x*1000+5000): slope*1000 =", s2$beta[2]*1000, " se*1000 =", s2$se[2]*1000, " intercept at x=0 ->", s2$beta[1] + 5000*s2$beta[2], " ll", s2$ll, "\n")

sec("C8 tau2 at the boundary; EE model")
db <- gen(25, tau2=0, seed=77); s <- tc(selmodel(rma(yi, vi, data=db, method="ML"), type="stepfun", steps=.025)); pr("tau2 ~ 0", s); cat("  ci tau2:", s$ci.lb.tau2, s$ci.ub.tau2, " LRT.tau2", s$LRT.tau2, s$LRTp.tau2, "\n")
se <- tc(selmodel(rma(yi, vi, data=db, method="EE"), type="stepfun", steps=.025)); pr("EE", se); o <- nlminb(c(.2,.5), function(q) -myll(c(q[1],0,q[2]), db$yi, db$vi, c(.025,1)), lower=c(-Inf,0), control=list(rel.tol=1e-14)); H <- hessian(function(q) -myll(c(q[1],0,q[2]), db$yi, db$vi, c(.025,1)), o$par); cat("   own EE:", format(o$par, digits=8), "SE", format(sqrt(diag(solve(H))), digits=7), -o$objective, "\n")

sec("C9 subset: REML-fitted object (default of rma) vs ML-fitted object")
set.seed(1); k <- 40; ds <- data.frame(vi=runif(k,.01,.2)); ds$yi <- rnorm(k,.2,sqrt(ds$vi+.03)); ds$prereg <- rep(c(0,1),c(25,15))
resML <- rma(yi, vi, data=ds, method="ML"); resRE <- rma(yi, vi, data=ds)
s1 <- tc(selmodel(resML, type="stepfun", steps=.025, subset=prereg==0)); pr("ML object, subset=prereg==0", s1)
cat("REML object, subset=prereg==0: "); s2 <- tc(selmodel(resRE, type="stepfun", steps=.025, subset=prereg==0)); if (!is.null(s2)) pr("", s2)
o <- myfit(ds$yi, ds$vi, c(.025,1), sub=ds$prereg==0); cat("   own ML with selection on subset only:", format(o$par, digits=8), -o$objective, "\n")
ds2 <- ds; ds2$yi[c(2,5)] <- NA; resML2 <- tc(rma(yi, vi, data=ds2, method="ML")); resRE2 <- tc(rma(yi, vi, data=ds2)); idx <- which(ds2$prereg==0)
a <- tc(selmodel(resML2, type="stepfun", steps=.025, subset=idx)); pr("NA rows, ML obj, numeric subset", a); cat("   k1 (studies under selection) =", a$k1, " k0 =", a$k0, "\n")
b <- tc(selmodel(resRE2, type="stepfun", steps=.025, subset=idx)); pr("NA rows, REML obj, same subset", b); cat("   k1 =", b$k1, " k0 =", b$k0, "  (correct: 23 and 15)\n")
ok <- !is.na(ds2$yi); o <- myfit(ds2$yi[ok], ds2$vi[ok], c(.025,1), sub=(ds2$prereg==0)[ok]); cat("   own ML, correct subset:", format(o$par, digits=8), -o$objective, "\n")
wrong <- rep(FALSE, sum(ok)); wrong[idx] <- TRUE; o <- myfit(ds2$yi[ok], ds2$vi[ok], c(.025,1), sub=wrong); cat("   own ML, indices applied AFTER dropping NA rows (wrong studies):", format(o$par, digits=8), -o$objective, "\n")
cat("REML obj, logical subset of original length: "); tc(selmodel(resRE2, type="stepfun", steps=.025, subset=ds2$prereg==0))
ds3 <- ds; r3ML <- rma(yi, vi, data=ds3, subset=1:30, method="ML"); r3RE <- rma(yi, vi, data=ds3, subset=1:30)
a <- tc(selmodel(r3ML, type="stepfun", steps=.025, subset=c(1:10, 31:40))); if (!is.null(a)) cat("rma(subset=1:30) ML obj, selmodel subset c(1:10,31:40): k1 =", a$k1, "\n")
b <- tc(selmodel(r3RE, type="stepfun", steps=.025, subset=c(1:10, 31:40))); if (!is.null(b)) cat("rma(subset=1:30) REML obj, same: k1 =", b$k1, "\n")

sec("C10 confint()/profile() for a model fitted with subset")
s0 <- selmodel(resML, type="stepfun", steps=.025)
cat("model WITH subset: delta =", s1$delta[2], " ll =", s1$ll, "\n"); ci1 <- tc(confint(s1)); print(ci1)
cat("model WITHOUT subset: delta =", s0$delta[2], " ll =", s0$ll, "\n"); ci0 <- tc(confint(s0)); print(ci0)
cat("LRT - crit at the estimate itself (must be -3.8415): with subset:", metafor:::.profile.rma.uni.selmodel(s1$delta[2], obj=s1, comp="delta", delta.pos=2, confint=TRUE, objective=qchisq(.95,1)), " without subset:", metafor:::.profile.rma.uni.selmodel(s0$delta[2], obj=s0, comp="delta", delta.pos=2, confint=TRUE, objective=qchisq(.95,1)), "\n")
prof <- function(dv, sub) { o <- nlminb(c(.2,.03), function(q) -myll(c(q, dv), ds$yi, ds$vi, c(.025,1), sub=sub), lower=c(-Inf,0), control=list(rel.tol=1e-14)); -o$objective }
for (nm in c("with subset","without subset")) { sub <- if (nm=="with subset") ds$prereg==0 else rep(TRUE,k); o <- myfit(ds$yi, ds$vi, c(.025,1), sub=sub); f <- function(dv) 2*(-o$objective - prof(dv, sub)) - qchisq(.95,1)
  lo <- if (f(1e-6) < 0) 0 else uniroot(f, c(1e-6, o$par[3]), tol=1e-10)$root; hi <- uniroot(f, c(o$par[3], 100), tol=1e-10)$root; cat("own profile-likelihood CI for delta,", nm, ": est", o$par[3], " CI", lo, hi, "\n") }
pdf(NULL); p1 <- tc(profile(s1, delta=2, steps=5, progbar=FALSE, plot=FALSE)); if (!is.null(p1)) cat("profile(s1) max ll over grid:", max(p1$ll, na.rm=TRUE), " vs model ll", s1$ll, "\n"); invisible(dev.off())

sec("C11 confint(): profile CI vs own profile; tau2; unit scale")
dat <- gen(30, seed=1); for (cc in c(1, .01, 100)) { yi <- dat$yi*cc; vi <- dat$vi*cc^2; s <- selmodel(rma(yi, vi, method="ML"), type="stepfun", steps=.025); ci <- tc(confint(s)); if (is.null(ci)) next
  o <- myfit(yi, vi, c(.025,1)); pt <- function(t2) { oo <- nlminb(c(o$par[1], o$par[3]), function(q) -myll(c(q[1], t2, q[2]), yi, vi, c(.025,1)), lower=c(-Inf,0), control=list(rel.tol=1e-14)); -oo$objective }
  ft <- function(t2) 2*(-o$objective - pt(t2)) - qchisq(.95,1); lo <- if (ft(0) < 0) 0 else uniroot(ft, c(0, o$par[2]), tol=1e-14)$root; hi <- uniroot(ft, c(o$par[2], o$par[2]*50+cc^2), tol=1e-14)$root
  pd <- function(dv) { oo <- nlminb(o$par[1:2], function(q) -myll(c(q, dv), yi, vi, c(.025,1)), lower=c(-Inf,0), control=list(rel.tol=1e-14)); -oo$objective }; fd <- function(dv) 2*(-o$objective - pd(dv)) - qchisq(.95,1)
  lod <- if (fd(1e-8) < 0) 0 else uniroot(fd, c(1e-8, o$par[3]), tol=1e-12)$root; hid <- uniroot(fd, c(o$par[3], 100), tol=1e-12)$root
  cat(sprintf(" c=%g  tau2/c^2: confint %.6f [%.6f, %.6f]   own [%.6f, %.6f]\n", cc, ci[[1]]$random[1,1]/cc^2, ci[[1]]$random[1,2]/cc^2, ci[[1]]$random[1,3]/cc^2, lo/cc^2, hi/cc^2))
  cat(sprintf("        delta:    confint %.6f [%.6f, %.6f]   own [%.6f, %.6f]\n", ci[[2]]$random[1,1], ci[[2]]$random[1,2], ci[[2]]$random[1,3], lod, hid)) }
cat("confint(fixed=TRUE) gives Wald CI for beta only: "); print(confint(selmodel(rma(yi, vi, data=dat, method="ML"), type="stepfun", steps=.025), fixed=TRUE)$fixed)

sec("C12 prec / scaleprec; sample size info after the internal ML refit; type matching; decreasing")
dz <- escalc(measure="SMD", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=dat.normand1999)
set.seed(12); k <- 25; n <- round(runif(k, 20, 300)); dd <- data.frame(n=n, vi=4/n); dd$yi <- rnorm(k, .3, sqrt(dd$vi+.02))
rML <- rma(yi, vi, ni=n, data=dd, method="ML"); rRE <- rma(yi, vi, ni=n, data=dd)
a <- tc(selmodel(rML, type="negexp", prec="sqrtninv")); if (!is.null(a)) pr("negexp prec=sqrtninv, ML obj", a); cat("REML obj: "); b <- tc(selmodel(rRE, type="negexp", prec="sqrtninv")); if (!is.null(b)) pr("", b)
a <- tc(selmodel(rML, type="negexp", prec="sei")); a2 <- tc(selmodel(rML, type="negexp", prec="sei", scaleprec=FALSE)); pr("negexp prec=sei (scaled)", a); pr("negexp prec=sei scaleprec=F", a2); cat("   delta ratio:", a$delta/a2$delta, " max(sei) =", max(sqrt(dd$vi)), "  (same model reparameterised: ll equal?", all.equal(a$ll, a2$ll, tolerance=1e-6), ")\n")
for (cc in c(.01, 100)) { rc <- rma(yi*cc, vi*cc^2, data=dd, method="ML"); x <- tc(selmodel(rc, type="negexp", prec="sei")); if (!is.null(x)) pr(paste0("  scaled prec, c=", cc), x, cc); x <- tc(selmodel(rc, type="negexp", prec="sei", scaleprec=FALSE)); if (!is.null(x)) { pr(paste0("  unscaled prec, c=", cc), x, cc); cat("     delta*c =", x$delta*cc, "\n") } }
cat("type matching by regular expression: type='t' ->", tc(selmodel(rML, type="t", skiphes=TRUE))$type, "; type='norm' ->", tc(selmodel(rML, type="norm", skiphes=TRUE))$type, "; type='.' ->", tc(selmodel(rML, type=".", skiphes=TRUE))$type, "; type='step' steps .025 ->", tc(selmodel(rML, type="step", steps=.025, skiphes=TRUE))$type, "\n")
dat <- gen(40, seed=3); r <- rma(yi, vi, data=dat, method="ML"); st <- c(.025,.1,.5)
a <- tc(selmodel(r, type="stepfun", steps=st)); b <- tc(selmodel(r, type="stepfun", steps=st, decreasing=TRUE)); pr("stepfun free", a); pr("stepfun decreasing=TRUE", b)
mono <- function(q) { dl <- cumprod(c(1, plogis(q[3:5]))); -myll(c(q[1], exp(q[2])), dat$yi, dat$vi, c(st,1), dfix=dl) }
best <- NULL; for (s0 in list(c(.2,log(.03),0,0,0), c(.1,log(.05),2,2,2), c(.3,log(.01),-2,3,3), c(.2,log(.03),5,5,-1), c(.2,log(.03),5,-1,5))) { o <- optim(s0, mono, method="BFGS", control=list(reltol=1e-14, maxit=2000)); if (is.null(best) || o$value < best$value) best <- o }
cat("   own monotone ML: b", best$par[1], "tau2", exp(best$par[2]), "delta", cumprod(c(1, plogis(best$par[3:5]))), "ll", -best$value, "\n")
cat("   LRT df for decreasing model:", b$LRTdf, " LRT", b$LRT, " p", b$LRTp, "\n")

sec("C13 trunc / truncest vs own likelihood")
dat <- gen(30, seed=1); r <- rma(yi, vi, data=dat, method="ML")
a <- tc(selmodel(r, type="trunc")); pr("trunc (step at 0)", a)
llt <- function(q, cut=0) { sd <- sqrt(dat$vi+q[2]); sum(ifelse(dat$yi > cut, 0, log(q[3])) + dnorm(dat$yi, q[1], sd, log=TRUE) - log(1 - (1-q[3])*pnorm(cut, q[1], sd))) }
o <- nlminb(c(.2,.03,.5), function(q) -llt(q), lower=c(-Inf,0,0), control=list(rel.tol=1e-14)); H <- hessian(function(q) -llt(q), o$par); cat("   own:", format(o$par, digits=8), "SE", format(sqrt(diag(solve(H))), digits=7), "ll", -o$objective, "\n")
a <- tc(selmodel(r, type="trunc", steps=.3)); pr("trunc steps=.3", a); o <- nlminb(c(.2,.03,.5), function(q) -llt(q, .3), lower=c(-Inf,0,0), control=list(rel.tol=1e-14)); cat("   own:", format(o$par, digits=8), "ll", -o$objective, "\n")
a <- tc(selmodel(r, type="truncest")); if (!is.null(a)) { pr("truncest", a); grid <- sort(c(dat$yi-1e-9, dat$yi+1e-9)); best <- -Inf; for (g in grid) { o <- nlminb(c(.2,.03,.5), function(q) -llt(q, g), lower=c(-Inf,0,0), upper=c(Inf,Inf,100)); if (-o$objective > best) { best <- -o$objective; bp <- c(o$par, g) } }; cat("   own profile over cut point (grid at data points): b, tau2, delta, cut:", format(bp, digits=7), "ll", best, "\n") }
cat("trunc two.sided: "); tc(selmodel(r, type="trunc", alternative="two.sided"))

sec("C14 continuous types: own likelihood (finite-range integration) at unit scale, then small scale / large z")
wfun <- list(halfnorm=function(p, d) exp(-d*p^2), negexp=function(p, d) exp(-d*p), logistic=function(p, d) 2*exp(-d*p)/(1+exp(-d*p)), power=function(p, d) (1-p)^d)
llc <- function(q, yi, vi, ty) { mu <- q[1]; t2 <- q[2]; d <- q[3]; if (t2 < 0 || d < 0) return(-1e10); s <- 0; for (i in seq_along(yi)) { sd <- sqrt(vi[i]+t2); sei <- sqrt(vi[i])
  A <- integrate(function(y) wfun[[ty]](pnorm(y/sei, lower.tail=FALSE), d)*dnorm(y, mu, sd), mu-12*sd, mu+12*sd, rel.tol=1e-10, subdivisions=500L)$value
  s <- s + log(wfun[[ty]](pnorm(yi[i]/sei, lower.tail=FALSE), d)) + dnorm(yi[i], mu, sd, log=TRUE) - log(A) }; s }
dat <- gen(30, seed=1)
for (ty in c("halfnorm","negexp","logistic","power")) for (cc in c(1, 1e-2, 1e-3)) { yi <- dat$yi*cc; vi <- dat$vi*cc^2
  o <- nlminb(c(.2*cc, .03*cc^2, 1), function(q) -llc(q, yi, vi, ty), lower=c(-Inf,0,0), upper=c(Inf,Inf,100), scale=c(1/cc, 1/cc^2, 1), control=list(rel.tol=1e-12))
  cat(sprintf("%s c=%g\n   own ML (scaled back): b=%.6f tau2=%.6f delta=%.6f ll=%.5f\n", ty, cc, o$par[1]/cc, o$par[2]/cc^2, o$par[3], -o$objective))
  s <- tc(selmodel(rma(yi, vi, method="ML"), type=ty)); if (!is.null(s)) { pr("   selmodel (scaled back)", s, cc); cat(sprintf("   own ll at selmodel's estimates: %.5f ; LRT reported %.4f p %.4g\n", llc(c(s$beta[1], s$tau2, s$delta), yi, vi, ty), s$LRT, s$LRTp)) } }
cat("\nlarge |z| at ordinary scale (true mean 3, SE 0.03-0.06, tau 0.05; z about 50-100):\n"); set.seed(31); k <- 20; vi <- runif(k, .03, .06)^2; yi <- rnorm(k, 3, sqrt(vi+.05^2))
for (ty in c("halfnorm","negexp")) { o <- nlminb(c(3, .0025, 1), function(q) -llc(q, yi, vi, ty), lower=c(-Inf,0,0), upper=c(Inf,Inf,100), control=list(rel.tol=1e-12)); cat(sprintf("%s own ML: b=%.6f tau2=%.6f delta=%.6f ll=%.5f\n", ty, o$par[1], o$par[2], o$par[3], -o$objective))
  s <- tc(selmodel(rma(yi, vi, method="ML"), type=ty)); if (!is.null(s)) { pr("   selmodel", s); cat(sprintf("   own ll at selmodel's estimates: %.5f ; unadjusted ML ll %.5f ; LRT reported %.4f p %.4g\n", llc(c(s$beta[1], s$tau2, s$delta), yi, vi, ty), c(logLik(rma(yi, vi, method="ML"))), s$LRT, s$LRTp)) } }
s <- tc(selmodel(rma(yi, vi, method="ML"), type="stepfun", steps=.025)); if (!is.null(s)) pr("   stepfun same data", s)
cat("\nDONE\n")
