# Consolidated reproduction script, lane rp: puniform 0.2.8 and PublicationBias 2.4.0 (run on pc2, R 4.6.0).
# Prints, per register No, what is observed and what is expected. Simulation tables are in rp_sim1.txt / rp_sim2.txt / rp_pb4.txt. Register No 20 is not a defect (kept for numbering); No 29 is unused.
suppressPackageStartupMessages({library(puniform); library(PublicationBias); library(metafor); library(robumeta)})
options(width=200, digits=7); pdf(NULL)
H <- function(no, title) cat(sprintf("\n\n######## No %s: %s\n", no, title))
E <- function(expr) tryCatch(withCallingHandlers(expr, warning=function(w) invokeRestart("muffleWarning"), message=function(m) invokeRestart("muffleMessage")), error=function(e) structure(list(msg=conditionMessage(e)), class="err"))
V <- function(r, nm) { if (inherits(r, "err")) return(paste("ERROR:", r$msg)); v <- unlist(r[intersect(nm, names(r))]); paste(names(v), signif(v, 6), sep="=", collapse=" ") }
PN <- c("est","ci.lb","ci.ub","L.0","pval.0","ksig","L.pb","pval.pb"); SN <- c("est","ci.lb","ci.ub","L.0","pval.0","tau2","tau2.lb","tau2.ub","L.het","pval.het")
Q <- function(expr) suppressMessages(suppressWarnings(expr)); st <- function(o) as.data.frame(o$stats)
zc <- qnorm(.975)
cat("puniform", as.character(packageVersion("puniform")), "PublicationBias", as.character(packageVersion("PublicationBias")), R.version.string, "\n")
gensig <- function(k, mu, vlo=.02, vhi=.1) { y <- v <- numeric(0); while (length(y) < k) { vv <- runif(1, vlo, vhi); yy <- rnorm(1, mu, sqrt(vv)); if (yy/sqrt(vv) > zc) { y <- c(y,yy); v <- c(v,vv) } }; list(y=y, v=v) }
lls <- function(par, y, v) { d <- par[1]; s <- sqrt(v + par[2]^2); cv <- zc*sqrt(v); sum(dnorm(y, d, s, log=TRUE) - ifelse(y > cv, pnorm(cv, d, s, lower.tail=FALSE, log.p=TRUE), pnorm(cv, d, s, log.p=TRUE))) }
handstar <- function(y, v) { best <- NULL; for (s1 in c(mean(y), 0, min(y), max(y), mean(y)-2*sd(y))) for (s2 in c(.01, sd(y), 2*sd(y), .5*sd(y))) { o <- tryCatch(optim(c(s1, s2), function(p) -lls(c(p[1], abs(p[2])), y, v), method="Nelder-Mead", control=list(reltol=1e-14, maxit=5000)), error=function(e) NULL); if (!is.null(o) && (is.null(best) || o$value < best$value)) best <- o }
  est <- best$par[1]; tau <- abs(best$par[2]); ll <- -best$value; sc <- max(sd(y), sqrt(mean(v)))
  prof_d <- function(d) optimize(function(t) lls(c(d,t), y, v), c(0, 50*sc), maximum=TRUE, tol=1e-10)$objective
  prof_t <- function(t) optimize(function(d) lls(c(d,t), y, v), c(est-50*sc, est+50*sc), maximum=TRUE, tol=1e-10)$objective
  f <- function(d) 2*(ll-prof_d(d))-qchisq(.95,1); g <- function(t) 2*(ll-prof_t(t))-qchisq(.95,1)
  lb <- tryCatch(uniroot(f, c(est-50*sc, est), tol=1e-10)$root, error=function(e) NA); ub <- tryCatch(uniroot(f, c(est, est+50*sc), tol=1e-10)$root, error=function(e) NA)
  tlb <- if (g(0) < 0) 0 else tryCatch(uniroot(g, c(0, tau), tol=1e-10)$root, error=function(e) NA); tub <- tryCatch(uniroot(g, c(tau, tau+50*sc), tol=1e-10)$root, error=function(e) NA)
  c(est=est, ci.lb=lb, ci.ub=ub, L.0=2*(ll-prof_d(0)), tau2=tau^2, tau2.lb=tlb^2, tau2.ub=tub^2, L.het=2*(ll-prof_t(0))) }
HS <- function(y, v) { h <- handstar(y, v); paste(names(h), signif(h, 6), sep="=", collapse=" ") }

cat("\n\n================================ puniform 0.2.8 ================================")
H(1, "puniform(method='ML') cannot return an estimate above ~3.25; errors when effects are near 10 [paste puniform 1]")
set.seed(11); vi <- rep(0.04, 8); y4 <- rnorm(8, 4, .2); y10 <- rnorm(8, 10, .2)
cat("true effect 4 (se .2), ML :", V(E(puniform(yi=y4, vi=vi, side="right", method="ML")), PN), "\n")
cat("true effect 4 (se .2), P  :", V(E(puniform(yi=y4, vi=vi, side="right", method="P")), PN), "\n")
cat("true effect 10, ML        :", V(E(puniform(yi=y10, vi=vi, side="right", method="ML")), PN), "\n")
set.seed(13); se <- c(2,2.5,3,2.2,2.8,3.5); ym <- rnorm(6, 8, se)
cat("raw mean differences (true 8, se 2-3.5), ML:", V(E(puniform(yi=ym, vi=se^2, side="right", method="ML")), PN), "\n")
cat("same data divided by 10, ML (x10)          :", V(E(puniform(yi=ym/10, vi=se^2/100, side="right", method="ML")), PN), "\n")
cat("EXPECTED: ML estimate near P estimate (3.96 / 9.25); unit change must only rescale. OBSERVED: 3.24995 = upper end of the hard-coded search grid seq(-15, 3, .2) + .25; negative LR statistic L.pb.\n")

H(2, "puni_star(method='ML'): tests and profile intervals use effect in (-2,2), tau in (0,2); the estimator itself is not restricted and no warning is given [paste puniform 2]")
set.seed(21); vi <- runif(12, .02, .1); y5 <- rnorm(12, 5, sqrt(vi + .2^2))
cat("mean 5          :", V(E(puni_star(yi=y5, vi=vi, side="right")), SN), "\n")
cat("shifted to 2.1  :", V(E(puni_star(yi=y5-2.9, vi=vi, side="right")), SN), "\n")
cat("  same, control=list(int=c(-10,10)):", V(E(puni_star(yi=y5-2.9, vi=vi, side="right", control=list(int=c(-10,10)))), SN), "\n")
set.seed(2009); sm <- rnorm(10, 2.5, sqrt(.08+.25))
cat("SMD k=10, mean 2.5, tau .5, vi .08\n   pkg :", V(E(puni_star(yi=sm, vi=rep(.08,10), side="right")), SN), "\n   own :", HS(sm, rep(.08,10)), "\n")
set.seed(2008); md <- rnorm(12, 6, sqrt(4+9))
cat("raw mean differences k=12, mean 6, tau 3, se 2\n   pkg :", V(E(puni_star(yi=md, vi=rep(4,12), side="right")), SN), "\n   own :", HS(md, rep(4,12)), "\n")
set.seed(2002); vv <- runif(30,.02,.2); yy <- rnorm(30,.4,sqrt(vv+.25))
for (c in c(1, 5, 10)) cat(sprintf("heterogeneous data (k=30, tau .5) multiplied by %g: ", c), { r <- E(puni_star(yi=yy*c, vi=vv*c^2, side="right")); if (inherits(r, "err")) r$msg else sprintf("est/c=%.5f ci/c=[%.5f, %.5f] L.0=%.4f p0=%.4g L.het=%.3f", r$est/c, r$ci.lb/c, r$ci.ub/c, r$L.0, r$pval.0, r$L.het) }, "\n")
cat("EXPECTED: results equal to an unrestricted profile likelihood ('own'), or a warning that the estimate lies outside control$int / control$tau.int (the help says the estimate 'should be included').\nOBSERVED: mean 5: L.het 1857 (p=0), no tau2 CI; mean 2.1: L.het 1.55 (p=.107) vs 0.57 (p=.22); SMD 2.3: tau2 CI [.185,.558] vs [.044,.721], L.het 24.1 vs 11.2; raw MD: ci.lb 2.42 vs -9.9, L.0 11.6 (p=.0007) vs 0.46 (p=.50); x5: CI upper .525 vs .596; x10: L.0 16.8 vs 3.47. No warning in any case.\n")

H(3, "puni_star(method='ML'): tau2 interval and effect CI wrong although estimate and tau are inside the documented intervals, because the nuisance parameter is profiled over (-2,2) / (0,2) [new; same code as No 2]")
set.seed(2001); g <- gensig(10, .3)
cat("(a) 10 studies, all significant, Hedges-g scale (true .3, vi .02-.1)\n   pkg :", V(E(puni_star(yi=g$y, vi=g$v, side="right")), SN), "\n   own :", HS(g$y, g$v), "\n")
set.seed(2007); lo <- rnorm(15, .8, sqrt(.3+1.5^2))
cat("(b) log odds ratios k=15, mean .8, tau 1.5, vi .3 (tau estimate 1.81 < 2)\n   pkg :", V(E(puni_star(yi=lo, vi=rep(.3,15), side="right")), SN), "\n   own :", HS(lo, rep(.3,15)), "\n")
cat("EXPECTED: package = own profile likelihood. OBSERVED: (a) tau2.ub .684 vs 2.77; (b) ci.lb -0.857 vs -0.883.\n")

H(4, "puniform() overwrites an object named tr.q in the user's global environment [paste puniform 3]")
tr.q <- "MY OWN OBJECT"; set.seed(31); invisible(puniform(yi=rnorm(6,.6,.2), vi=rep(.04,6), side="right", method="P"))
cat("tr.q in globalenv after the call:", format(get("tr.q", envir=globalenv())), "\nEXPECTED: 'MY OWN OBJECT'\n")

H(5, "pubbias(): extreme-value branch calls approx_puni() without 'method' [paste puniform 4]")
cat(V(E(puniform(yi=c(2.2,-4,-4,-4), vi=c(0.01,1e-4,1e-4,1e-4), side="right", method="P")), PN), "\nEXPECTED: a result (or NA with a note)\n")

H(6, "puni_star(method='P'/'LNP') with control maxit <= 100 [paste puniform 5]")
set.seed(51); vi <- runif(15,.02,.1); y <- rnorm(15, .3, sqrt(vi+.04))
for (mx in c(101, 100)) cat("P, maxit =", mx, ":", V(E(puni_star(yi=y, vi=vi, side="right", method="P", control=list(maxit=mx))), SN), "\n")
cat("EXPECTED: same estimates for maxit 100 and 101\n")

H(7, "hybrid(implementation='two', side='left') [paste puniform 6]")
cat("right:", V(E(hybrid(yi=c(.5,.1), vi=c(.04,.02), side="right", control=list(implementation="two"))), c("est","ci.lb","ci.ub","pval.0")), "\n")
cat("left (mirrored data):", V(E(hybrid(yi=-c(.5,.1), vi=c(.04,.02), side="left", control=list(implementation="two"))), c("est","ci.lb","ci.ub","pval.0")), "\nEXPECTED: est=-0.152256 ci [-0.563877, 0.13747]\n")

H(8, "hybrid() with > 2 studies and no 'conventional' [paste puniform 7]")
cat(V(E(hybrid(yi=c(.5,.1,.2), vi=c(.04,.02,.03), side="right")), "est"), "\nEXPECTED: the intended message \"Argument 'conventional' needs to be specified when using the default implementation\"\n")

H(9, "puni_star P/LNP: the oscillation-rescue call of pdist_nsig() lacks ycv and cv_P, so it always fails [paste puniform 8]")
set.seed(101); vi <- runif(20,.02,.1); y <- rnorm(20,.3,sqrt(vi+.16))
cat("P default                      :", V(E(puni_star(yi=y, vi=vi, side="right", method="P")), SN[c(1:3,6)]), "\n")
cat("P control=list(tol=0, maxit=300):", V(E(puni_star(yi=y, vi=vi, side="right", method="P", control=list(tol=0, maxit=300))), SN[c(1:3,6)]), "\n")
cat("the call as written in R/esest_nsig.R:314:", V(E(uniroot(puniform:::pdist_nsig, interval=c(-1,1), tau=.1, yi=y, vi=vi, param="est", method="P", val="es")), "root"), "\n")
cat("EXPECTED: with tol=0 the loop runs to maxit with converged, non-oscillating estimates and the rescue returns them (est .1195). Natural-data frequency: see rp_puni4.txt.\n")

H(10, "hybrid(side='left') with the default type 'Wald/profile': Wald statistic not re-mirrored [paste puniform 9]")
set.seed(91); vi <- runif(8,.02,.08); y <- rnorm(8,.4,sqrt(vi)); conv <- c(1,1,1,1,0,0,0,0); y[1:4] <- abs(y[1:4])+.3
cat("left, Wald/profile:", V(E(hybrid(yi=-y, vi=vi, conventional=conv, side="left")), c("est","L.0","pval.0")), "\nleft, Wald        :", V(E(hybrid(yi=-y, vi=vi, conventional=conv, side="left", control=list(type="Wald"))), c("est","L.0","pval.0")), "\nEXPECTED: L.0 = -2.0968 in both\n")

H(11, "puni_star control tau.ci: element roles swapped between ML and P/LNP [paste puniform 10]")
set.seed(101); vi <- runif(20,.02,.1); y <- rnorm(20,.3,sqrt(vi+.16))
for (m in c("ML","P")) for (tc in list(c(3,.001), c(.001,1))) cat(m, "tau.ci =", tc, ":", V(E(puni_star(yi=y, vi=vi, side="right", method=m, control=list(tau.ci=tc))), c("tau2","tau2.lb","tau2.ub")), "\n")
cat("EXPECTED: the same element governs the same bound in all methods. OBSERVED: a tiny second element removes tau2.ub under ML but tau2.lb under P.\n")

H(12, "approximation flags depend on the order of the studies; 'p-value approximated' note for P never printed [paste puniform 11]")
yi <- c(0.30, 0.9, -3, -3); vi <- c(0.0025, 0.16, 1e-3, 1e-3)
cat("order A,B: approx.pb =", puniform(yi=yi, vi=vi, side="right", method="P")$approx.pb, "; order B,A: approx.pb =", puniform(yi=yi[c(2,1,3,4)], vi=vi[c(2,1,3,4)], side="right", method="P")$approx.pb, "\n")
cat("z=(40,2.5): approx.0.imp =", puniform(yi=c(2,.5), vi=c(.0025,.04), side="right", method="P")$approx.0.imp, "; z=(2.5,40): approx.0.imp =", puniform(yi=c(.5,2), vi=c(.04,.0025), side="right", method="P")$approx.0.imp, "\nEXPECTED: same flag for both orders (1)\n")
out <- capture.output(print(puniform(yi=c(.5,.6,.45), vi=c(.04,.05,.03), side="right", method="P"))); cat("printed output for method P contains 'approximated with normal distribution':", any(grepl("approximated with normal", out)), " (the p-values ARE normal approximations, see No 24)\n")

H(13, "method AD: convergence check without abs(); estimate 0 returned for very large z [paste puniform 12: code only + related run]")
cat("z = (40,45,50), v=.01: AD:", V(E(puniform(yi=c(4,4.5,5), vi=rep(.01,3), side="right", method="AD")), "est"), " P:", V(E(puniform(yi=c(4,4.5,5), vi=rep(.01,3), side="right", method="P")), "est"), "\n")
cat("z = (2.5,3,45): AD:", V(E(puniform(yi=c(.25,.3,4.5), vi=rep(.01,3), side="right", method="AD")), "est"), "\nEXPECTED: an estimate near 4.5, or NA. For ordinary data AD and KS equal a brute-force minimum of the statistic (rp_puni1.txt).\n")

H(14, "puni_star(boot=TRUE): bootstrap p-value divides by all replicates including failed ones [paste puniform 13]")
set.seed(131); vi <- runif(8,.2,.6); y <- rnorm(8, 4.7, sqrt(vi)); ycv <- zc*sqrt(vi)
set.seed(7); o <- E(puni_star(yi=y, vi=vi, side="right", method="P", boot=TRUE, control=list(reps=1000)))
est0 <- suppressWarnings(tryCatch(uniroot(puniform:::pdist_nsig, interval=c(-4,4), tau=0, yi=y, vi=vi, param="est", ycv=ycv, method="P", val="es", cv_P=0)$root, error=function(e) uniroot(puniform:::pdist_nsig, interval=c(-10,10), tau=0, yi=y, vi=vi, param="est", ycv=ycv, method="P", val="es", cv_P=0)$root))
set.seed(7); Lb <- replicate(1000, puniform:::boot_het(k=8, est0=est0, vi=vi, ycv=ycv, method="P", con=list(tol=.001)))
cat("reported pval.boot =", o$pval.boot, "; failed replicates:", sum(is.na(Lb)), "of 1000; p over the valid replicates =", mean(Lb > o$L.het, na.rm=TRUE), "\n")

H(15, "study exactly at the critical value; log(prod()) under/overflow [paste puniform 14]")
set.seed(141); vi <- runif(8,.02,.1); y <- rnorm(8,.4,sqrt(vi)); y[3] <- qnorm(.025, lower.tail=FALSE)*sqrt(vi[3])
for (m in c("P","LNP")) { cat(m, "study 3 exactly at cv:", V(E(puni_star(yi=y, vi=vi, side="right", method=m)), SN[c(1,6,9,10)]), "\n"); cat(m, "study 3 at cv - 1e-9  :", V(E(puni_star(yi=y-c(0,0,1e-9,0,0,0,0,0), vi=vi, side="right", method=m)), SN[c(1,6,9,10)]), "\n") }
set.seed(142); for (k in c(400, 800)) { vi <- runif(k,.5,2); y <- rnorm(k,.3,sqrt(vi+.25)); cat("k =", k, "proc.ml='prof':", V(E(puni_star(yi=y, vi=vi, side="right", control=list(proc.ml="prof"))), SN[c(1:3,6)]), "| default:", V(E(puni_star(yi=y, vi=vi, side="right")), SN[c(1:3,6)]), "\n") }
set.seed(144); k <- 400; vi <- rep(.001,k); y <- numeric(0); while(length(y)<k){c1<-rnorm(1,.1,sqrt(.001)); if(c1/sqrt(.001)>zc) y<-c(y,c1)}
cat("puniform ML, 400 significant studies, vi=.001:", V(E(puniform(yi=y, vi=vi, side="right", method="ML")), PN[1:3]), " | P:", V(E(puniform(yi=y, vi=vi, side="right", method="P")), PN[1:3]), "\n")
cat("EXPECTED: a tie is treated consistently (P: L.het finite; LNP: estimates); results for large k.\n")

H(16, "snapshot()/req_ni_r(): normal critical value instead of the t-based one used elsewhere [paste puniform 15]")
snap_hand <- function(yi, vi, ycv, te=c(0,.2,.5,.8)) { f <- sapply(te, function(t) dnorm(yi[1],t,sqrt(vi[1]),log=TRUE)-pnorm(ycv,t,sqrt(vi[1]),lower.tail=FALSE,log.p=TRUE)+dnorm(yi[2],t,sqrt(vi[2]),log=TRUE)); exp(f-max(f))/sum(exp(f-max(f))) }
for (n in c(6, 20)) { tob <- c(qt(.975, 2*n-2)*1.02, 0.5); es <- escompute(n1i=c(n,40), n2i=c(n,40), tobs=tob, alpha=.025, side="right", measure="MDT")
  cat(sprintf("n=%d/group, original t=%.3f (p=%.4f, significant); g/se=%.3f; t-based zcv %.3f\n   snapshot(): %s\n   with t-based cv: %s\n", n, tob[1], es$pval[1], es$zval[1], es$zcv[1], paste(round(unlist(snapshot(n1i=c(n,40), n2i=c(n,40), tobs=tob)),4), collapse=" "), paste(round(snap_hand(es$yi, es$vi, es$zcv[1]*sqrt(es$vi[1])),4), collapse=" "))) }

H(17, "meta_plot() odds ratios: wrong rows moved to the right edge after grouping [second paste puniform 6]")
trace("draw_plot_or", where=asNamespace("puniform"), tracer=quote(cat("   x positions passed to the plot:", round(dat$posi, 4), "| cumulative OR:", round(dat$est_cum, 4), "\n")), print=FALSE)
set.seed(41); nn <- c(20000, 15000, 12000, 400, 300, 200, 100, 60); ai <- rbinom(8, nn, .30); ci <- rbinom(8, nn, .20)
cat("3 very large + 5 small studies:\n"); invisible(E(meta_plot(ai=ai, bi=nn-ai, ci=ci, di=nn-ci)))
cat("1 very large + 5 small studies (correct behaviour, for comparison):\n"); invisible(E(meta_plot(ai=ai[c(1,4:8)], bi=(nn-ai)[c(1,4:8)], ci=ci[c(1,4:8)], di=(nn-ci)[c(1,4:8)])))
nn2 <- c(20000,18000,16000,15000,12000,300,200,100); a2 <- rbinom(8,nn2,.3); c2 <- rbinom(8,nn2,.2); cat("5 very large + 3 small studies:\n"); invisible(E(meta_plot(ai=a2, bi=nn2-a2, ci=c2, di=nn2-c2)))
untrace("draw_plot_or", where=asNamespace("puniform"))
cat("EXPECTED: one point at 1 (the grouped large studies) followed by the small studies at their own positions (.52, .43, .36, .24, .18).\n")

H(18, "meta_plot() odds ratios: 'control' risk from group 1 while OR = group 1 vs group 2 [second paste puniform 7: code + numbers]")
nn3 <- rep(c(100,200,400),2); a3 <- round(nn3*.30); c3 <- round(nn3*.10); pc <- transf.ilogit(rma(xi=a3, ni=nn3, measure="PLO", method="PM")$b[1])
bm <- function(p) sapply(c(.2,.5,.8), function(dd) { pe <- pnorm(qnorm(p)+dd); (pe/(1-pe))/(p/(1-p)) })
cat("group 1 risk .30, group 2 risk .10; OR plotted =", round(exp(escalc(measure="OR", ai=a3, bi=nn3-a3, ci=c3, di=nn3-c3)$yi[1]),3), "(group 1 vs group 2, so group 2 is the reference)\n pi_c used by meta_plot =", round(pc,4), "-> benchmark ORs S/M/L:", round(bm(pc),3), "; with the reference group's risk .10:", round(bm(.1),3), "\n")

H(19, "meta_plot() correlations: grouping threshold n > 1300 vs 95%-power n = 1293 [second paste puniform 8]")
cat("pos_95 =", (sqrt(1293)-2)/(sqrt(1300)-2), "; a study with n = 1299:", (sqrt(1299)-2)/(sqrt(1300)-2), "(not grouped although above 1293)\n")

H(20, "meta_plot(gi, vgi) needs n1i and n2i [second paste puniform 9] -- NOT a defect: documented in ?meta_plot")
cat(V(E(meta_plot(gi=c(.3,.5,.2,.4), vgi=c(.04,.05,.02,.03))), "x"), "\n")

H(21, "print.hybridoutput(): '<.001' formatting never applied to Hybrid^0 and Hybrid^R p-values [second paste puniform 10]")
h <- hybrid(yi=c(1.5,1.2), vi=c(.04,.02), side="right", control=list(implementation="two")); out <- capture.output(print(h))
cat("pval.0.hy0 =", h$pval.0.hy0, "; element pval.hy0 exists:", !is.null(h$pval.hy0), "\n"); cat(out[c(4,5,11,12,18,19)], sep="\n"); cat("\nEXPECTED: '<.001' in all three tables\n")

H(22, "var_boot_fis(): correlation matrix not positive definite [second paste puniform 11]")
S <- matrix(.1, 11, 11); S[1,] <- S[,1] <- .5; diag(S) <- 1
cat("min eigenvalue of the matrix built for ri=.5, r=.1, dv=10:", min(eigen(S)$values), "\nvar_boot_fis(ri=.5, n=100, r=.1, dv=10):", V(E(list(x=var_boot_fis(ri=.5, n=100, r=.1, dv=10, reps=200))), "x"), "\n")

H(23, "puniform(): absolute tolerances and search windows make results depend on the unit of yi [new]")
set.seed(2001); g <- gensig(10, .3)
for (m in c("P","LNP","KS","ML")) { cat(m, ":"); for (c in c(1, 1e-2, 1e-4, 1e3)) { r <- E(puniform(yi=g$y*c, vi=g$v*c^2, side="right", method=m)); cat(sprintf("  c=%g: est/c=%s ci/c=[%s, %s];", c, if (inherits(r,"err")) "ERR" else format(r$est/c, digits=6), if (inherits(r,"err")) "" else format(r$ci.lb/c, digits=5), if (inherits(r,"err")) "" else format(r$ci.ub/c, digits=5))) }; cat("\n") }
cat("three studies with SE 1e-6 (yi = 2.5e-6, 3e-6, 4e-6): P est =", E(puniform(yi=1e-6*c(2.5,3,4), vi=rep(1e-12,3), side="right", method="P"))$est, " KS est =", E(puniform(yi=1e-6*c(2.5,3,4), vi=rep(1e-12,3), side="right", method="KS"))$est, " ML est =", E(puniform(yi=1e-6*c(2.5,3,4), vi=rep(1e-12,3), side="right", method="ML"))$est, "\n")
cat("EXPECTED: est/c and ci/c identical for every c (est .3216 P, .3319 LNP, .3099 KS, .3466 ML).\n")

H(24, "method P: p-values of the test of no effect / publication-bias test use a normal approximation at any k, while the CI uses the exact Irwin-Hall distribution [new]")
pih <- function(x, n) { j <- 0:floor(x); sum((-1)^j * choose(n, j) * (x-j)^n)/factorial(n) }
for (zz in list(c(3.5), c(3,3.5), c(3,3.5,4), rep(3,5), rep(2.8,10))) { k <- length(zz); r <- puniform(yi=zz*.2, vi=rep(.04,k), side="right", method="P"); q0 <- pnorm(zz, lower.tail=FALSE)/.025
  cat(sprintf("k=%d z=(%s): reported pval.0=%.4g; exact Irwin-Hall p=%.4g (ratio %.1f)\n", k, paste(zz, collapse=","), r$pval.0, pih(sum(q0), k), r$pval.0/pih(sum(q0), k))) }
cat("smallest attainable pval.0: k=1:", pnorm(-.5/sqrt(1/12)), " k=2:", pnorm(-1/sqrt(2/12)), " k=3:", pnorm(-1.5/sqrt(3/12)), "\n")

H(25, "puni_star(method='P') with an NA row: silently different estimate, pval.het = 0 [new]")
set.seed(2001); g <- gensig(10, .3); gm <- list(y=c(g$y, rnorm(8,.3,sqrt(.05))), v=c(g$v, rep(.05,8)))
cat("complete data (k=18):", V(E(puni_star(yi=gm$y, vi=gm$v, side="right", method="P")), SN), "\nplus one row yi=NA  :", V(E(puni_star(yi=c(gm$y,NA), vi=c(gm$v,.05), side="right", method="P")), c(SN,"k","ksig")), "\n")
cat("ML with the NA row  :", V(E(puni_star(yi=c(gm$y,NA), vi=c(gm$v,.05), side="right")), SN), "\npuniform P, NA row  :", V(E(puniform(yi=c(g$y,NA), vi=c(g$v,.05), side="right")), PN), "\nEXPECTED: NA row dropped (or a clear error)\n")

H(26, "snapshot(): a non-significant original study is accepted without error or warning [new]")
cat("original t=1.0 (n=20+20, p=.16):", paste(round(unlist(E(snapshot(n1i=c(20,40), n2i=c(20,40), tobs=c(1.0,0.5)))),4), collapse=" "), "\nEXPECTED: an error or a message as in hybrid() ('Conventional study is not statistically significant') and req_ni_r(); the likelihood conditions on significance of the original.\n")

H(27, "hybrid(): results depend on the unit of yi [new]")
set.seed(301); mkh <- function(kc, kr, mu, tau, vlo=.02, vhi=.1) { y <- v <- numeric(0); while (length(y) < kc) { a <- runif(1,vlo,vhi); b <- rnorm(1, mu, sqrt(a+tau^2)); if (b/sqrt(a) > zc) { y <- c(y,b); v <- c(v,a) } }; vr <- runif(kr, vlo, vhi); list(y=c(y, rnorm(kr, mu, sqrt(vr+tau^2))), v=c(v, vr), conv=c(rep(1,kc), rep(0,kr))) }
h <- mkh(4,4,.3,.2); HN <- c("est","se","ci.lb","ci.ub","L.0","tau2","L.het","pval.het")
for (c in c(1, .01, 100)) cat(sprintf("c=%g:", c), V(E(hybrid(yi=h$y*c, vi=h$v*c^2, conventional=h$conv, side="right")), HN), "\n")
cat("EXPECTED: est, se, CI scale with c; L.0, L.het unchanged (2.10, 0.44). OBSERVED: se NaN and no CI at c=.01; L.het 3.26 (p=.035) at c=100.\n")

H(28, "no validation of 'side' / 'method': unrelated error messages [new, minor]")
suppressWarnings(rm(es)); cat("side='both'  :", V(E(puniform(yi=c(.5,.6), vi=c(.04,.04), side="both")), "est"), "\nmethod='p'   :", V(E(puniform(yi=c(.5,.6), vi=c(.04,.04), side="right", method="p")), "est"), "\nno yi/vi pair:", V(E(puniform(yi=c(.5,.6), side="right")), "est"), "\n")

cat("\n\n================================ PublicationBias 2.4.0 ================================")
set.seed(1)
mk <- function(k, mu=.3, tau=.2) { y <- v <- numeric(0); while (length(y) < k) { vv <- runif(1,.01,.15); yy <- rnorm(1, mu, sqrt(vv+tau^2)); aff <- yy/sqrt(vv) > 1.96; if (aff || runif(1) < .3) { y <- c(y,yy); v <- c(v,vv) } }; data.frame(yi=y, vi=v) }
d <- mk(30)
H(30, "pubbias_svalue(model_type='fixed'): values$k overwritten by the critical value [paste PublicationBias 1]")
cat("values$k =", Q(pubbias_svalue(d$yi, d$vi, model_type="fixed"))$values$k, "(robust:", Q(pubbias_svalue(d$yi, d$vi))$values$k, "); EXPECTED 30\n")

H(31, "alpha_select not passed on by pubbias_svalue(): robust search and the initial model always use 0.05 [paste PublicationBias 2]")
for (cfg in list(c(.2,.2), c(.01,.3))) { as <- cfg[1]; q <- cfg[2]; r <- Q(pubbias_svalue(d$yi, d$vi, q=q, alpha_select=as)); fe <- function(e, a) Q(pubbias_meta(d$yi, d$vi, selection_ratio=e, alpha_select=a))$stats$estimate
  tr <- tryCatch(uniroot(function(e) fe(e, as) - q, c(1, 200), tol=1e-7)$root, error=function(e) NA)
  cat(sprintf("robust, alpha_select=%g, q=%g (k_affirmative=%d): reported sval_est=%s; pubbias_meta(selection_ratio=reported, alpha_select=%g) estimate=%.5f, with alpha_select=.05: %.5f; selection ratio that really gives q under alpha_select=%g: %.4f\n", as, q, r$values$k_affirmative, format(r$stats$sval_est), as, fe(r$stats$sval_est, as), fe(r$stats$sval_est, .05), as, tr)) }
cat("EXPECTED: corrected estimate at the reported S-value equals q under the alpha_select the user gave. Full brute-force comparison (estimate and CI, fixed model for contrast): rp_pb3.txt section A.\n")
cat("alpha_select=.5, 5 studies with p between .05 and .5:", V(E(list(x=pubbias_svalue(c(.1,.12,-.07,.11,.02), rep(.01,5), alpha_select=.5, model_type="fixed")$stats$sval_est)), "x"), "\nEXPECTED: affirmative status by alpha_select=.5 (3 affirmative studies), no error\n")

H(32, "robust worst-case CI always 95% whatever ci_level [paste PublicationBias 3]")
for (cl in c(.80, .99)) { w <- st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=4, ci_level=cl, return_worst_meta=TRUE)))[2,]; dn <- d[!(d$yi/sqrt(d$vi) > zc),]; t2 <- rma.uni(d$yi, d$vi)$tau2; rt <- robu(yi ~ 1, studynum=1:nrow(dn), data=dn, userweights=1/(dn$vi+t2), var.eff.size=dn$vi, small=TRUE)$reg_table
  cat(sprintf("ci_level=%.2f: worst_case CI reported [%.5f, %.5f]; EXPECTED [%.5f, %.5f]\n", cl, w$ci_lower, w$ci_upper, rt$b.r - qt(1-(1-cl)/2, rt$dfs)*rt$SE, rt$b.r + qt(1-(1-cl)/2, rt$dfs)*rt$SE)) }
cat("consequence for the S-value at ci_level=.99, q=0:", format(Q(pubbias_svalue(d$yi, d$vi, q=0, ci_level=.99))$stats$sval_ci), "; 99% ci_lower at selection ratio 20, 50, 200:", sapply(c(20,50,200), function(e) round(Q(pubbias_meta(d$yi, d$vi, selection_ratio=e, ci_level=.99))$stats$ci_lower, 4)), "\n")

H(33, "'naive CI already contains q' check when favor_positive disagrees with the sign of the estimate [paste PublicationBias 4]")
dn <- data.frame(yi=c(-.5,-.4,-.6,-.3,-.45,-.2,.3,.35), vi=c(.01,.02,.02,.01,.015,.02,.01,.012)); m0 <- Q(pubbias_meta(dn$yi, dn$vi, selection_ratio=1))
cat("naive robust CI [", m0$stats$ci_lower, ",", m0$stats$ci_upper, "], q = -0.1 (inside). pubbias_svalue(q=-.1, favor_positive=TRUE):", paste(sapply(Q(pubbias_svalue(dn$yi, dn$vi, q=-.1))$stats, format), collapse=" / "), "\nEXPECTED: sval_ci '--'\n")

H(34, "favor_positive=FALSE: help says results use recoded signs; estimates are on the original scale; values$q returned sign-flipped [paste PublicationBias 5]")
dm <- transform(d, yi=-yi); cat("pubbias_meta estimate (data mirrored, favor_positive=FALSE):", Q(pubbias_meta(dm$yi, dm$vi, selection_ratio=4, favor_positive=FALSE))$stats$estimate, "(original sign)\n")
cat("pubbias_svalue(q=-0.1, favor_positive=FALSE)$values$q =", Q(pubbias_svalue(dm$yi, dm$vi, q=-.1, favor_positive=FALSE))$values$q, "\n")

H(35, "significance_funnel(): pooled estimates computed only if both est_all and est_worst are missing; 'just significant' line only with plot_pooled=TRUE [paste PublicationBias 6]")
p <- Q(significance_funnel(d$yi, d$vi, est_all=.25)); print(p$layers[[1]]$data)
cat("layers with plot_pooled=FALSE:", sapply(Q(significance_funnel(d$yi, d$vi, plot_pooled=FALSE))$layers, function(l) class(l$geom)[1]), "\n")

H(36, "invalid selection_tails [paste PublicationBias 7]")
cat(V(E(pubbias_meta(d$yi, d$vi, selection_ratio=2, selection_tails=3)), "x"), "\n")

H(37, "pubbias_svalue(model_type='fixed') stops with an error when no selection ratio moves the CI limit to q (typically: naive CI already contains q) [new]")
yi <- c(0.122, -0.058, 0.172, -0.069, 0.815); vi <- c(0.122, 0.031, 0.17, 0.07, 0.159)
cat("naive fixed-effects result:", paste(names(st(Q(pubbias_meta(yi, vi, selection_ratio=1, model_type="fixed")))), sapply(st(Q(pubbias_meta(yi, vi, selection_ratio=1, model_type="fixed"))), format), collapse=" "), "\n")
cat("pubbias_svalue(fixed)             :", V(E(list(x=paste(sapply(pubbias_svalue(yi, vi, model_type="fixed")$stats, format), collapse=" / "))), "x"), "\n")
cat("pubbias_svalue(robust), same data :", paste(sapply(Q(pubbias_svalue(yi, vi))$stats, format), collapse=" / "), "\nEXPECTED: sval_est 6.07, sval_ci '--' with the message that the naive CI already contains q\n")
set.seed(1); n <- 0; nerr <- 0; nnaive <- 0
for (i in 1:600) { k <- sample(4:15,1); v <- runif(k,.01,.2); y <- rnorm(k, runif(1,0,.4), sqrt(v+runif(1,0,.2)^2)); af <- 2*pnorm(-abs(y)/sqrt(v)) < .05 & y > 0; if (!any(af) || all(af)) next
  m0 <- Q(pubbias_meta(y, v, selection_ratio=1, model_type="fixed")); if (m0$stats$estimate <= 0) next; n <- n+1; inc <- m0$stats$ci_lower < 0; nnaive <- nnaive + inc
  r <- tryCatch(Q(pubbias_svalue(y, v, model_type="fixed")), error=function(e) NULL); if (is.null(r)) nerr <- nerr+1 }
cat("random meta-analyses (k 4-15) with positive pooled estimate:", n, "; naive CI contains 0 in", nnaive, "; pubbias_svalue(fixed) errors in", nerr, "\n")

H(38, "NA rows: pubbias_meta()/pubbias_svalue() stop with 'missing value where TRUE/FALSE needed' [new]")
cat("pubbias_meta, one NA yi :", V(E(pubbias_meta(c(d$yi, NA), c(d$vi, .02), selection_ratio=2)$stats), "estimate"), "\npubbias_svalue          :", V(E(pubbias_svalue(c(d$yi, NA), c(d$vi, .02))$stats), "sval_est"), "\n")

H(39, "robust model not invariant to the unit of yi (naive tau^2 from metafor REML with its default absolute threshold) [new]")
for (c in c(1, .01, 1e-4)) { m <- st(Q(pubbias_meta(d$yi*c, d$vi*c^2, selection_ratio=5))); s <- Q(pubbias_svalue(d$yi*c, d$vi*c^2, q=.1*c)); cat(sprintf("c=%g: tau2/c^2=%.6f est/c=%.6f ci_lower/c=%.6f sval_ci=%s\n", c, rma.uni(d$yi*c, d$vi*c^2)$tau2/c^2, m$estimate/c, m$ci_lower/c, format(s$stats$sval_ci))) }

H(40, "robust S-value: the '> selection_ratio_max' flag uses absolute tolerances of 1e-4 on the selection ratio and on the estimate, so it fails for large selection_ratio_max and for data in small units [new]")
set.seed(5); k5 <- 30; v5 <- runif(k5,.01,.05); y5 <- rnorm(k5,.5,sqrt(v5+.01)); y5[1:6] <- c(.02,.05,.08,.01,.1,.06); v5[1:6] <- .02
f5 <- function(e) Q(pubbias_meta(y5, v5, selection_ratio=e))$stats$estimate
for (q in c(.126, .13)) cat(sprintf("q=%.3f: selection ratio at which the corrected estimate equals q (root search to 1e6): %.2f\n", q, uniroot(function(e) f5(e)-q, c(1, 1e6), tol=1e-6)$root))
for (mx in c(500, 1000)) { r <- Q(pubbias_svalue(y5, v5, q=.126, selection_ratio_max=mx)); cat(sprintf("q=.126, selection_ratio_max=%g: sval_est = %s (%s); EXPECTED '> %g'\n", mx, format(r$stats$sval_est, digits=10), class(r$stats$sval_est), mx)) }
for (c in c(1, .1, .01)) { r <- Q(pubbias_svalue(y5*c, v5*c^2, q=.13*c)); cat(sprintf("data and q multiplied by %g, q/c=.13, default selection_ratio_max=200: sval_est = %s (%s); EXPECTED '> 200'\n", c, format(r$stats$sval_est, digits=10), class(r$stats$sval_est))) }

H(41, "fixed model: worst-case CI is z-based while the corrected CI is t-based (small=TRUE), so they disagree in the limit [new, minor]")
print(st(Q(pubbias_meta(d$yi, d$vi, selection_ratio=1e8, model_type="fixed", return_worst_meta=TRUE)))); cat("sval_ci (q=0):", format(Q(pubbias_svalue(d$yi, d$vi, model_type="fixed"))$stats$sval_ci), "although the reported worst-case CI excludes 0\n")
cat("\nDONE\n")
