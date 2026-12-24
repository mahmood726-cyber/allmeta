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
suppressPackageStartupMessages(library(meta)); cat("meta", as.character(packageVersion("meta")), "\n")
msi <- meta:::mean_sd_iqr; msr <- meta:::mean_sd_range; msir <- meta:::mean_sd_iqr_range
cat("\n== I1. method.sd with IQR-only and range-only data ==\n")
d <- data.frame(n=c(40,60,80), median=c(3,4,5), q1=c(2,2.5,3), q3=c(5,7,9), min=c(0.5,0.6,1), max=c(14,20,30))
for (ms in c("Shi","Wan","Cai","QE-McGrath","BC-McGrath")) { set.seed(1)
  m <- TRY(meta::metamean(n=n, median=median, q1=q1, q3=q3, data=d, method.mean="Luo", method.sd=ms))
  if (!is.null(m)) cat(sprintf("  IQR only,  method.sd=%-11s sd = %s   (stored method.sd: %s; approx.sd: %s)\n", ms, S(m$sd,7), m$method.sd, paste(m$approx.sd, collapse=","))) }
for (ms in c("Shi","Wan","Cai","QE-McGrath","BC-McGrath")) { set.seed(1)
  m <- TRY(meta::metamean(n=n, median=median, min=min, max=max, data=d, method.mean="Luo", method.sd=ms))
  if (!is.null(m)) cat(sprintf("  range only, method.sd=%-11s sd = %s\n", ms, S(m$sd,7))) }
for (ms in c("Shi","Wan","Cai","QE-McGrath","BC-McGrath")) { set.seed(1)
  m <- TRY(meta::metamean(n=n, median=median, q1=q1, q3=q3, min=min, max=max, data=d, method.mean="Luo", method.sd=ms))
  if (!is.null(m)) cat(sprintf("  IQR+range,  method.sd=%-11s sd = %s\n", ms, S(m$sd,7))) }
cat("  estmeansd directly, study 1 IQR-only: QE sd", S(estmeansd::qe.mean.sd(q1.val=2, med.val=3, q3.val=5, n=40)$est.sd,7), " BC(avoid.mc) sd", S(estmeansd::bc.mean.sd(q1.val=2, med.val=3, q3.val=5, n=40, avoid.mc=TRUE)$est.sd,7), "\n")
cat("  metacont, IQR only, method.sd = QE-McGrath vs Wan:\n")
for (ms in c("Wan","QE-McGrath")) { m <- TRY(meta::metacont(n.e=n, median.e=median, q1.e=q1, q3.e=q3, n.c=n, median.c=median+1, q1.c=q1, q3.c=q3+2, data=d, method.sd=ms)); if(!is.null(m)) cat("   ", ms, " sd.e", S(m$sd.e,7), " sd.c", S(m$sd.c,7), "\n") }
cat("\n== I2. approx.mean / approx.sd of length 1 ==\n")
m <- TRY(meta::metamean(n=n, median=median, q1=q1, q3=q3, min=min, max=max, data=d, approx.mean="iqr", approx.sd="iqr")); if(!is.null(m)) {cat("  scalar 'iqr': mean", S(m$mean,7), " sd", S(m$sd,7), " k =", m$k, "\n")}
m <- TRY(meta::metamean(n=n, median=median, q1=q1, q3=q3, min=min, max=max, data=d, approx.mean=rep("iqr",3), approx.sd=rep("iqr",3))); if(!is.null(m)) {cat("  vector 'iqr': mean", S(m$mean,7), " sd", S(m$sd,7), " k =", m$k, "\n")}
cat("\n== I3. mean reported without SD, quartiles given, mean outside [q1, q3] ==\n")
m <- TRY(meta::metamean(n=c(40,60), mean=c(9,4), q1=c(1,2.5), q3=c(8,7))); if(!is.null(m)) cat("  sd", S(m$sd,7), "\n")
m <- TRY(meta::metamean(n=c(40,60), mean=c(7,4), q1=c(1,2.5), q3=c(8,7))); if(!is.null(m)) cat("  mean inside: sd", S(m$sd,7), "\n")
cat("\n== I4. Wan table step function vs Wan's own approximation, IQR scenario ==\n")
for (n in c(5:21, 50, 100, 200, 201, 202)) cat(sprintf("  n=%-4d meta sd %.5f   Wan formula sd %.5f   ratio %.4f\n", n, msi(n, 4, 2, 7, "Luo")$sd, 5/(2*qnorm((0.75*n-0.125)/(n+0.25))), msi(n, 4, 2, 7, "Luo")$sd/(5/(2*qnorm((0.75*n-0.125)/(n+0.25))))))
cat("range scenario: n = 50, 51:", S(msr(50, 4, 1, 10)$sd), S(msr(51, 4, 1, 10)$sd), " formula:", S(9/(2*qnorm((50-.375)/50.25))), S(9/(2*qnorm((51-.375)/51.25))), "\n")
cat("simulation, normal(0,1), type-7 quartiles, 40000 samples: mean of IQR-based SD\n"); set.seed(99)
for (n in c(5,6,7,8,9,10,11,12,13,17,18,25,26)) { iq <- replicate(40000, {x <- rnorm(n); diff(quantile(x, c(.25,.75), names=FALSE))})
  cat(sprintf("  n=%-3d meta (table) %.4f   formula %.4f\n", n, mean(msi(rep(n, length(iq)), rep(0, length(iq)), -iq/2, iq/2)$sd), mean(iq/(2*qnorm((0.75*n-0.125)/(n+0.25)))))) }
cat("\n== I5. closed forms in meta vs formulas ==\n")
n <- c(10, 60, 300)
r3 <- function(x) rep(x, 3)
cat("Luo iqr:", S(msi(n, r3(4), r3(2), r3(7))$mean), "| ref", S((0.7+0.39/n)*4.5 + (0.3-0.39/n)*4), "\n")
cat("Luo range:", S(msr(n, r3(4), r3(1), r3(10))$mean), "| ref", S(4/(4+n^.75)*5.5 + n^.75/(4+n^.75)*4), "\n")
cat("Luo iqr.range:", S(msir(n, r3(4), r3(2), r3(7), r3(1), r3(10))$mean), "| ref", S(2.2/(2.2+n^.75)*5.5 + (0.7-0.72/n^.55)*4.5 + (0.3+0.72/n^.55-2.2/(2.2+n^.75))*4), "\n")
cat("Shi sd:", S(msir(n, r3(4), r3(2), r3(7), r3(1), r3(10))$sd), "| ref", S(9/((2+0.14*n^0.6)*qnorm((n-.375)/(n+.25))) + 5/((2+2/(0.07*n^0.6))*qnorm((.75*n-.125)/(n+.25)))), "\n")
cat("Wan mean iqr / range / iqr.range:", S(msi(n,r3(4),r3(2),r3(7),"Wan")$mean), "/", S(msr(n,r3(4),r3(1),r3(10),"Wan")$mean), "/", S(msir(n,r3(4),r3(2),r3(7),r3(1),r3(10),"Wan")$mean), "\n")
cat("NA n:", S(msi(c(NA,60), c(4,4), c(2,2), c(7,7))$sd), " NA q1:", S(msi(c(10,60), c(4,4), c(NA,2), c(7,7))$mean), "\n")
cat("\n== I6. pass-through to estmeansd: reproducibility of metamean(method.mean='BC-McGrath'/'Cai') ==\n")
for (mm in c("BC-McGrath","Cai","QE-McGrath")) for (i in 1:2) { m <- TRY(meta::metamean(n=n, median=median, q1=q1, q3=q3, min=min, max=max, data=d, method.mean=mm, method.sd=mm)); if(!is.null(m)) cat(sprintf("  %-11s call %d: mean %s | sd %s | pooled(random) %.5f [%.5f, %.5f]\n", mm, i, S(m$mean,6), S(m$sd,6), m$TE.random, m$lower.random, m$upper.random)) }
