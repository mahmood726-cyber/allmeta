## header: native (packages installed) or webR (source the CRAN R files)
NATIVE <- requireNamespace("estmeansd", quietly = TRUE) && requireNamespace("metamedian", quietly = TRUE)
if (NATIVE) {
  suppressPackageStartupMessages({library(estmeansd); library(metaBLUE); library(metamedian); library(metafor)})
  E <- asNamespace("estmeansd"); M <- asNamespace("metamedian")
  cat("NATIVE", R.version.string, "estmeansd", as.character(packageVersion("estmeansd")),
      "metamedian", as.character(packageVersion("metamedian")), "metaBLUE", as.character(packageVersion("metaBLUE")),
      "meta", as.character(packageVersion("meta")), "\n")
} else {
  suppressPackageStartupMessages(library(metafor))
  E <- new.env(parent = globalenv()); M <- new.env(parent = E)
  src <- function(dir, env) for (f in list.files(dir, full.names = TRUE)) {
    txt <- suppressWarnings(readLines(f))
    for (p in c("metaBLUE::", "estmeansd::")) txt <- gsub(p, "", txt, fixed = TRUE)
    eval(parse(text = txt), envir = env)
  }
  src("/host/cran/metaBLUE/R", E); src("/host/cran/estmeansd/R", E)
  for (f in setdiff(list.files("/host/cran/metamedian/R", full.names = TRUE), "/host/cran/metamedian/R/data.R")) {
    txt <- suppressWarnings(readLines(f)); for (p in c("metaBLUE::", "estmeansd::")) txt <- gsub(p, "", txt, fixed = TRUE)
    eval(parse(text = txt), envir = M)
  }
  for (nm in ls(E)) assign(nm, get(nm, E)); for (nm in ls(M)) assign(nm, get(nm, M))
  cat("WEBR (sourced CRAN R files)", R.version.string, "\n")
}
TRY <- function(expr) tryCatch(withCallingHandlers(expr, warning = function(w) {cat("  [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}),
                               error = function(e) {cat("  [ERROR]", conditionMessage(e), "\n"); NULL})
S <- function(x, d = 8) paste(signif(x, d), collapse = " ")
cat("\n== L. BC on left-skewed data: lambda stops at the search bound 3 ==\n")
for (cs in list(list(nm="20*Beta(4,1.2)", q=function(p) 20*qbeta(p,4,1.2), m=20*4/5.2, s=20*sqrt(4*1.2/(5.2^2*6.2))),
                list(nm="20*Beta(8,2)", q=function(p) 20*qbeta(p,8,2), m=16, s=20*sqrt(16/(100*11))),
                list(nm="30 - Gamma(2,1) (reflected gamma)", q=function(p) 30-qgamma(1-p,2,1), m=28, s=sqrt(2)),
                list(nm="Weibull(shape 8, scale 10)", q=function(p) qweibull(p,8,10), m=10*gamma(1+1/8), s=10*sqrt(gamma(1+2/8)-gamma(1+1/8)^2)))) {
  for (n in c(50, 400)) { q <- cs$q(c(.25,.5,.75)); b <- TRY(bc.mean.sd(q1.val=q[1], med.val=q[2], q3.val=q[3], n=n, avoid.mc=TRUE))
    raw <- E$find.lambda(NA, q[1], q[2], q3.val=q[3], NA, n, q, "S2")
    cat(sprintf("  %-34s n=%-4d true mean %.4f sd %.4f | quartiles %.4f %.4f %.4f | BC lambda %.5f mean %.4f sd %.4f (sd/true %.3f) | Luo %.4f Wan %.4f\n", cs$nm, n, cs$m, cs$s, q[1], q[2], q[3], raw, b$est.mean, b$est.sd, b$est.sd/cs$s,
        Luo.mean(q, n, "S2")$muhat, Wan.std(q, n, "S2")$sigmahat)) } }
cat("lambda search interval: optimize(lambda.to.err, c(-2, 3)); result then floored at 0 by round_lambda()\n")
cat("\n== M. BC default vs avoid.mc on the same input: mean of 2000 default calls ==\n")
set.seed(5); for (cs in list(c(2,3,5,50), c(1,3,12,200), c(10,17,20,100))) { d <- replicate(2000, {r <- bc.mean.sd(q1.val=cs[1], med.val=cs[2], q3.val=cs[3], n=cs[4]); c(r$est.mean, r$est.sd)})
  a <- bc.mean.sd(q1.val=cs[1], med.val=cs[2], q3.val=cs[3], n=cs[4], avoid.mc=TRUE)
  cat(sprintf("  q=(%g,%g,%g) n=%g: default mean of means %.4f, mean of sds %.4f, median of sds %.4f | avoid.mc %.4f / %.4f\n", cs[1], cs[2], cs[3], cs[4], mean(d[1,]), mean(d[2,]), median(d[2,]), a$est.mean, a$est.sd)) }
cat("\n== N. qe.fit: start values and box for data outside (0.001, 100) ==\n")
for (a in list(list(q1.val=150, med.val=250, q3.val=420, n=80), list(q1.val=1500, med.val=2500, q3.val=4200, n=80), list(min.val=20, q1.val=150, med.val=250, q3.val=420, max.val=2100, n=80))) {
  f <- TRY(do.call(qe.fit, a)); cat(paste(names(a), unlist(a), sep="=", collapse=" "), "\n"); print(lapply(f[c("norm.par","lnorm.par","gamma.par","weibull.par")], signif, 6)); print(signif(f$values, 6)) }
