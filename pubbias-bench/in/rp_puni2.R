library(puniform)
options(width=220, digits=7)
pdf(NULL)
T <- function(label, expr) {
  cat("\n---", label, "---\n")
  r <- tryCatch(withCallingHandlers(expr, warning=function(w){cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}),
                error=function(e){cat("  [ERROR]", conditionMessage(e), "\n"); NULL})
  invisible(r)
}
NM <- c("est","ci.lb","ci.ub","L.0","pval.0","ksig","L.pb","pval.pb","est.fe","zval.fe","pval.fe","ci.lb.fe","ci.ub.fe","tau2","tau2.lb","tau2.ub","L.het","pval.het")
V <- function(expr) { r <- tryCatch(suppressWarnings(expr), error=function(e) conditionMessage(e)); if (is.character(r)) return(paste("ERROR:", r)); v <- unlist(r[intersect(NM, names(r))]); paste(names(v), signif(v, 6), sep="=", collapse=" ") }
zc <- qnorm(.975)
gensig <- function(k, mu, vlo=.02, vhi=.1, tau=0) { y <- v <- numeric(0); while (length(y) < k) { vv <- runif(1, vlo, vhi); yy <- rnorm(1, mu, sqrt(vv+tau^2)); if (yy/sqrt(vv) > zc) { y <- c(y,yy); v <- c(v,vv) } }; list(y=y, v=v) }
set.seed(2001); g <- gensig(10, .3); y <- g$y; v <- g$v
gm <- list(y=c(y, rnorm(8,.3,sqrt(.05))), v=c(v, rep(.05,8)))  # mixture of sig and nonsig for puni_star

cat("\n==================== A. MIRROR TEST ====================\n")
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) { cat(m, " right:", V(puniform(yi=y, vi=v, side="right", method=m)), "\n"); cat(m, " left :", V(puniform(yi=-y, vi=v, side="left", method=m)), "\n") }
for (m in c("ML","P","LNP")) { cat("puni_star", m, " right:", V(puni_star(yi=gm$y, vi=gm$v, side="right", method=m)), "\n"); cat("puni_star", m, " left :", V(puni_star(yi=-gm$y, vi=gm$v, side="left", method=m)), "\n") }
cat("puniform ri right:", V(puniform(ri=c(.4,.35,.5,.3), ni=c(40,50,30,60), side="right")), "\n"); cat("puniform ri left :", V(puniform(ri=-c(.4,.35,.5,.3), ni=c(40,50,30,60), side="left")), "\n")
cat("puniform tobs right:", V(puniform(tobs=c(2.5,3,2.2,4), n1i=c(20,25,30,22), n2i=c(20,20,35,22), side="right")), "\n"); cat("puniform tobs left :", V(puniform(tobs=-c(2.5,3,2.2,4), n1i=c(20,25,30,22), n2i=c(20,20,35,22), side="left")), "\n")
cat("puniform mi right:", V(puniform(mi=c(.5,.6,.4), sdi=c(1,1.2,.9), ni=c(30,40,50), side="right")), "\n"); cat("puniform mi left :", V(puniform(mi=-c(.5,.6,.4), sdi=c(1,1.2,.9), ni=c(30,40,50), side="left")), "\n")

cat("\n==================== B. UNIT INVARIANCE (yi*c, vi*c^2); printed est/c, ci/c ====================\n")
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) { cat("\n", m, "\n"); for (c in c(1, 1e-4, 1e-2, .1, 10, 1e3)) { r <- tryCatch(suppressWarnings(puniform(yi=y*c, vi=v*c^2, side="right", method=m)), error=function(e) conditionMessage(e))
  if (is.character(r)) cat(sprintf("  c=%g: ERROR %s\n", c, r)) else cat(sprintf("  c=%g: est/c=%.6f ci/c=[%.6f, %.6f] L.0=%.5f p0=%.5g L.pb=%.5f ppb=%.5g\n", c, r$est/c, r$ci.lb/c, r$ci.ub/c, r$L.0, r$pval.0, r$L.pb, r$pval.pb)) } }
for (m in c("ML","P","LNP")) { cat("\npuni_star", m, "\n"); for (c in c(1, 1e-4, 1e-2, .1, 10, 1e3)) { r <- tryCatch(suppressWarnings(puni_star(yi=gm$y*c, vi=gm$v*c^2, side="right", method=m)), error=function(e) conditionMessage(e))
  if (is.character(r)) cat(sprintf("  c=%g: ERROR %s\n", c, r)) else cat(sprintf("  c=%g: est/c=%.6f ci/c=[%.6f, %.6f] L.0=%.5f p0=%.5g tau2/c2=%.6f [%.6f, %.6f] L.het=%.5f phet=%.5g\n", c, r$est/c, r$ci.lb/c, r$ci.ub/c, r$L.0, r$pval.0, r$tau2/c^2, r$tau2.lb/c^2, r$tau2.ub/c^2, r$L.het, r$pval.het)) } }
cat("\npuni_star ML, heterogeneous data tau=.5, mu=.4, k=30, scaled\n"); set.seed(2002); vv <- runif(30,.02,.2); yy <- rnorm(30,.4,sqrt(vv+.25))
for (c in c(1, 2, 3, 5, 10)) { r <- tryCatch(suppressWarnings(puni_star(yi=yy*c, vi=vv*c^2, side="right")), error=function(e) conditionMessage(e))
  if (is.character(r)) cat(sprintf("  c=%g: ERROR %s\n", c, r)) else cat(sprintf("  c=%g: est/c=%.6f ci/c=[%.6f, %.6f] L.0=%.5f p0=%.5g tau2/c2=%.6f [%.6f, %.6f] L.het=%.5f phet=%.5g\n", c, r$est/c, r$ci.lb/c, r$ci.ub/c, r$L.0, r$pval.0, r$tau2/c^2, r$tau2.lb/c^2, r$tau2.ub/c^2, r$L.het, r$pval.het)) }

cat("\n==================== C. ROW ORDER, NA, TIES ====================\n")
set.seed(3); p <- sample(10)
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) cat(m, "perm:", V(puniform(yi=y[p], vi=v[p], side="right", method=m)), "\n")
p2 <- sample(18); for (m in c("ML","P","LNP")) cat("puni_star", m, "perm:", V(puni_star(yi=gm$y[p2], vi=gm$v[p2], side="right", method=m)), "\n")
cat("NA yi  puniform P:", V(puniform(yi=c(y,NA), vi=c(v,.05), side="right", method="P")), "\n")
cat("NA vi  puniform ML:", V(puniform(yi=c(y,.3), vi=c(v,NA), side="right", method="ML")), "\n")
cat("NA yi  puni_star ML:", V(puni_star(yi=c(gm$y,NA), vi=c(gm$v,.05), side="right")), "\n")
cat("NA yi  puni_star P:", V(puni_star(yi=c(gm$y,NA), vi=c(gm$v,.05), side="right", method="P")), "\n")
cat("ties (data duplicated) puniform P:", V(puniform(yi=c(y,y), vi=c(v,v), side="right", method="P")), "\n")
cat("ties puniform KS:", V(puniform(yi=c(y,y), vi=c(v,v), side="right", method="KS")), "\n")
cat("ties puniform AD:", V(puniform(yi=c(y,y), vi=c(v,v), side="right", method="AD")), "\n")
cat("ties puni_star ML:", V(puni_star(yi=c(gm$y,gm$y), vi=c(gm$v,gm$v), side="right")), "\n")

cat("\n==================== D. EDGE CASES ====================\n")
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) cat("k=1 sig (y=.6,v=.04)", m, ":", V(puniform(yi=.6, vi=.04, side="right", method=m)), "\n")
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) cat("k=2", m, ":", V(puniform(yi=c(.6,.5), vi=c(.04,.05), side="right", method=m)), "\n")
cat("no significant:", V(puniform(yi=c(.1,.2), vi=c(.04,.05), side="right")), "\n")
cat("sig only on other side:", V(puniform(yi=-c(.6,.5), vi=c(.04,.05), side="right")), "\n")
for (m in c("ML","P","LNP")) { cat("puni_star k=1", m, ":", V(puni_star(yi=.6, vi=.04, side="right", method=m)), "\n")
  cat("puni_star k=2", m, ":", V(puni_star(yi=c(.6,.1), vi=c(.04,.05), side="right", method=m)), "\n")
  cat("puni_star k=3", m, ":", V(puni_star(yi=c(.6,.1,.3), vi=c(.04,.05,.03), side="right", method=m)), "\n")
  cat("puni_star all significant k=10", m, ":", V(puni_star(yi=y, vi=v, side="right", method=m)), "\n")
  cat("puni_star none significant k=8", m, ":", V(puni_star(yi=gm$y[11:18], vi=gm$v[11:18], side="right", method=m)), "\n") }
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) cat("tiny SE 1e-6 (y=1e-5*(2.5,3,4))", m, ":", V(puniform(yi=1e-6*c(2.5,3,4), vi=rep(1e-12,3), side="right", method=m)), "\n")
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) cat("huge z (40, 45, 50; v=.01)", m, ":", V(puniform(yi=c(4,4.5,5), vi=rep(.01,3), side="right", method=m)), "\n")
for (m in c("P","LNP","LN1MINP","KS","AD","ML")) cat("mixed z (2.5, 3, 45; v=.01)", m, ":", V(puniform(yi=c(.25,.3,4.5), vi=rep(.01,3), side="right", method=m)), "\n")
for (m in c("P","ML")) cat("zero variance one study", m, ":", V(puniform(yi=c(.6,.5,.4), vi=c(.04,.05,0), side="right", method=m)), "\n")
for (m in c("ML","P","LNP")) cat("puni_star huge z (40,45,50,+3 nonsig)", m, ":", V(puni_star(yi=c(4,4.5,5,.1,.05,.15), vi=rep(.01,6), side="right", method=m)), "\n")
for (m in c("ML","P")) cat("puni_star tiny scale 1e-6", m, ":", V(puni_star(yi=1e-6*c(2.5,3,4,.5,1,-.2), vi=rep(1e-12,6), side="right", method=m)), "\n")
cat("puniform with 5 extra nonsignificant studies (ksig? est same as without?) P:", V(puniform(yi=c(y, .05,.1,0,-.1,.02), vi=c(v, rep(.05,5)), side="right", method="P")), "\n")
cat("puniform sig only                                                 P:", V(puniform(yi=y, vi=v, side="right", method="P")), "\n")

cat("\n==================== E. alpha ====================\n")
for (a in c(.05, .10, .01, .001)) { r <- puniform(yi=y, vi=v, side="right", method="P", alpha=a); zz <- y/sqrt(v); s <- zz > qnorm(1-a/2)
  q0 <- pnorm(zz[s], lower.tail=FALSE)/(a/2); cat(sprintf("alpha=%g: ksig=%d (hand %d) L.0=%.5f (hand %.5f) est=%.5f ci=[%.5f, %.5f]\n", a, r$ksig, sum(s), r$L.0, (sum(q0)-sum(s)/2)/sqrt(sum(s)/12), r$est, r$ci.lb, r$ci.ub))
  rs <- puni_star(yi=gm$y, vi=gm$v, side="right", alpha=a); cat(sprintf("   puni_star alpha=%g: ksig=%d est=%.5f ci=[%.5f, %.5f] tau2=%.5f\n", a, rs$ksig, rs$est, rs$ci.lb, rs$ci.ub, rs$tau2)) }
cat("(the CI level is fixed at 95% whatever alpha: documented as the primary-study alpha)\n")

cat("\n==================== F. HAND CALCULATIONS: puniform ====================\n")
qf <- function(d, y, v) exp(pnorm(y, d, sqrt(v), lower.tail=FALSE, log.p=TRUE) - pnorm(zc*sqrt(v), d, sqrt(v), lower.tail=FALSE, log.p=TRUE))
hand <- function(y, v) { k <- length(y); ur <- function(f) tryCatch(uniroot(f, c(-20, max(y)+5), tol=1e-12)$root, error=function(e) NA)
  cvP <- puniform:::get_cv_P(k)
  ll <- function(d) sum(dnorm(y, d, sqrt(v), log=TRUE) - pnorm(zc*sqrt(v), d, sqrt(v), lower.tail=FALSE, log.p=TRUE))
  ml <- optimize(ll, c(-20, max(y)+5), maximum=TRUE, tol=1e-10)$maximum; pr <- function(d) 2*(ll(ml)-ll(d)) - qchisq(.95,1)
  rbind(P=c(ur(function(d) sum(qf(d,y,v))-k/2), ur(function(d) sum(qf(d,y,v))-cvP), ur(function(d) sum(qf(d,y,v))-(k-cvP))),
        LNP=c(ur(function(d) sum(-log(qf(d,y,v)))-k), ur(function(d) sum(-log(qf(d,y,v)))-qgamma(.975,k)), ur(function(d) sum(-log(qf(d,y,v)))-qgamma(.025,k))),
        LN1MINP=c(ur(function(d) sum(-log(1-qf(d,y,v)))-k), ur(function(d) sum(-log(1-qf(d,y,v)))-qgamma(.025,k)), ur(function(d) sum(-log(1-qf(d,y,v)))-qgamma(.975,k))),
        ML=c(ml, tryCatch(uniroot(pr, c(-20, ml), tol=1e-12)$root, error=function(e) NA), tryCatch(uniroot(pr, c(ml, max(y)+5), tol=1e-12)$root, error=function(e) NA))) }
cmp <- function(y, v, lab) { cat("\n", lab, "\n"); h <- hand(y, v); for (m in rownames(h)) { r <- tryCatch(suppressWarnings(puniform(yi=y, vi=v, side="right", method=m)), error=function(e) NULL)
  if (is.null(r)) cat(sprintf("  %-8s pkg ERROR | hand %.5f [%.5f, %.5f]\n", m, h[m,1], h[m,2], h[m,3])) else cat(sprintf("  %-8s pkg %.5f [%.5f, %.5f] | hand %.5f [%.5f, %.5f] | max abs diff %.2g\n", m, r$est, r$ci.lb, r$ci.ub, h[m,1], h[m,2], h[m,3], max(abs(c(r$est, r$ci.lb, r$ci.ub)-h[m,]), na.rm=TRUE))) } }
cmp(y, v, "k=10 mu=.3")
set.seed(2003); for (mu in c(0, .5, 1)) for (k in c(2, 5, 30)) { g2 <- gensig(k, mu); cmp(g2$y, g2$v, sprintf("k=%d true mu=%.1f", k, mu)) }
g3 <- gensig(8, 0, .001, .005); cmp(g3$y, g3$v, "k=8 mu=0 small vi (.001-.005), realistic large-n studies")
set.seed(2004); g4 <- gensig(6, 2.5, .05, .2); cmp(g4$y, g4$v, "k=6 true 2.5 (large SMD)")
g5 <- list(y=c(2.01,2.05,1.98,2.1,2.0)*sqrt(.04), v=rep(.04,5)); cmp(g5$y, g5$v, "k=5 all just significant (z ~ 2.0-2.1)")
# L.0 and L.pb by hand
r <- puniform(yi=y, vi=v, side="right", method="P"); q0 <- pnorm(y/sqrt(v), lower.tail=FALSE)/.025; fe <- sum(y/v)/sum(1/v); qfe <- qf(fe, y, v)
cat(sprintf("\nL.0 pkg %.6f hand %.6f | L.pb pkg %.6f hand %.6f | pval.pb pkg %.6g hand %.6g\n", r$L.0, (sum(q0)-5)/sqrt(10/12), r$L.pb, (sum(qfe)-5)/sqrt(10/12), r$pval.pb, pnorm((sum(qfe)-5)/sqrt(10/12), lower.tail=FALSE)))
r <- puniform(yi=y, vi=v, side="right", method="LNP"); cat(sprintf("LNP L.0 pkg %.6f hand %.6f p pkg %.6g hand %.6g | L.pb pkg %.6f hand %.6f p pkg %.6g hand %.6g\n", r$L.0, sum(-log(q0)), r$pval.0, pgamma(sum(-log(q0)),10,lower.tail=FALSE), r$L.pb, sum(-log(qfe)), r$pval.pb, pgamma(sum(-log(qfe)),10)))

cat("\n==================== G. method P: normal approximation of the test vs exact Irwin-Hall ====================\n")
pih <- function(x, n) { j <- 0:floor(x); sum((-1)^j * choose(n, j) * (x-j)^n)/factorial(n) }
cat("check of the tabled critical values (get_cv_P) against the exact Irwin-Hall CDF: P(sum <= cv) should be .025\n")
for (k in c(1,2,3,5,10,15)) cat(sprintf("  k=%d cv=%.7f exact CDF=%.6f\n", k, puniform:::get_cv_P(k), pih(puniform:::get_cv_P(k), k)))
cat("test of no effect, method P: pval.0 reported (normal approx) vs exact Irwin-Hall p for the same statistic\n")
for (zz in list(c(2.3), c(2.6), c(3.5), c(2.5,2.8), c(3,3.5), c(2.6,2.9,3.2), c(3,3.5,4), c(2.6,2.9,3.2,2.4,2.7), rep(3,5), rep(2.8,10))) { k <- length(zz); r <- puniform(yi=zz*.2, vi=rep(.04,k), side="right", method="P"); q0 <- pnorm(zz, lower.tail=FALSE)/.025
  cat(sprintf("  k=%d z=(%s): sum q=%.5f; reported L.0=%.4f pval.0=%.5g; exact Irwin-Hall p=%.5g; ratio %.1f; 95%% CI [%.4f, %.4f] (CI uses the exact distribution)\n", k, paste(zz, collapse=","), sum(q0), r$L.0, r$pval.0, pih(sum(q0), k), r$pval.0/pih(sum(q0), k), r$ci.lb, r$ci.ub)) }
cat("smallest attainable pval.0 with method P (all q -> 0): k=1:", pnorm(-.5/sqrt(1/12)), " k=2:", pnorm(-1/sqrt(2/12)), " k=3:", pnorm(-1.5/sqrt(3/12)), " k=5:", pnorm(-2.5/sqrt(5/12)), "\n")
cat("same for the publication-bias test (pval.pb, upper tail): k=1 min p =", pnorm(.5/sqrt(1/12), lower.tail=FALSE), "\n")

cat("\n==================== H. HAND CALCULATIONS: puni_star ML ====================\n")
lls <- function(par, y, v) { d <- par[1]; s <- sqrt(v + par[2]^2); cv <- zc*sqrt(v); sum(dnorm(y, d, s, log=TRUE) - ifelse(y > cv, pnorm(cv, d, s, lower.tail=FALSE, log.p=TRUE), pnorm(cv, d, s, log.p=TRUE))) }
handstar <- function(y, v) { best <- NULL; for (s1 in c(mean(y), 0, min(y), max(y), mean(y)-2*sd(y))) for (s2 in c(.01, sd(y), 2*sd(y), .5*sd(y))) { o <- tryCatch(optim(c(s1, s2), function(p) -lls(c(p[1], abs(p[2])), y, v), method="Nelder-Mead", control=list(reltol=1e-14, maxit=5000)), error=function(e) NULL); if (!is.null(o) && (is.null(best) || o$value < best$value)) best <- o }
  est <- best$par[1]; tau <- abs(best$par[2]); ll <- -best$value; sc <- max(sd(y), sqrt(mean(v)))
  prof_d <- function(d) optimize(function(t) lls(c(d,t), y, v), c(0, 50*sc), maximum=TRUE, tol=1e-10)$objective
  prof_t <- function(t) optimize(function(d) lls(c(d,t), y, v), c(est-50*sc, est+50*sc), maximum=TRUE, tol=1e-10)$objective
  f <- function(d) 2*(ll-prof_d(d))-qchisq(.95,1); g <- function(t) 2*(ll-prof_t(t))-qchisq(.95,1)
  lb <- tryCatch(uniroot(f, c(est-50*sc, est), tol=1e-10)$root, error=function(e) NA); ub <- tryCatch(uniroot(f, c(est, est+50*sc), tol=1e-10)$root, error=function(e) NA)
  tlb <- if (g(0) < 0) 0 else tryCatch(uniroot(g, c(0, tau), tol=1e-10)$root, error=function(e) NA); tub <- tryCatch(uniroot(g, c(tau, tau+50*sc), tol=1e-10)$root, error=function(e) NA)
  c(est=est, ci.lb=lb, ci.ub=ub, L.0=2*(ll-prof_d(0)), tau2=tau^2, tau2.lb=tlb^2, tau2.ub=tub^2, L.het=2*(ll-prof_t(0)), ll=ll) }
cmps <- function(y, v, lab, ...) { h <- handstar(y, v); r <- tryCatch(suppressWarnings(puni_star(yi=y, vi=v, side="right", ...)), error=function(e) NULL); cat("\n", lab, "\n")
  cat("  hand:", paste(names(h), signif(h, 6), sep="=", collapse=" "), "\n"); if (is.null(r)) cat("  pkg : ERROR\n") else { cat("  pkg :", paste(c("est","ci.lb","ci.ub","L.0","tau2","tau2.lb","tau2.ub","L.het"), signif(unlist(r[c("est","ci.lb","ci.ub","L.0","tau2","tau2.lb","tau2.ub","L.het")]), 6), sep="=", collapse=" "), " ll=", signif(lls(c(r$est, sqrt(r$tau2)), y, v), 8), " conv=", r$optim.info$convergence, "\n") } }
cmps(gm$y, gm$v, "mixture k=18")
cmps(yy, vv, "heterogeneous k=30 tau=.5")
cmps(y, v, "all significant k=10 (mu=.3)")
set.seed(2005); for (i in 1:6) { k <- c(5,8,10,20,40,15)[i]; mu <- c(0,.2,.5,0,.3,1)[i]; tau <- c(0,.1,.3,.3,0,.5)[i]; yv <- v2 <- numeric(0)
  while (length(yv) < k) { a <- runif(1,.01,.15); b <- rnorm(1, mu, sqrt(a+tau^2)); if (b/sqrt(a) > zc || runif(1) < .25) { yv <- c(yv,b); v2 <- c(v2,a) } }
  cmps(yv, v2, sprintf("selected data k=%d mu=%.1f tau=%.1f (nonsig published w.p. .25), ksig=%d", k, mu, tau, sum(yv/sqrt(v2)>zc))) }
set.seed(2006); lo <- rnorm(12, 1.2, sqrt(.15+.8^2)); cmps(lo, rep(.15,12), "log odds ratios k=12 mu=1.2 tau=.8 vi=.15")
set.seed(2007); lo <- rnorm(15, .8, sqrt(.3+1.5^2)); cmps(lo, rep(.3,15), "log odds ratios k=15 mu=.8 tau=1.5 vi=.3")
set.seed(2008); md <- rnorm(12, 6, sqrt(4+9)); cmps(md, rep(4,12), "raw mean differences (mmHg) k=12 mu=6 tau=3 se=2")
set.seed(2009); sm <- rnorm(10, 2.5, sqrt(.08+.25)); cmps(sm, rep(.08,10), "SMD k=10 mu=2.5 tau=.5 vi=.08")
cat("\nstart dependence of puni_star ML (default start mean(yi), sd(yi)) : vary stval\n")
for (st in list(c(0,.1), c(.5,.5), c(-1,1), c(2,.01), c(mean(gm$y), sd(gm$y)))) cat("  start", st, ":", V(puni_star(yi=gm$y, vi=gm$v, side="right", control=list(stval.d=st[1], stval.tau=st[2]))), "\n")
for (st in list(c(0,.1), c(.5,.5), c(-1,1), c(2,.01), c(-3, 0))) cat("  all-significant data, start", st, ":", V(puni_star(yi=y, vi=v, side="right", control=list(stval.d=st[1], stval.tau=st[2]))), "\n")
cat("\nDONE\n")
