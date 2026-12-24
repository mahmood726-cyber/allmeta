library(puniform)
options(width=200, digits=7)
pdf(NULL)
T <- function(label, expr) {
  cat("\n---", label, "---\n")
  r <- tryCatch(withCallingHandlers(expr, warning=function(w){cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}),
                error=function(e){cat("  [ERROR]", conditionMessage(e), "\n"); NULL})
  invisible(r)
}
S <- function(x, nm=c("est","ci.lb","ci.ub","L.0","pval.0","ksig","L.pb","pval.pb","tau2","tau2.lb","tau2.ub","L.het","pval.het","k","approx.est","approx.ci.lb","approx.pb","approx.0.imp")) {
  if (is.null(x)) return(invisible())
  v <- unlist(x[intersect(nm, names(x))]); print(signif(v, 7)) }
cat("puniform version", as.character(packageVersion("puniform")), R.version.string, "\n")

cat("\n==================== PASTE ROW 1: ML cap ====================\n")
set.seed(11); vi <- rep(0.04, 8)
gen <- function(mu, vi) { y <- rnorm(length(vi), mu, sqrt(vi)); y }
y4 <- gen(4, vi)
for (m in c("ML","P","LNP")) T(paste("true 4, sd .2, method", m), S(puniform(yi=y4, vi=vi, side="right", method=m)))
y10 <- gen(10, vi)
for (m in c("ML","P")) T(paste("true 10, method", m), S(puniform(yi=y10, vi=vi, side="right", method=m)))
cat("\n-- realistic scales --\n")
set.seed(12); n <- c(20,25,30,22,28,35); 
# SMD with large effect d = 2.5 (two groups of n each)
d <- 2.5; vd <- 2/n + d^2/(4*n); yd <- rnorm(6, d, sqrt(vd))
for (m in c("ML","P")) T(paste("SMD true 2.5, method", m), S(puniform(yi=yd, vi=vd, side="right", method=m)))
d <- 3.5; vd <- 2/n + d^2/(4*n); yd <- rnorm(6, d, sqrt(vd))
for (m in c("ML","P")) T(paste("SMD true 3.5, method", m), S(puniform(yi=yd, vi=vd, side="right", method=m)))
# raw mean difference in mmHg: true 8, se 2..3
set.seed(13); se <- c(2,2.5,3,2.2,2.8,3.5); ym <- rnorm(6, 8, se); print(rbind(ym,se))
for (m in c("ML","P","LNP")) T(paste("raw MD true 8 mmHg, method", m), S(puniform(yi=ym, vi=se^2, side="right", method=m)))
T("raw MD: same in units /10 (cmHg) ML", S(puniform(yi=ym/10, vi=se^2/100, side="right", method="ML")))
T("raw MD puni_star ML", S(puni_star(yi=ym, vi=se^2, side="right")))
T("raw MD/10 puni_star ML", S(puni_star(yi=ym/10, vi=se^2/100, side="right")))

cat("\n==================== PASTE ROW 2: puni_star profile bounds ====================\n")
set.seed(21); vi <- runif(12, .02, .1); y5 <- rnorm(12, 5, sqrt(vi + .2^2)); 
T("mean 5", S(puni_star(yi=y5, vi=vi, side="right")))
T("same shifted to mean 0.5 (yi-4.5)", S(puni_star(yi=y5-4.5, vi=vi, side="right")))
T("mean 2.5 (yi-2.5)", S(puni_star(yi=y5-2.5, vi=vi, side="right")))
T("mean 1.9 (yi-3.1)", S(puni_star(yi=y5-3.1, vi=vi, side="right")))
T("mean 2.1 (yi-2.9)", S(puni_star(yi=y5-2.9, vi=vi, side="right")))
T("mean 2.1 with control int=c(-10,10)", S(puni_star(yi=y5-2.9, vi=vi, side="right", control=list(int=c(-10,10)))))

cat("\n==================== PASTE ROW 3: tr.q in global env ====================\n")
if (exists("tr.q", envir=globalenv())) rm("tr.q", envir=globalenv())
set.seed(31); vi <- rep(.04,6); y <- rnorm(6,.6,.2)
tr.q <- "MY OWN OBJECT"
T("run puniform P", S(puniform(yi=y, vi=vi, side="right", method="P")))
cat("tr.q in globalenv after call:\n"); print(get("tr.q", envir=globalenv()))

cat("\n==================== PASTE ROW 4: pubbias extreme branch ====================\n")
yi <- c(2.2, -4, -4, -4); vi <- c(0.01, 1e-4, 1e-4, 1e-4)
for (m in c("P","LNP","LN1MINP")) T(paste("extreme est.fe, method", m), S(puniform(yi=yi, vi=vi, side="right", method=m)))
T("direct pubbias call", print(puniform:::pubbias(yi=2.2, vi=.01, zval=22, zcv=1.96, ksig=1, alpha=.025, method="P", est.fe=-3.9, est=0)))

cat("\n==================== PASTE ROW 5: puni_star P/LNP maxit<=100 ====================\n")
set.seed(51); vi <- runif(15,.02,.1); y <- rnorm(15, .3, sqrt(vi+.04))
for (m in c("P","LNP")) for (mx in c(300, 101, 100, 50)) T(paste("method", m, "maxit", mx), S(puni_star(yi=y, vi=vi, side="right", method=m, control=list(maxit=mx))))

cat("\n==================== PASTE ROW 6/7: hybrid ====================\n")
T("hybrid two, side right", {h <- hybrid(yi=c(.5,.1), vi=c(.04,.02), side="right", control=list(implementation="two")); S(h, c("est","ci.lb","ci.ub","L.0","pval.0","est.hyr","est.hy0","est.fe"))})
T("hybrid two, side left (mirrored data)", {h <- hybrid(yi=-c(.5,.1), vi=c(.04,.02), side="left", control=list(implementation="two")); S(h, c("est","ci.lb","ci.ub","L.0","pval.0","est.hyr","est.hy0","est.fe"))})
T("hybrid two, side left, ri/ni input", {h <- hybrid(ri=-c(.4,.1), ni=c(40,100), side="left", control=list(implementation="two")); S(h, c("est","ci.lb","ci.ub","L.0","pval.0"))})
T("hybrid 3 studies, no conventional", hybrid(yi=c(.5,.1,.2), vi=c(.04,.02,.03), side="right"))
T("hybrid 3 studies, no conventional, ri/ni", hybrid(ri=c(.5,.1,.2), ni=c(40,50,60), side="right"))

cat("\n==================== PASTE ROW 8: oscillation rescue ====================\n")
set.seed(51); vi <- runif(15,.02,.1); y <- rnorm(15, .3, sqrt(vi+.04))
T("P default", S(puni_star(yi=y, vi=vi, side="right", method="P")))
T("P tol=0 maxit=300 (forces i==maxit with converged, non-oscillating estimates -> rescue branch)", S(puni_star(yi=y, vi=vi, side="right", method="P", control=list(tol=0, maxit=300))))
T("LNP default", S(puni_star(yi=y, vi=vi, side="right", method="LNP")))
T("LNP tol=0", S(puni_star(yi=y, vi=vi, side="right", method="LNP", control=list(tol=0, maxit=300))))
T("direct call as in rescue branch", uniroot(puniform:::pdist_nsig, interval=c(-1,1), tau=.1, yi=y, vi=vi, param="est", method="P", val="es"))
# natural occurrence: how often does P / LNP return NA under its own model
set.seed(52); nNA <- c(P=0, LNP=0); R <- 300
for (r in 1:R) { vi <- runif(10,.02,.1); y <- rnorm(10, .3, sqrt(vi+.09)); for (m in c("P","LNP")) { o <- tryCatch(puni_star(yi=y, vi=vi, side="right", method=m), error=function(e) NULL); if (is.null(o) || is.na(o$est)) nNA[m] <- nNA[m]+1 } }
cat("NA estimates out of", R, "(k=10, mu=.3, tau=.3, no selection):\n"); print(nNA)

cat("\n==================== PASTE ROW 9: hybrid side=left L.0 sign ====================\n")
set.seed(91); vi <- runif(8,.02,.08); y <- rnorm(8,.4,sqrt(vi)); conv <- c(1,1,1,1,0,0,0,0); y[1:4] <- abs(y[1:4])+.3
for (ty in c("Wald/profile","Wald","profile")) {
 T(paste("right, type", ty), {h <- suppressMessages(hybrid(yi=y, vi=vi, conventional=conv, side="right", control=list(type=ty))); S(h, c("est","se","L.0","pval.0","ci.lb","ci.ub","tau2","L.het","pval.het"))})
 T(paste("left mirrored, type", ty), {h <- suppressMessages(hybrid(yi=-y, vi=vi, conventional=conv, side="left", control=list(type=ty))); S(h, c("est","se","L.0","pval.0","ci.lb","ci.ub","tau2","L.het","pval.het"))})
}

cat("\n==================== PASTE ROW 10: tau.ci roles ====================\n")
set.seed(101); vi <- runif(20,.02,.1); y <- rnorm(20,.3,sqrt(vi+.16))
for (m in c("ML","P","LNP")) {
 T(paste(m,"default tau.ci=c(3,1)"), S(puni_star(yi=y, vi=vi, side="right", method=m), c("tau2","tau2.lb","tau2.ub")))
 T(paste(m,"tau.ci=c(3,0.001)"), S(puni_star(yi=y, vi=vi, side="right", method=m, control=list(tau.ci=c(3,0.001))), c("tau2","tau2.lb","tau2.ub")))
 T(paste(m,"tau.ci=c(0.001,1)"), S(puni_star(yi=y, vi=vi, side="right", method=m, control=list(tau.ci=c(0.001,1))), c("tau2","tau2.lb","tau2.ub")))
}

cat("\n==================== PASTE ROW 11: approximation flags, last study only ====================\n")
# study A needs approximation at est.fe (zcv - zd > 38), study B does not
yi <- c(0.30, 0.9, -3, -3); vi <- c(0.0025, 0.16, 1e-3, 1e-3)   # A: z=6, zd = est.fe/.05 ; B: z=2.25
for (m in c("P","LNP")) {
 T(paste(m, "order A,B"), S(puniform(yi=yi, vi=vi, side="right", method=m), c("L.pb","pval.pb","approx.pb","approx.0.imp")))
 T(paste(m, "order B,A"), S(puniform(yi=yi[c(2,1,3,4)], vi=vi[c(2,1,3,4)], side="right", method=m), c("L.pb","pval.pb","approx.pb","approx.0.imp")))
}
yi <- c(2, .5); vi <- c(.0025, .04)  # z = 40 (>38) and 2.5
T("testeffect flag order (z=40, z=2.5)", S(puniform(yi=yi, vi=vi, side="right", method="P"), c("L.0","pval.0","approx.0.imp")))
T("testeffect flag order (z=2.5, z=40)", S(puniform(yi=rev(yi), vi=rev(vi), side="right", method="P"), c("L.0","pval.0","approx.0.imp")))
T("print output, method P (is the 'p-value approximated with normal distribution' note shown?)", print(puniform(yi=c(.5,.6,.45), vi=c(.04,.05,.03), side="right", method="P")))

cat("\n==================== PASTE ROW 12: AD / KS vs brute force ====================\n")
ADstat <- function(d, yi, vi, zcv=qnorm(.975)) { q <- pnorm(yi, d, sqrt(vi), lower.tail=FALSE)/pnorm(zcv*sqrt(vi), d, sqrt(vi), lower.tail=FALSE); tryCatch(as.numeric(ADGofTest::ad.test(q, punif)$statistic), error=function(e) NA) }
KSstat <- function(d, yi, vi, zcv=qnorm(.975)) { q <- pnorm(yi, d, sqrt(vi), lower.tail=FALSE)/pnorm(zcv*sqrt(vi), d, sqrt(vi), lower.tail=FALSE); suppressWarnings(as.numeric(ks.test(q, punif)$statistic)) }
set.seed(121)
for (mu in c(0.2, 0.5, 1, 2)) { vi <- runif(10,.02,.08); y <- numeric(0); while (length(y)<10) { v <- vi[length(y)+1]; c1 <- rnorm(1, mu, sqrt(v)); if (c1/sqrt(v) > qnorm(.975)) y <- c(y,c1) }
  g <- seq(-3, 4, by=.001); ad <- sapply(g, ADstat, yi=y, vi=vi); ks <- sapply(g, KSstat, yi=y, vi=vi)
  a <- tryCatch(puniform(yi=y, vi=vi, side="right", method="AD")$est, error=function(e) paste("ERR", conditionMessage(e)))
  k <- tryCatch(puniform(yi=y, vi=vi, side="right", method="KS")$est, error=function(e) paste("ERR", conditionMessage(e)))
  p <- puniform(yi=y, vi=vi, side="right", method="P")$est
  cat(sprintf("true mu=%.1f: AD returned %s | brute-force argmin AD = %.3f (stat %.4f; stat at returned = %s) || KS returned %s | brute argmin KS = %.3f (stat %.4f; at returned %s) || P est %.4f\n", mu, format(a), g[which.min(ad)], min(ad,na.rm=TRUE), if (is.numeric(a)&&!is.na(a)) format(ADstat(a,y,vi)) else "NA", format(k), g[which.min(ks)], min(ks), if (is.numeric(k)&&!is.na(k)) format(KSstat(k,y,vi)) else "NA", p)) }

cat("\n==================== PASTE ROW 13: boot p-value denominator ====================\n")
set.seed(131); vi <- runif(6,.05,.5); y <- rnorm(6, 3, sqrt(vi+1))
for (m in c("P","LNP")) T(paste("boot", m), { set.seed(7); o <- puni_star(yi=y, vi=vi, side="right", method=m, boot=TRUE, control=list(reps=1000)); S(o, c("est","tau2","L.het","pval.het")); cat("pval.boot =", o$pval.boot, "\n")
  ycv <- qnorm(.975)*sqrt(vi)
  est0 <- suppressWarnings(tryCatch(uniroot(puniform:::pdist_nsig, interval=c(-4,4), tau=0, yi=y, vi=vi, param="est", ycv=ycv, method=m, val="es", cv_P=0)$root, error=function(e) uniroot(puniform:::pdist_nsig, interval=c(-10,10), tau=0, yi=y, vi=vi, param="est", ycv=ycv, method=m, val="es", cv_P=0)$root))
  set.seed(7); Lb <- replicate(1000, puniform:::boot_het(k=6, est0=est0, vi=vi, ycv=ycv, method=m, con=list(tol=.001)))
  cat("est0 =", est0, "; replicate of the bootstrap with the same seed: failed (NA) replicates =", sum(is.na(Lb)), "of 1000; p dividing by all =", sum(Lb > o$L.het, na.rm=TRUE)/1000, "; p dividing by valid =", mean(Lb > o$L.het, na.rm=TRUE), "\n") })

cat("\n==================== PASTE ROW 14: study exactly at critical value; product underflow ====================\n")
set.seed(141); vi <- runif(8,.02,.1); y <- rnorm(8,.4,sqrt(vi)); ycv <- qnorm(.025, lower.tail=FALSE)*sqrt(vi)
y2 <- y; y2[3] <- ycv[3]
cat("exact equality yi == zcv*sqrt(vi):", y2[3] == qnorm(.025, lower.tail=FALSE)*sqrt(vi[3]), "\n")
cat("trq with one study exactly at cv: "); print(puniform:::trq(est=.3, tau=.1, yi=y2, vi=vi, ycv=ycv, param="est"))
for (m in c("ML","P","LNP")) { T(paste(m, "study 3 at cv exactly"), S(puni_star(yi=y2, vi=vi, side="right", method=m)))
  T(paste(m, "study 3 at cv + 1e-9"), S(puni_star(yi=y2+c(0,0,1e-9,0,0,0,0,0), vi=vi, side="right", method=m)))
  T(paste(m, "study 3 at cv - 1e-9"), S(puni_star(yi=y2-c(0,0,1e-9,0,0,0,0,0), vi=vi, side="right", method=m))) }
for (m in c("P","LNP","ML")) { T(paste("puniform", m, "study exactly at cv (pval<alpha/2 is FALSE?)"), S(puniform(yi=y2+1, vi=vi, side="right", method=m))) }
set.seed(142)
for (k in c(100, 400, 800, 1500)) { vi <- runif(k,.5,2); y <- rnorm(k,.3,sqrt(vi+.25))
  T(paste("k =",k,"default optim"), S(puni_star(yi=y, vi=vi, side="right"), c("est","ci.lb","ci.ub","tau2")))
  T(paste("k =",k,"proc.ml='prof'"), S(puni_star(yi=y, vi=vi, side="right", control=list(proc.ml="prof")), c("est","ci.lb","ci.ub","tau2")))
  cat("  ml_est at truth:", puniform:::ml_est(.3,.5,y,vi,qnorm(.975)*sqrt(vi)), " ml_star at truth:", puniform:::ml_star(c(.3,.5),y,vi,qnorm(.975)*sqrt(vi)), "\n") }
set.seed(143); k <- 300; vi <- runif(k,.001,.004); y <- rnorm(k,.3,sqrt(vi))
T("k=300 small vi (density>1, product overflow), prof", S(puni_star(yi=y, vi=vi, side="right", control=list(proc.ml="prof")), c("est","ci.lb","ci.ub","tau2")))
T("k=300 small vi default", S(puni_star(yi=y, vi=vi, side="right"), c("est","ci.lb","ci.ub","tau2")))
cat("  ml_est:", puniform:::ml_est(.3,0,y,vi,qnorm(.975)*sqrt(vi)), " ml_star:", puniform:::ml_star(c(.3,0),y,vi,qnorm(.975)*sqrt(vi)), "\n")
# puniform ML: log(prod(q)) in R
set.seed(144); for (k in c(50,200,400)) { vi <- rep(.001,k); y <- numeric(0); while(length(y)<k){c1<-rnorm(1,.1,sqrt(.001)); if(c1/sqrt(.001)>qnorm(.975)) y<-c(y,c1)}
 T(paste("puniform ML, k =",k,"vi=.001 (densities large)"), S(puniform(yi=y, vi=vi, side="right", method="ML")))
 T(paste("puniform P,  k =",k), S(puniform(yi=y, vi=vi, side="right", method="P"))) }

cat("\n==================== PASTE ROW 15: snapshot / req_ni_r normal cv vs t ====================\n")
snap_hand <- function(yi, vi, ycv, te=c(0,.2,.5,.8)) { f <- sapply(te, function(t) dnorm(yi[1],t,sqrt(vi[1]),log=TRUE)-pnorm(ycv,t,sqrt(vi[1]),lower.tail=FALSE,log.p=TRUE)+dnorm(yi[2],t,sqrt(vi[2]),log=TRUE)); exp(f-max(f))/sum(exp(f-max(f))) }
for (n in c(6, 10, 20, 50)) { tob <- c(qt(.975, 2*n-2)*1.02, 0.5)   # original just significant by t-test
  es <- escompute(n1i=c(n,40), n2i=c(n,40), tobs=tob, alpha=.025, side="right", measure="MDT")
  s <- snapshot(n1i=c(n,40), n2i=c(n,40), tobs=tob)
  cat(sprintf("n=%d per group: orig t=%.3f, p(t)=%.4f, z=yi/se=%.3f (z-test %s), zcv(t-based)=%.3f, normal cv=1.960\n", n, tob[1], es$pval[1], es$zval[1], ifelse(es$zval[1]>qnorm(.975),"sig","NOT sig => truncation point above the observation"), es$zcv[1]))
  cat("   snapshot():           ", round(unlist(s),4), "\n")
  cat("   hand, normal cv:      ", round(snap_hand(es$yi, es$vi, qnorm(.975)*sqrt(es$vi[1])),4), "\n")
  cat("   hand, t-based cv:     ", round(snap_hand(es$yi, es$vi, es$zcv[1]*sqrt(es$vi[1])),4), "\n") }
T("snapshot: original NOT significant (t=1.0): no error/warning?", print(snapshot(n1i=c(20,40), n2i=c(20,40), tobs=c(1.0,0.5))))
T("snapshot example ri", print(snapshot(ri=c(.243,.01), ni=c(80,172))))
T("snapshot sums to 1", {s <- snapshot(ri=c(.243,.01), ni=c(80,172)); print(sum(s)); r <- c(.243,.01); n <- c(80,172); z <- atanh(r); v <- 1/(n-3); print(round(snap_hand(z, v, qnorm(.975)*sqrt(v[1]), te=atanh(c(0,.1,.3,.5))),6)); print(round(unlist(s),6))})
T("snapshot_naive vs hand", {s <- snapshot_naive(ri=c(.243,.01), ni=c(80,172)); r <- c(.243,.01); n <- c(80,172); z <- atanh(r); v <- 1/(n-3); f <- sapply(atanh(c(0,.1,.3,.5)), function(t) prod(dnorm(z,t,sqrt(v)))); print(rbind(pkg=unlist(s), hand=f/sum(f)))})
T("diffprior", {s <- snapshot(ri=c(.243,.01), ni=c(80,172)); print(diffprior(c(2,1,1,1), s)); pr <- c(2,1,1,1)*unlist(s); print(pr/sum(pr)); print(diffprior(c(.25,.25,.25,.25), s)-s)})
T("snapshot mirror: negative original", {print(snapshot(ri=c(-.243,-.01), ni=c(80,172))); print(snapshot(ri=c(-.243,.01), ni=c(80,172))); print(snapshot(ri=c(.243,-.01), ni=c(80,172)))})
T("req_ni_r example", print(req_ni_r(ri.o=.243, ni.o=80, alpha=.05, des.pprob=.75, des.pow=.8)))
T("req_ni_r t-input, n=10/group", print(req_ni_r(tobs.o=2.2, n1i.o=10, n2i.o=10, alpha=.05, des.pprob=.75, des.pow=.8)))
cat("\nDONE\n")
