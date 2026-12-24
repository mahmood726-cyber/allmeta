# rf lane: selmodel() deep checks, metafor 5.2-1 on pc2
library(metafor); library(numDeriv)
cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n")
BODY <- r"---(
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

tl <- function(expr, s=45) { setTimeLimit(elapsed=s, transient=TRUE); on.exit(setTimeLimit(elapsed=Inf, transient=FALSE)); expr }

sec("C2c mirror, continuous types")
dat <- gen(30, seed=1); r <- rma(yi, vi, data=dat, method="ML"); rn <- rma(-yi, vi, data=dat, method="ML")
for (ty in c("halfnorm","beta")) { a <- tc(tl(selmodel(r, type=ty))); b <- tc(tl(selmodel(rn, type=ty, alternative="less"))); pr(paste(ty,"greater, yi"), a); pr(paste(ty,"less, -yi"), b) }

sec("C12c prec / scaleprec; sample size info after the internal ML refit")
dz <- escalc(measure="SMD", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=dat.normand1999)
set.seed(12); k <- 25; n <- round(runif(k, 20, 300)); dd <- data.frame(n=n, vi=4/n); dd$yi <- rnorm(k, .3, sqrt(dd$vi+.02))
rML <- rma(yi, vi, ni=n, data=dd, method="ML"); rRE <- rma(yi, vi, ni=n, data=dd)
a <- tc(tl(selmodel(rML, type="negexp", prec="sqrtninv"))); if (!is.null(a)) pr("negexp prec=sqrtninv, ML obj", a); cat("REML obj: "); b <- tc(tl(selmodel(rRE, type="negexp", prec="sqrtninv"))); if (!is.null(b)) pr("", b)
a <- tc(tl(selmodel(rML, type="negexp", prec="sei"))); a2 <- tc(tl(selmodel(rML, type="negexp", prec="sei", scaleprec=FALSE))); pr("negexp prec=sei (scaled)", a); pr("negexp prec=sei scaleprec=F", a2); cat("   delta ratio:", a$delta/a2$delta, " max(sei) =", max(sqrt(dd$vi)), "  (same model reparameterised: ll equal?", all.equal(a$ll, a2$ll, tolerance=1e-6), ")\n")
for (cc in c(.01, 100)) { rc <- rma(yi*cc, vi*cc^2, data=dd, method="ML"); x <- tc(tl(selmodel(rc, type="negexp", prec="sei"))); if (!is.null(x)) pr(paste0("  scaled prec, c=", cc), x, cc); x <- tc(tl(selmodel(rc, type="negexp", prec="sei", scaleprec=FALSE))); if (!is.null(x)) { pr(paste0("  unscaled prec, c=", cc), x, cc); cat("     delta*c =", x$delta*cc, "\n") } }

sec("C14 continuous types: own likelihood (finite-range integration) at unit scale, then small scale / large z")
wfun <- list(halfnorm=function(p, d) exp(-d*p^2), negexp=function(p, d) exp(-d*p), logistic=function(p, d) 2*exp(-d*p)/(1+exp(-d*p)), power=function(p, d) (1-p)^d)
llc <- function(q, yi, vi, ty) { mu <- q[1]; t2 <- q[2]; d <- q[3]; if (t2 < 0 || d < 0) return(-1e10); s <- 0; for (i in seq_along(yi)) { sd <- sqrt(vi[i]+t2); sei <- sqrt(vi[i])
  A <- integrate(function(y) wfun[[ty]](pnorm(y/sei, lower.tail=FALSE), d)*dnorm(y, mu, sd), mu-12*sd, mu+12*sd, rel.tol=1e-10, subdivisions=500L)$value
  s <- s + log(wfun[[ty]](pnorm(yi[i]/sei, lower.tail=FALSE), d)) + dnorm(yi[i], mu, sd, log=TRUE) - log(A) }; s }
dat <- gen(30, seed=1)
for (ty in c("halfnorm","logistic")) for (cc in c(1, .1, 10, 1e-3)) { yi <- dat$yi*cc; vi <- dat$vi*cc^2
  o <- nlminb(c(.2*cc, .03*cc^2, 1), function(q) -llc(q, yi, vi, ty), lower=c(-Inf,0,0), upper=c(Inf,Inf,100), scale=c(1/cc, 1/cc^2, 1), control=list(rel.tol=1e-12))
  cat(sprintf("%s c=%g\n   own ML (scaled back): b=%.6f tau2=%.6f delta=%.6f ll=%.5f\n", ty, cc, o$par[1]/cc, o$par[2]/cc^2, o$par[3], -o$objective))
  s <- tc(tl(selmodel(rma(yi, vi, method="ML"), type=ty))); if (!is.null(s)) { pr("   selmodel (scaled back)", s, cc); cat(sprintf("   own ll at selmodel's estimates: %.5f ; LRT reported %.4f p %.4g\n", llc(c(s$beta[1], s$tau2, s$delta), yi, vi, ty), s$LRT, s$LRTp)) } }
cat("\nlarge |z| at ordinary scale (true mean 3, SE 0.03-0.06, tau 0.05; z about 50-100):\n"); set.seed(31); k <- 20; vi <- runif(k, .03, .06)^2; yi <- rnorm(k, 3, sqrt(vi+.05^2))
for (ty in c("halfnorm","negexp")) { o <- nlminb(c(3, .0025, 1), function(q) -llc(q, yi, vi, ty), lower=c(-Inf,0,0), upper=c(Inf,Inf,100), control=list(rel.tol=1e-12)); cat(sprintf("%s own ML: b=%.6f tau2=%.6f delta=%.6f ll=%.5f\n", ty, o$par[1], o$par[2], o$par[3], -o$objective))
  s <- tc(tl(selmodel(rma(yi, vi, method="ML"), type=ty))); if (!is.null(s)) { pr("   selmodel", s); cat(sprintf("   own ll at selmodel's estimates: %.5f ; unadjusted ML ll %.5f ; LRT reported %.4f p %.4g\n", llc(c(s$beta[1], s$tau2, s$delta), yi, vi, ty), c(logLik(rma(yi, vi, method="ML"))), s$LRT, s$LRTp)) } }
s <- tc(selmodel(rma(yi, vi, method="ML"), type="stepfun", steps=.025)); if (!is.null(s)) pr("   stepfun same data", s)



sec("C15 data of script rf_a_units (set.seed(42), k=30): own ML for the cases where selmodel changed with the unit")
set.seed(42); k <- 30; vi0 <- runif(k, .01, .2); yi0 <- rnorm(k, .2, sqrt(vi0 + .03))
for (ty in c("negexp","power","halfnorm")) for (cc in c(1, .1, 10, .01)) { yi <- yi0*cc; vi <- vi0*cc^2
  best <- NULL; for (st in list(c(.08*cc, .06*cc^2, .01), c(-.18*cc, .09*cc^2, 1.9), c(0, .05*cc^2, .5))) { o <- tryCatch(nlminb(st, function(q) -llc(q, yi, vi, ty), lower=c(-Inf,0,0), upper=c(Inf,Inf,100), scale=c(1/cc, 1/cc^2, 1), control=list(rel.tol=1e-12)), error=function(e) NULL); if (!is.null(o) && (is.null(best) || o$objective < best$objective)) best <- o }
  H <- tryCatch(hessian(function(q) -llc(q*c(cc, cc^2, 1), yi, vi, ty), best$par/c(cc, cc^2, 1)), error=function(e) NULL); se <- tryCatch(sqrt(diag(solve(H))), error=function(e) rep(NA,3), warning=function(w) rep(NA,3))
  cat(sprintf("%s c=%g\n   own ML (scaled back): b=%.6f tau2=%.6f delta=%.6f ll=%.5f ; SE from own Hessian: b %.5f tau2 %.5f delta %.5f\n", ty, cc, best$par[1]/cc, best$par[2]/cc^2, best$par[3], -best$objective, se[1], se[2], se[3]))
  s <- tc(tl(selmodel(rma(yi, vi, method="ML"), type=ty))); if (!is.null(s)) { pr("   selmodel (scaled back)", s, cc); cat(sprintf("   own ll at selmodel's estimates: %.5f ; unadjusted ML ll: %.5f ; LRT reported %.4f p %.4g\n", llc(c(s$beta[1], s$tau2, s$delta), yi, vi, ty), c(logLik(rma(yi, vi, method="ML"))), s$LRT, s$LRTp)) } }
cat("negexp with steps=.025 at c=10 (SE(b)/c was 0.0326 in rf_a_units, 0.296 at c=1):\n"); for (cc in c(1,10)) { s <- tc(tl(selmodel(rma(yi0*cc, vi0*cc^2, method="ML"), type="negexp", steps=.025))); if (!is.null(s)) pr(paste0("   c=", cc), s, cc) }
sec("C16 equal-effects beta model at unit scale: run time (60 s limit)")
t0 <- proc.time()[3]; s <- tc(tl(selmodel(rma(yi0, vi0, method="EE"), type="beta"), 60)); cat("elapsed", round(proc.time()[3]-t0,1), "s\n"); if (!is.null(s)) pr("beta EE", s)
t0 <- proc.time()[3]; s <- tc(tl(selmodel(rma(yi0, vi0, method="ML"), type="beta"), 60)); cat("random-effects beta: elapsed", round(proc.time()[3]-t0,1), "s\n"); if (!is.null(s)) pr("beta ML", s)

cat("\nDONE\n")

)---"
for (.e in parse(text=BODY, keep.source=FALSE)) tryCatch(eval(.e, globalenv()), error=function(err) cat("  STATEMENT ERROR:", conditionMessage(err), "\n"))
cat("\nEND OF SCRIPT\n")
