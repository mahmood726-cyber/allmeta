source("common.R")
suppressMessages({library(metadat)})
cat("R", as.character(getRversion()), "metafor", as.character(packageVersion("metafor")), "bayesmeta", as.character(packageVersion("bayesmeta")), "\n")
cat("\n=== F: BCG log OR (escalc OR), FE and RE ===\n")
o <- escalc(measure="OR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
fe <- rma(yi, vi, data=o, method="FE"); cat("FE log OR", format(coef(fe),digits=8), "CI", fe$ci.lb, fe$ci.ub, " OR", exp(coef(fe)), exp(fe$ci.lb), exp(fe$ci.ub), " Q", fe$QE, "\n")
for (me in c("REML","PM","DL")) { r <- rma(yi, vi, data=o, method=me); cat(me, "log OR", format(coef(r),digits=8), "CI", r$ci.lb, r$ci.ub, "tau2", r$tau2, "I2", r$I2, "\n") }
rk <- rma(yi, vi, data=o, method="REML", test="knha"); cat("REML knha CI", rk$ci.lb, rk$ci.ub, " PI t(k-1)", exp(coef(rk)+c(-1,1)*qt(.975,12)*sqrt(rk$tau2+rk$se^2)), "\n")
cat("\n=== F.md forest-plot: three trials HR, FE ===\n")
yi3 <- c(-0.3011050927839216,-0.23572233352106983,-0.15082288973458366); se3 <- c(0.06843594798443019,0.06778266535223057,0.06561928356745671)
f3 <- rma(yi3, sei=se3, method="FE"); cat("FE", coef(f3), f3$ci.lb, f3$ci.ub, " HR", exp(coef(f3)), exp(f3$ci.lb), exp(f3$ci.ub), "\n")
r3 <- rma(yi3, sei=se3, method="REML"); k3 <- rma(yi3, sei=se3, method="REML", test="knha"); cat("REML", coef(r3), "tau2", r3$tau2, "I2", r3$I2, " HK CI", k3$ci.lb, k3$ci.ub, " PI t(k-1)", coef(k3)+c(-1,1)*qt(.975,2)*sqrt(r3$tau2+r3$se^2), "\n")

cat("\n=== B6: Normand bayesmeta, MD scale ===\n")
n <- dat.normand1999; e <- escalc(measure="MD", m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=n)
print(cbind(yi=e$yi, sei=sqrt(e$vi)))
library(bayesmeta)
for (sc in c(10, 50)) {
 b <- tryCatch(bayesmeta(y=e$yi, sigma=sqrt(e$vi), tau.prior=function(t) dhalfnormal(t, scale=sc), mu.prior.mean=0, mu.prior.sd=1000), error=function(x) {cat("ERR", conditionMessage(x), "\n"); NULL})
 if (!is.null(b)) { cat("half-normal scale", sc, ", mu prior N(0,1000^2)\n"); print(b$summary); cat("mu 95% shortest CrI:", b$summary[c("95% lower","95% upper"),"mu"], "\n") }
}
b0 <- bayesmeta(y=e$yi, sigma=sqrt(e$vi), tau.prior=function(t) dhalfnormal(t, scale=10)); cat("flat mu, scale 10:\n"); print(b0$summary); cat("tau marginal mean/ median:", b0$summary["mean","tau"], b0$summary["median","tau"], "\n")
cat("equal-tailed mu CrI (scale10, flat):", b0$qposterior(mu=c(.025,.975)), "\n")
cat("stored R (bayes-full-reference.json): tau mean 21.28249 mu median -14.66633 mean -14.72806 SD 7.49562 eq-tailed -29.76924 to -0.01608 predictive SD 22.94749\n")
cat("predictive SD? use b0$post.interval / summary; pred:\n"); print(b0$qposterior(theta=c(.025,.975)))
# SMD scale scale=1 as in B6 text
es <- escalc(measure="SMD", m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=n)
bs <- bayesmeta(y=es$yi, sigma=sqrt(es$vi), tau.prior=function(t) dhalfnormal(t, scale=1)); cat("SMD scale, HN(1), flat mu:\n"); print(bs$summary); cat("eq-tailed mu:", bs$qposterior(mu=c(.025,.975)), "\n")
cat("page (B6 text): tau mean 0.96309 (SD 0.262926), mu median -0.535279 mean -0.537008 SD 0.343795, CrI -1.2286 to 0.145612; predictive SD 1.05587\n")
