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
cat("\n== P. cd(): study with mean/sd AND median/quartiles ==\n")
r <- cd(q1=c(2,3,2), med=c(3,5,4), q3=c(5,9,7), n=c(50,80,60), mean=c(4.4,NA,NA), sd=c(3.9,NA,NA), pool_studies=FALSE); print(r)
cat("get.scenario.cd for study 1:", M$get.scenario.cd(q1=2,med=3,q3=5,mean=4.4,sd=3.9,med.var=NA,med.ci.lb=NA,med.ci.ub=NA,alpha.1=NA,alpha.2=NA), "\n")
cat("\n== Q. cd(): the four sei values pinned in the allmeta test ==\n")
for (n in c(10,12,14,16)) cat(n, sprintf("%.6f", cd(q1=c(2,2), med=c(3,3), q3=c(5,5), n=c(n,n), pool_studies=FALSE)$sei[1]), "\n")
A <- list(q1=c(2,2.5,2,3), med=c(3,4,3.5,5), q3=c(5,6,6,8), n=c(10,14,40,22)); r <- do.call(cd, c(A, list(pool_studies=TRUE))); cat("pooled RE:", S(c(r$pooled.est, r$ci.lb, r$ci.ub), 10), "\n")
cat("\n== R. estmeansd zero-quantile reference values for the allmeta pin (QE) ==\n")
for (a in list(list(min.val=0, med.val=2, max.val=10, n=50), list(q1.val=0, med.val=2, q3.val=5, n=50), list(min.val=0, q1.val=1, med.val=2, q3.val=4, max.val=10, n=50))) { r <- do.call(qe.mean.sd, a)
  cat(r$selected.dist, S(r$est.mean, 10), S(r$est.sd, 10), "| values", S(r$values, 9), "| lnorm par", S(r$fitted.dists$lnorm.par, 8), "\n") }
cat("\n== S. BC avoid.mc reference values for the allmeta pin ==\n")
for (a in list(c(2,3,5,50), c(1,3,12,20), c(10,17,20,100))) { r <- bc.mean.sd(q1.val=a[1], med.val=a[2], q3.val=a[3], n=a[4], avoid.mc=TRUE); cat(S(a), "->", S(c(r$est.mean, r$est.sd, r$shape), 10), "\n") }
cat("\n== T. MLN lambda (deterministic part) for the allmeta pin ==\n")
for (s in c(0.01, 0.1, 1, 10, 100)) { set.seed(1); r <- mln.mean.sd(q1.val=8*s, med.val=10*s, q3.val=12*s, n=50); cat("8/10/12 x", s, "shape", S(r$shape, 9), "location", S(r$location, 9), "scale", S(r$scale, 9), "\n") }
for (s in c(0.1, 1)) { set.seed(1); r <- mln.mean.sd(q1.val=0.5*s, med.val=1.5*s, q3.val=4*s, n=40); cat("0.5/1.5/4 x", s, "shape", S(r$shape, 9), "location", S(r$location, 9), "scale", S(r$scale, 9), "\n") }
