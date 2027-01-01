suppressMessages({library(metafor); library(metadat); library(bayesmeta)})
options(digits=10)
n <- dat.normand1999
es <- suppressWarnings(escalc(measure="SMD", m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=n))
for (pr in list(c(delta=0.01,eps=1e-4), c(delta=0.001,eps=1e-6), c(delta=0.0001,eps=1e-8))) {
 b <- bayesmeta(y=es$yi, sigma=sqrt(es$vi), tau.prior=function(t) dhalfnormal(t, scale=1), delta=pr[1], epsilon=pr[2])
 cat("delta", pr[1], "eps", pr[2], ": tau mean", b$summary["mean","tau"], " mu median", b$summary["median","mu"], "mean", b$summary["mean","mu"], "sd", b$summary["sd","mu"], " eq-tailed", b$qposterior(mu=c(.025,.975)), " predictive(theta) sd", b$summary["sd","theta"], "\n") }
cat("independent integrate: mu median -0.5352786939 mean -0.5370077107 sd 0.3437952776 eq-tailed -1.2286001416 0.1456118580\n")
e <- escalc(measure="MD", m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=n)
b <- bayesmeta(y=e$yi, sigma=sqrt(e$vi), tau.prior=function(t) dhalfnormal(t, scale=10), delta=0.0001, epsilon=1e-8)
cat("MD HN(10): tau mean", b$summary["mean","tau"], " mu median", b$summary["median","mu"], "mean", b$summary["mean","mu"], "sd", b$summary["sd","mu"], " eq-tailed", b$qposterior(mu=c(.025,.975)), "\n")
cat("independent integrate MD (item7b.R, corrected): tau mean 21.28248802 mu mean -14.72806389 sd 7.495624430 median -14.66632756 eq -29.76924449 -0.01608146\n")
cat("stored base-R (bayes-full-reference.json): tau mean 21.28249 mu median -14.66633 mean -14.72806 SD 7.49562 eq -29.76924 -0.01608\n")
