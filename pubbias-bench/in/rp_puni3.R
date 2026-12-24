library(puniform); suppressPackageStartupMessages(library(metafor))
options(width=220, digits=7)
pdf(NULL)
T <- function(label, expr) {
  cat("\n---", label, "---\n")
  r <- tryCatch(withCallingHandlers(expr, warning=function(w){cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}),
                error=function(e){cat("  [ERROR]", conditionMessage(e), "\n"); NULL})
  invisible(r)
}
zc <- qnorm(.975)
HN <- c("est","se","ci.lb","ci.ub","L.0","pval.0","tau2","tau2.lb","tau2.ub","L.het","pval.het")
V <- function(expr, nm=HN) { r <- tryCatch(suppressMessages(suppressWarnings(expr)), error=function(e) conditionMessage(e)); if (is.character(r)) return(paste("ERROR:", r)); v <- unlist(r[intersect(nm, names(r))]); paste(names(v), signif(v, 6), sep="=", collapse=" ") }

cat("\n==================== A. escompute vs hand / metafor::escalc ====================\n")
mi <- c(.5,.3,-.2); sdi <- c(1,1.2,.9); ni <- c(12,40,25)
e <- escompute(mi=mi, ni=ni, sdi=sdi, alpha=.025, side="right", measure="M"); print(e)
d <- mi/sdi; J <- 1-3/(4*(ni-1)-1); Jex <- exp(lgamma((ni-1)/2)-log(sqrt((ni-1)/2))-lgamma((ni-2)/2))
cat("hand yi:", J*d, " vi:", J^2*(1/ni+d^2/(2*ni)), " p:", pt(mi/(sdi/sqrt(ni)), ni-1, lower.tail=FALSE), "\n")
print(summary(escalc(measure="SMCR", m1i=mi, m2i=0*mi, sd1i=sdi, ni=ni, ri=rep(.5,3))))  # yi = c(ni-1)*(m1-m2)/sd1 ; vi=2(1-r)/n + d^2/(2n) with r=.5 => 1/n + d^2/(2n)
cat("exact J:", Jex, " approx J used:", J, "\n")
e2 <- escompute(tobs=mi/(sdi/sqrt(ni)), ni=ni, alpha=.025, side="right", measure="MT"); cat("MT equals M:", all.equal(e, e2), "\n")
m1 <- c(1.2,.8,.4); m2 <- c(.6,.5,.5); s1 <- c(1,1.1,.9); s2 <- c(1.2,.9,1); n1 <- c(15,40,22); n2 <- c(25,35,22)
e <- escompute(m1i=m1, m2i=m2, n1i=n1, n2i=n2, sd1i=s1, sd2i=s2, alpha=.025, side="right", measure="MD"); print(e)
ec <- escalc(measure="SMD", m1i=m1, m2i=m2, sd1i=s1, sd2i=s2, n1i=n1, n2i=n2, vtype="UB"); print(ec)
cat("max abs diff yi:", max(abs(e$yi-ec$yi)), " vi:", max(abs(e$vi-ec$vi)), "\n")
sp <- sqrt(((n1-1)*s1^2+(n2-1)*s2^2)/(n1+n2-2)); tt <- (m1-m2)/(sp*sqrt(1/n1+1/n2)); cat("hand p:", pt(tt, n1+n2-2, lower.tail=FALSE), " zval>zcv equals p<alpha:", all((e$zval>e$zcv)==(e$pval<.025)), "\n")
e2 <- escompute(tobs=tt, n1i=n1, n2i=n2, alpha=.025, side="right", measure="MDT"); cat("MDT equals MD:", all.equal(e, e2), "\n")
el <- escompute(m1i=m2, m2i=m1, n1i=n2, n2i=n1, sd1i=s2, sd2i=s1, alpha=.025, side="left", measure="MD"); cat("left with swapped groups equals right:", all.equal(e, el), "\n")
e <- escompute(ri=c(.3,-.2,.6), ni=c(30,50,12), alpha=.025, side="right", measure="COR"); print(e); print(escalc(measure="ZCOR", ri=c(.3,-.2,.6), ni=c(30,50,12)))
T("puniform COR: output scale is Fisher z (documented)", { r <- puniform(ri=c(.4,.35,.5,.3), ni=c(40,50,30,60), side="right"); cat(V(r, c("est","ci.lb","ci.ub","est.fe")), "\n") })
T("escompute ni=3 correlation (vi=1/0)", print(escompute(ri=.9, ni=3, alpha=.025, side="right", measure="COR")))
T("escompute ni=2 one-sample (J: 1-3/(4*1-1)=0)", print(escompute(mi=1, sdi=1, ni=2, alpha=.025, side="right", measure="M")))
T("puniform mixing inputs: mi+ni+sdi AND yi/vi given (first wins silently)", cat(V(puniform(mi=c(.5,.6), sdi=c(1,1), ni=c(30,40), yi=c(9,9), vi=c(1,1), side="right"), c("est","ksig")), "\n"))
T("puniform: no usable inputs", puniform(yi=c(.5,.6), side="right"))
T("puniform: side missing", puniform(yi=c(.5,.6), vi=c(.04,.04)))
T("puniform: side='both'", puniform(yi=c(.5,.6), vi=c(.04,.04), side="both"))
T("puniform: method='p' (lower case)", puniform(yi=c(.5,.6), vi=c(.04,.04), side="right", method="p"))
T("puni_star: method='LN1MINP' (not offered)", puni_star(yi=c(.5,.6,.1), vi=c(.04,.04,.04), side="right", method="LN1MINP"))

cat("\n==================== B. hybrid: independent ML check ====================\n")
llh <- function(par, y, v, conv) { M <- par[1]; s <- sqrt(v+par[2]); cv <- zc*sqrt(v); sum(dnorm(y, M, s, log=TRUE) - ifelse(conv==1, ifelse(y > cv, pnorm(cv, M, s, lower.tail=FALSE, log.p=TRUE), pnorm(cv, M, s, log.p=TRUE)), 0)) }
handhy <- function(y, v, conv) { best <- NULL; for (s1 in c(0, mean(y), min(y), max(y))) for (s2 in log(c(1e-4, .01, .1, 1))) { o <- optim(c(s1,s2), function(p) -llh(c(p[1], exp(p[2])), y, v, conv), control=list(reltol=1e-14, maxit=5000)); if (is.null(best) || o$value < best$value) best <- o }
  o0 <- optimize(function(m) -llh(c(m, 0), y, v, conv), c(-50, 50), tol=1e-10); if (o0$objective < best$value) { est <- o0$minimum; t2 <- 0; ll <- -o0$objective } else { est <- best$par[1]; t2 <- exp(best$par[2]); ll <- -best$value }
  H <- numDeriv::hessian(function(p) -llh(p, y, v, conv), c(est, t2)); se <- suppressWarnings(sqrt(diag(solve(H))))
  pd <- function(d) -optimize(function(lt) -llh(c(d, exp(lt)), y, v, conv), c(-40, 10), tol=1e-10)$objective; pd0 <- max(pd(0), llh(c(0,0), y, v, conv))
  c(est=est, se=se[1], L.0wald=est/se[1], L.0prof=2*(ll-pd0), tau2=t2, L.het=2*(ll+o0$objective), ll=ll) }
set.seed(301)
mkh <- function(kc, kr, mu, tau, vlo=.02, vhi=.1) { y <- v <- numeric(0); while (length(y) < kc) { a <- runif(1,vlo,vhi); b <- rnorm(1, mu, sqrt(a+tau^2)); if (b/sqrt(a) > zc) { y <- c(y,b); v <- c(v,a) } }; vr <- runif(kr, vlo, vhi); list(y=c(y, rnorm(kr, mu, sqrt(vr+tau^2))), v=c(v, vr), conv=c(rep(1,kc), rep(0,kr))) }
for (i in 1:8) { cfg <- list(c(4,4,.3,.2), c(4,4,.3,0), c(1,1,.2,0), c(2,6,0,.3), c(10,10,.5,.4), c(6,2,0,0), c(3,3,1.5,.5), c(5,5,.3,.1))[[i]]; h <- mkh(cfg[1], cfg[2], cfg[3], cfg[4])
  cat(sprintf("\nconfig kc=%d kr=%d mu=%.1f tau=%.1f\n", cfg[1], cfg[2], cfg[3], cfg[4])); hh <- handhy(h$y, h$v, h$conv); cat("  hand:", paste(names(hh), signif(hh, 6), sep="=", collapse=" "), "\n")
  cat("  pkg default      :", V(hybrid(yi=h$y, vi=h$v, conventional=h$conv, side="right")), "\n")
  cat("  pkg type=profile :", V(hybrid(yi=h$y, vi=h$v, conventional=h$conv, side="right", control=list(type="profile"))), "\n")
  cat("  pkg L-BFGS-B     :", V(hybrid(yi=h$y, vi=h$v, conventional=h$conv, side="right", control=list(optimizer="L-BFGS-B"))), "\n")
  p <- sample(length(h$y)); cat("  pkg permuted rows:", V(hybrid(yi=h$y[p], vi=h$v[p], conventional=h$conv[p], side="right")), "\n")
  for (c in c(.01, 10, 100)) cat(sprintf("  pkg scaled c=%g (est/c, se/c, tau2/c^2 should match): ", c), V(hybrid(yi=h$y*c, vi=h$v*c^2, conventional=h$conv, side="right")), "\n") }
cat("\n-- hybrid 'two' implementation vs hand --\n")
y2 <- c(.5,.1); v2 <- c(.04,.02); qh <- function(d) c(exp(pnorm(y2[1], d, sqrt(v2[1]), lower.tail=FALSE, log.p=TRUE)-pnorm(zc*sqrt(v2[1]), d, sqrt(v2[1]), lower.tail=FALSE, log.p=TRUE)), pnorm(y2[2], d, sqrt(v2[2]), lower.tail=FALSE))
cat("hand est:", uniroot(function(d) sum(qh(d))-1, c(-5,5), tol=1e-12)$root, " ci:", uniroot(function(d) sum(qh(d))-sqrt(.05), c(-10,5), tol=1e-12)$root, uniroot(function(d) sum(qh(d))-(2-sqrt(.05)), c(-5,5), tol=1e-12)$root, " x=sum q at 0:", sum(qh(0)), " p two-tailed:", 2*min(.5*sum(qh(0))^2, 1-.5*sum(qh(0))^2), "\n")
cat("pkg :", V(hybrid(yi=y2, vi=v2, side="right", control=list(implementation="two")), c("est","ci.lb","ci.ub","L.0","pval.0","est.hyr","ci.lb.hyr","ci.ub.hyr","pval.0.hyr","est.hy0","pval.0.hy0","est.fe","est.repl","pval.repl")), "\n")
T("hybrid two: original not significant", hybrid(yi=c(.2,.1), vi=c(.04,.02), side="right", control=list(implementation="two")))
T("hybrid multiple: conventional study not significant (allowed; truncated from above)", cat(V(hybrid(yi=c(.2,.5,.1,.3), vi=c(.04,.04,.02,.03), conventional=c(1,1,0,0), side="right")), "\n"))
T("hybrid: no replication (all conventional)", cat(V(hybrid(yi=c(.6,.5,.7,.45), vi=c(.04,.04,.05,.03), conventional=c(1,1,1,1), side="right")), "\n"))
T("hybrid: all replications (should equal ML random effects)", { cat(V(hybrid(yi=c(.6,.1,.3,.45,-.1), vi=c(.04,.04,.05,.03,.02), conventional=rep(0,5), side="right")), "\n"); r <- rma(c(.6,.1,.3,.45,-.1), c(.04,.04,.05,.03,.02), method="ML"); cat("  rma ML: est", r$b, "se", r$se, "tau2", r$tau2, "\n") })
T("hybrid with moderator", { set.seed(5); h <- mkh(6,6,.3,.1); x <- rnorm(12); r <- suppressWarnings(hybrid(yi=h$y, vi=h$v, conventional=h$conv, mods=~x, side="right")); print(r) })
T("print.hybridoutput 'two' with tiny p-values (is '<.001' formatting applied?)", print(hybrid(yi=c(1.5,1.2), vi=c(.04,.02), side="right", control=list(implementation="two"))))

cat("\n==================== C. second paste rows 6-9: meta_plot ====================\n")
trace("draw_plot_or", where=asNamespace("puniform"), tracer=quote({cat("  [draw_plot_or receives] posi:", round(dat$posi, 4), "\n  est_cum:", round(dat$est_cum,4), "\n  pos_sm/me/la:", round(c(pos_sm,pos_me,pos_la),4), "\n")}), print=FALSE)
trace("draw_plot_r", where=asNamespace("puniform"), tracer=quote({cat("  [draw_plot_r receives] posi:", round(dat$posi, 4), " ni:", dat$ni, "\n  pos_sm/me/la:", round(c(pos_sm,pos_me,pos_la),4), "\n")}), print=FALSE)
trace("draw_plot_g", where=asNamespace("puniform"), tracer=quote({cat("  [draw_plot_g receives] posi:", round(dat$posi, 4), "\n")}), print=FALSE)
set.seed(41); nn <- c(20000, 15000, 12000, 400, 300, 200, 100, 60); p1 <- .30; p2 <- .20
ai <- rbinom(8, nn, p1); ci <- rbinom(8, nn, p2); bi <- nn-ai; di <- nn-ci
T("OR: 3 very large studies (posi>1) + 5 small", { es <- escalc(measure="OR", ai=ai, bi=bi, ci=ci, di=di); cat("  precision 1/se:", round(1/sqrt(es$vi),2), "\n"); meta_plot(ai=ai, bi=bi, ci=ci, di=di) })
T("OR: 1 very large study", meta_plot(ai=ai[c(1,4:8)], bi=bi[c(1,4:8)], ci=ci[c(1,4:8)], di=di[c(1,4:8)]))
T("OR: 5 very large + 3 small (index beyond rows)", { nn2 <- c(20000,18000,16000,15000,12000,300,200,100); a2 <- rbinom(8,nn2,p1); c2 <- rbinom(8,nn2,p2); meta_plot(ai=a2, bi=nn2-a2, ci=c2, di=nn2-c2) })
cat("\nrow 7: baseline risk group vs OR direction\n")
T("OR: group1 risk .30 (ai/(ai+bi)), group2 risk .10: plotted OR = odds1/odds2 > 1; 'control' risk pi_c taken from group 1", { nn3 <- rep(c(100,200,400),2); a3 <- round(nn3*.30); c3 <- round(nn3*.10); es <- escalc(measure="OR", ai=a3, bi=nn3-a3, ci=c3, di=nn3-c3); cat("  OR (escalc):", round(exp(es$yi),3), "\n"); mp <- rma(xi=a3, ni=nn3, measure="PLO", method="PM"); cat("  pi_c used =", transf.ilogit(mp$b[1]), " (group 1 risk .30; group 2 risk is .10)\n")
   pc <- transf.ilogit(mp$b[1]); cat("  benchmark ORs S/M/L from pi_c=.30:", sapply(c(.2,.5,.8), function(dd) {pe <- pnorm(qnorm(pc)+dd); (pe/(1-pe))/(pc/(1-pc))}), "; from pi_c=.10:", sapply(c(.2,.5,.8), function(dd) {pe <- pnorm(qnorm(.1)+dd); (pe/(1-pe))/(.1/(1-.1))}), "\n"); meta_plot(ai=a3, bi=nn3-a3, ci=c3, di=nn3-c3) })
cat("\nrow 8: correlations 1293 vs 1300\n")
T("r: n = 1295 and 1299 (above the 95%-power n of 1293, below 1300) and 1301", meta_plot(ri=c(.1,.12,.11,.2,.15,.3), ni=c(1301,1299,1295,300,100,50)))
cat("  pos_95 (label position) =", (sqrt(1293)-2)/(sqrt(1300)-2), "; grouping threshold posi > 1 <=> n > 1300\n")
cat("\nrow 9: gi/vgi without n1i/n2i\n")
T("meta_plot(gi, vgi) only", meta_plot(gi=c(.3,.5,.2,.4), vgi=c(.04,.05,.02,.03)))
T("meta_plot(gi, vgi, n1i, n2i)", meta_plot(gi=c(.3,.5,.2,.4), vgi=c(.04,.05,.02,.03), n1i=c(50,40,100,70), n2i=c(50,40,100,70)))
T("meta_plot SMD raw", meta_plot(m1i=c(.3,.5,.2,.4), m2i=rep(0,4), sd1i=rep(1,4), sd2i=rep(1,4), n1i=c(50,40,400,70), n2i=c(50,40,400,70)))
T("meta_plot: no valid input", meta_plot(ri=c(.1,.2)))
untrace("draw_plot_or", where=asNamespace("puniform")); untrace("draw_plot_r", where=asNamespace("puniform")); untrace("draw_plot_g", where=asNamespace("puniform"))

cat("\n==================== D. second paste row 10: print.hybridoutput ====================\n")
T("two-study print", { h <- hybrid(yi=c(1.5,1.2), vi=c(.04,.02), side="right", control=list(implementation="two")); cat("names with pval:", grep("pval", names(h), value=TRUE), "\n"); cat("h$pval.hy0 is NULL:", is.null(h$pval.hy0), " h$pval.0.hy0 =", h$pval.0.hy0, " h$pval.0.hyr =", h$pval.0.hyr, "\n"); out <- capture.output(print(h)); print(out[grepl("pval|e-|<", out)]); cat(out, sep="\n") })

cat("\n==================== E. second paste row 11: var_boot_fis ====================\n")
T("var_boot_fis(ri=.5, n=100, r=.1, dv=10)", { set.seed(1); print(var_boot_fis(ri=.5, n=100, r=.1, dv=10, reps=200)) })
S <- matrix(.1, 11, 11); S[1,] <- S[,1] <- .5; diag(S) <- 1; cat("min eigenvalue of Sigma:", min(eigen(S)$values), "\n")
T("var_boot_fis(ri=.5, n=100, r=.3, dv=10) (PD)", { set.seed(1); print(var_boot_fis(ri=.5, n=100, r=.3, dv=10, reps=2000)) })
T("check var_boot_fis vs R simulation", { set.seed(2); S <- matrix(.3, 11, 11); S[1,] <- S[,1] <- .5; diag(S) <- 1; b <- replicate(2000, { x <- MASS::mvrnorm(100, rep(0,11), S); var(atanh(cor(x)[1,-1])) }); cat("R simulation mean var:", mean(b), " MC se", sd(b)/sqrt(2000), "\n") })
T("var_boot_rmd vs sim", { set.seed(3); print(var_boot_rmd(sd1i=1, sd2i=1, n1i=50, n2i=50, r=.5, dv=10, reps=5000)); cat("expected (1-r)*vi = ", .5*(1/50+1/50), "\n") })
T("var_dif_fis(n=100, r=.5, rho=.3) vs simulation", { print(var_dif_fis(n=100, r=.5, rho=.3)); set.seed(4); S <- matrix(c(1,.3,.3,.3,1,.5,.3,.5,1),3); b <- replicate(20000, { x <- MASS::mvrnorm(100, rep(0,3), S); cc <- cor(x); atanh(cc[1,2])-atanh(cc[1,3]) }); cat("sim var of difference:", var(b), " MC se ~", var(b)*sqrt(2/19999), "\n") })
T("var_dif_rmd / var_pop", { print(var_dif_rmd(sd1i=c(1,1), sd2i=c(1,1), n1i=50, n2i=50, r=.5)); cat("expected 2*(1-r)*(1/n1+1/n2) =", 2*.5*(1/50+1/50), "\n"); print(var_pop(v=.04, r=.5)) })

cat("\n==================== F. oscillation rescue (paste row 8) with heterogeneous data; P/LNP NA rate ====================\n")
set.seed(101); vi <- runif(20,.02,.1); y <- rnorm(20,.3,sqrt(vi+.16))
for (m in c("P","LNP")) { cat(m, "default:", V(puni_star(yi=y, vi=vi, side="right", method=m), c("est","ci.lb","ci.ub","tau2")), "\n"); cat(m, "tol=0 (converged estimates, loop runs to maxit, rescue branch entered):", V(puni_star(yi=y, vi=vi, side="right", method=m, control=list(tol=0, maxit=300)), c("est","ci.lb","ci.ub","tau2")), "\n") }
set.seed(52); R <- 300; res <- NULL
for (r in 1:R) { vi <- runif(10,.02,.1); y <- rnorm(10, .3, sqrt(vi+.09)); for (m in c("P","LNP")) { out <- capture.output(o <- tryCatch(suppressWarnings(puni_star(yi=y, vi=vi, side="right", method=m, control=list(verbose=TRUE))), error=function(e) NULL)); nit <- sum(grepl("^est =", out))
   o2 <- if (is.null(o) || is.na(o$est)) tryCatch(suppressWarnings(puni_star(yi=y, vi=vi, side="right", method=m, control=list(maxit=2000, tau.int=c(0,10), bounds.int=c(min(y)-10, max(y)+10)))), error=function(e) NULL) else NULL
   ml <- tryCatch(suppressWarnings(puni_star(yi=y, vi=vi, side="right")), error=function(e) NULL)
   res <- rbind(res, data.frame(r=r, m=m, na=is.null(o) || is.na(o$est), nit=nit, na_wide=if (is.null(o2)) NA else is.na(o2$est), ml_na=is.null(ml)||is.na(ml$est))) } }
cat("k=10, mu=.3, tau=.3, no selection, 300 datasets\n"); print(aggregate(cbind(na, reached_maxit=nit>=299, ml_na) ~ m, data=res, FUN=sum)); cat("of the NA cases, still NA with maxit=2000 and wide intervals:\n"); print(with(res[res$na,], table(m, na_wide, useNA="ifany"))); cat("iterations among NA cases:\n"); print(with(res[res$na,], table(m, cut(nit, c(-1,0,1,5,50,298,1e4)))))
set.seed(53); res <- NULL
for (r in 1:300) { vi <- runif(10,.02,.1); y <- rnorm(10, .3, sqrt(vi)); for (m in c("P","LNP")) { o <- tryCatch(suppressWarnings(puni_star(yi=y, vi=vi, side="right", method=m)), error=function(e) NULL); res <- rbind(res, data.frame(m=m, na=is.null(o)||is.na(o$est))) } }
cat("k=10, mu=.3, tau=0, no selection: NA estimates of 300:\n"); print(tapply(res$na, res$m, sum))

cat("\n==================== G. bootstrap p-value with failing replicates (paste row 13) ====================\n")
set.seed(131); vi <- runif(8,.2,.6); y <- rnorm(8, 4.7, sqrt(vi))
for (m in c("P","LNP")) T(paste("boot", m, "(effects near 4.7; boot_het searches (-5,5))"), { set.seed(7); o <- puni_star(yi=y, vi=vi, side="right", method=m, boot=TRUE, control=list(reps=1000)); cat(V(o, c("est","tau2","L.het","pval.het")), " pval.boot =", o$pval.boot, "\n")
  ycv <- zc*sqrt(vi); est0 <- suppressWarnings(tryCatch(uniroot(puniform:::pdist_nsig, interval=c(-4,4), tau=0, yi=y, vi=vi, param="est", ycv=ycv, method=m, val="es", cv_P=0)$root, error=function(e) uniroot(puniform:::pdist_nsig, interval=c(-10,10), tau=0, yi=y, vi=vi, param="est", ycv=ycv, method=m, val="es", cv_P=0)$root))
  set.seed(7); Lb <- replicate(1000, puniform:::boot_het(k=8, est0=est0, vi=vi, ycv=ycv, method=m, con=list(tol=.001)))
  cat("est0 =", est0, "; failed (NA) replicates =", sum(is.na(Lb)), "of 1000; reported p (divides by all 1000) =", sum(Lb > o$L.het, na.rm=TRUE)/1000, "; p over valid replicates =", mean(Lb > o$L.het, na.rm=TRUE), "\n") })
cat("\nDONE\n")
