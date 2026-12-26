source("common.R")
cat("R", as.character(getRversion()), "metafor", as.character(packageVersion("metafor")), "\n")
cat("\n=== ITEM 3: tau2 CIs (data = page's log RR / SE, as in page's own R call) ===\n")
tol <- 1e-12 * max(1, diff(range(yi))^2, max(se^2))
f <- rma(yi, sei=se, method="REML", control=list(threshold=tol, maxiter=10000))
cat("REML tau2", format(f$tau2, digits=10), "\n")
for (ty in c("PL","QP")) { ct <- confint(f, type=ty, control=list(tol=tol, maxiter=10000)); cat(ty, "\n"); print(round(ct$random,6)); cat("tau2 lb/ub 8dp:", sprintf("%.8f %.8f", ct$random[1,2], ct$random[1,3]), "\n") }
cat("default-control confint PL:\n"); print(confint(rma(yi, sei=se, method="REML"), type="PL")$random)
cat("confint default (Q-profile):\n"); print(confint(rma(yi,sei=se,method="REML"))$random)
# direct independent check: PL bounds by uniroot on REML profile LL
ll <- function(t2){ w<-1/(se^2+t2); mu<-sum(w*yi)/sum(w); -0.5*sum(log(se^2+t2)) -0.5*log(sum(w)) -0.5*sum(w*(yi-mu)^2)}
t2h <- f$tau2; cut <- ll(t2h)-qchisq(.95,1)/2
lo <- uniroot(function(t) ll(t)-cut, c(0,t2h), tol=1e-14)$root; hi <- uniroot(function(t) ll(t)-cut, c(t2h,10), tol=1e-14)$root
cat("independent uniroot PL-REML:", sprintf("%.8f %.8f", lo, hi), "\n")
cat("stored reference (page README): PL-REML 0.1152661 to 0.9646953\n")
# with escalc-from-counts yi (metadat dat.bcg) for comparison
library(metadat); d <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
f2 <- rma(yi, vi, data=d, method="REML", control=list(threshold=tol,maxiter=10000)); print(confint(f2,type="PL",control=list(tol=tol,maxiter=10000))$random)

cat("\n=== ITEM 4: subgroup test candidates ===\n")
# (a) page's construction: separate PM fits per group, FE meta of group estimates
fits <- lapply(split(seq_along(yi), grp), function(ix) rma(yi[ix], sei=se[ix], method="PM", control=list(tol=1e-12)))
mu <- sapply(fits, function(x) as.numeric(x$b)); vars <- sapply(fits, function(x) x$se^2)
print(rbind(mu=mu, se=sqrt(vars), tau2=sapply(fits,function(x)x$tau2)))
bt <- rma(mu, vi=vars, method="FE"); Qb <- bt$QE; cat("(a) page construction: Qbetween", format(Qb,digits=10), "df 2 p", format(pchisq(Qb,2,lower.tail=FALSE),digits=10), "\n")
# manual weighted
w <- 1/vars; m <- sum(w*mu)/sum(w); cat("   manual sum w(mu-m)^2 =", sum(w*(mu-m)^2), "\n")
# (b) meta-regression, common tau2, per estimator
for (me in c("REML","PM","DL","ML","EB","HE","FE")) { r <- rma(yi, sei=se, mods=~factor(grp), method=me); cat(sprintf("(b) mods=~factor(alloc) %-5s QM %.5f df %d p %.5f  tau2 %.5f\n", me, r$QM, r$m, r$QMp, r$tau2)) }
for (me in c("REML","PM","DL")) { r <- rma(yi, sei=se, mods=~factor(grp), method=me, test="knha"); cat(sprintf("(b') knha %-5s QM(F) %.5f p %.5f\n", me, r$QM, r$QMp)) }
# (c) Q-between from FE fits per group
rf <- rma(yi, sei=se, method="FE"); Qw <- sum(sapply(split(seq_along(yi), grp), function(ix) rma(yi[ix], sei=se[ix], method="FE")$QE)); cat("(c) FE: Qtotal", rf$QE, "Qwithin", Qw, "Qbetween", rf$QE-Qw, "\n")
# (d) same with REML per group, PM tau2 each
for (me in c("REML","DL","PM")) { fs <- lapply(split(seq_along(yi), grp), function(ix) rma(yi[ix], sei=se[ix], method=me)); m2 <- sapply(fs,function(x)as.numeric(x$b)); v2 <- sapply(fs,function(x)x$se^2); b2 <- rma(m2, vi=v2, method="FE"); cat(sprintf("(d) separate %s fits + FE comparison: Q %.5f p %.5f\n", me, b2$QE, pchisq(b2$QE,2,lower.tail=FALSE))) }
# (e) default PM control per group (tol default)
fits0 <- lapply(split(seq_along(yi), grp), function(ix) rma(yi[ix], sei=se[ix], method="PM")); m0 <- sapply(fits0,function(x)as.numeric(x$b)); v0<-sapply(fits0,function(x)x$se^2); b0<-rma(m0,vi=v0,method="FE"); cat("(e) default-control PM:", b0$QE, "\n")
cat("stored: Q_bw 1.9172890 p 0.3834123\n")
