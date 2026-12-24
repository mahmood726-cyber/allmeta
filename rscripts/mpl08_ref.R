suppressPackageStartupMessages(library(metafor)); cat("metafor", as.character(packageVersion("metafor")), R.version.string, "\n"); options(digits=15)
bcg <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=metadat::dat.bcg)
cat("yi:", format(bcg$yi, digits=17), "\nvi:", format(bcg$vi, digits=17), "\n")
ctl <- list(threshold=1e-13, maxiter=10000, stepadj=0.5)
r <- rma(yi, vi, data=bcg, method="ML", control=ctl); cat("ML tau2", r$tau2, "mu", r$b, "se", r$se, "ll", logLik(r), "\n")
vi <- bcg$vi; yi <- bcg$yi
nll <- function(mu, t2) 0.5*sum(log(2*pi*(vi+t2)) + (yi-mu)^2/(vi+t2))
prof <- function(mu) optimize(function(t2) nll(mu, t2), c(0, 50), tol=1e-14)$objective
fmin <- -as.numeric(logLik(r)); g <- function(mu) 2*(prof(mu)-fmin) - qchisq(.95,1)
cat("profile-likelihood CI for mu:", uniroot(g, c(-3, r$b[1]), tol=1e-13)$root, uniroot(g, c(r$b[1], 2), tol=1e-13)$root, " LRT p (mu = 0):", pchisq(2*(prof(0)-fmin), 1, lower.tail=FALSE), "\n")
f2 <- rma(yi, vi, mods=~ablat+year, data=bcg, method="ML", control=ctl); f1 <- rma(yi, vi, mods=~ablat, data=bcg, method="ML", control=ctl)
cat("ML ablat+year: b", f2$b, "se", f2$se, "tau2", f2$tau2, "ll", logLik(f2), "\nML ablat: b", f1$b, "tau2", f1$tau2, "ll", logLik(f1), " LRT", 2*(logLik(f2)-logLik(f1)), "p", pchisq(2*(logLik(f2)-logLik(f1)),1,lower.tail=FALSE), "\n")
h <- data.frame(g=c(.30,.495,.17,.313,.404,.105), v=c(.02,.03,.025,.04,.015,.05)); d <- rma(g, v, data=h, method="DL"); cat("homogeneous DL: mu", d$b, "se", d$se, "tau2", d$tau2, "Q", d$QE, "\n")
