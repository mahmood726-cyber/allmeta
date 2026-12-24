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
gls <- E$get.location.scale.shape
cat("\n== T1 run-to-run variability (unseeded Monte Carlo) ==\n")
for (cs in list(list(q1=1,med=3,q3=12,n=20), list(q1=1,med=3,q3=12,n=200), list(q1=2,med=3,q3=5,n=50))) {
  b <- replicate(200, {r <- bc.mean.sd(q1.val=cs$q1, med.val=cs$med, q3.val=cs$q3, n=cs$n); c(r$est.mean, r$est.sd)})
  m <- replicate(200, {r <- mln.mean.sd(q1.val=cs$q1, med.val=cs$med, q3.val=cs$q3, n=cs$n); c(r$est.mean, r$est.sd)})
  det <- TRY(bc.mean.sd(q1.val=cs$q1, med.val=cs$med, q3.val=cs$q3, n=cs$n, avoid.mc=TRUE))
  cat(sprintf("S2 q1=%g med=%g q3=%g n=%g\n", cs$q1, cs$med, cs$q3, cs$n))
  cat("  BC  200 calls: mean range", S(range(b[1,]),5), " CV", S(sd(b[1,])/mean(b[1,]),3), "| sd range", S(range(b[2,]),5), " CV", S(sd(b[2,])/mean(b[2,]),3), "\n")
  if (!is.null(det)) cat("  BC  avoid.mc=TRUE (deterministic): mean", S(det$est.mean), "sd", S(det$est.sd), "shape", S(det$shape), "\n")
  cat("  MLN 200 calls: mean range", S(range(m[1,]),5), " CV", S(sd(m[1,])/mean(m[1,]),3), "| sd range", S(range(m[2,]),5), " CV", S(sd(m[2,])/mean(m[2,]),3), "\n")
}
cat("\n== T2 tryCatch(error = NULL) ==\n")
print(TRY(tryCatch(stop("inner failure"), error = NULL)))
cat("mln with negative q1:\n"); r <- TRY(mln.mean.sd(q1.val=-1, med.val=2, q3.val=5, n=50)); if(!is.null(r)) cat("  mean", S(r$est.mean), "sd", S(r$est.sd), "shape", S(r$shape), "\n")
cat("mln with zero q1:\n"); set.seed(1); r <- TRY(mln.mean.sd(q1.val=0, med.val=2, q3.val=5, n=50)); if(!is.null(r)) cat("  mean", S(r$est.mean), "sd", S(r$est.sd), "shape", S(r$shape), "loc", S(r$location), "scale", S(r$scale), "\n")
cat("mln with zero min (S1):\n"); set.seed(1); r <- TRY(mln.mean.sd(min.val=0, med.val=2, max.val=10, n=50)); if(!is.null(r)) cat("  mean", S(r$est.mean), "sd", S(r$est.sd), "shape", S(r$shape), "\n")
cat("mln with zero min (S3):\n"); set.seed(1); r <- TRY(mln.mean.sd(min.val=0, q1.val=1, med.val=2, q3.val=4, max.val=10, n=50)); if(!is.null(r)) cat("  mean", S(r$est.mean), "sd", S(r$est.sd), "shape", S(r$shape), "\n")
cat("\n== T3 zero / negative quantiles in bc.mean.sd ==\n")
for (a in list(list(q1.val=0, med.val=2, q3.val=5, n=50), list(q1.val=-1, med.val=2, q3.val=5, n=50),
               list(min.val=0, med.val=2, max.val=10, n=50), list(min.val=0, q1.val=1, med.val=2, q3.val=4, max.val=10, n=50),
               list(min.val=-3, med.val=2, max.val=10, n=50))) {
  cat(paste(names(a), unlist(a), sep="=", collapse=" "), "\n"); set.seed(1)
  r <- TRY(do.call(bc.mean.sd, a)); if(!is.null(r)) cat("  mean", S(r$est.mean), "sd", S(r$est.sd), "shape", S(r$shape), "loc", S(r$location), "scale", S(r$scale), "\n")
  a$avoid.mc <- TRUE; r <- TRY(do.call(bc.mean.sd, a)); if(!is.null(r)) cat("  avoid.mc: mean", S(r$est.mean), "sd", S(r$est.sd), "\n")
}
cat("\n== T4 qe.fit zero handling: if (min(quants == 0)) ==\n")
for (a in list(list(min.val=0, med.val=2, max.val=10, n=50), list(min.val=0.01, med.val=2, max.val=10, n=50),
               list(q1.val=0, med.val=2, q3.val=5, n=50), list(q1.val=0.01, med.val=2, q3.val=5, n=50),
               list(min.val=0, q1.val=1, med.val=2, q3.val=4, max.val=10, n=50), list(min.val=0.01, q1.val=1, med.val=2, q3.val=4, max.val=10, n=50))) {
  cat(paste(names(a), unlist(a), sep="=", collapse=" "), "\n")
  r <- TRY(do.call(qe.mean.sd, a)); if(!is.null(r)) {cat("  selected", r$selected.dist, "mean", S(r$est.mean), "sd", S(r$est.sd), "\n   values:", paste(names(r$values), signif(r$values,5), collapse="  "), "\n")}
}
cat("\n== T5 unit (scale) equivariance: quantiles x s, report est/s ==\n")
base <- list(S2=c(q1=2, med=3, q3=5), S1=c(min=0.5, med=3, max=14), S3=c(min=0.5, q1=2, med=3, q3=5, max=14))
for (sc in names(base)) for (n in c(30, 400)) {
  cat("--", sc, "n =", n, " base:", paste(base[[sc]], collapse=" "), "\n")
  for (s in c(1e-4, 1e-2, 0.1, 1, 10, 100, 1e3, 1e6)) {
    v <- base[[sc]] * s
    a <- if (sc=="S2") list(q1.val=v[[1]], med.val=v[[2]], q3.val=v[[3]], n=n) else if (sc=="S1") list(min.val=v[[1]], med.val=v[[2]], max.val=v[[3]], n=n) else list(min.val=v[[1]], q1.val=v[[2]], med.val=v[[3]], q3.val=v[[4]], max.val=v[[5]], n=n)
    q <- TRY(do.call(qe.mean.sd, a))
    b <- TRY(do.call(bc.mean.sd, c(a, avoid.mc=TRUE)))
    set.seed(42); m <- TRY(do.call(mln.mean.sd, a))
    cat(sprintf("  s=%-6g QE: %-10s mean/s=%-10.6g sd/s=%-10.6g | BC(avoid.mc): mean/s=%-10.7g sd/s=%-10.7g shape=%-8.5g | MLN(seed 42): mean/s=%-10.6g sd/s=%-10.6g shape=%-8.5g\n",
        s, if(is.null(q)) NA else q$selected.dist, if(is.null(q)) NA else q$est.mean/s, if(is.null(q)) NA else q$est.sd/s,
        if(is.null(b)) NA else b$est.mean/s, if(is.null(b)) NA else b$est.sd/s, if(is.null(b)) NA else b$shape,
        if(is.null(m)) NA else m$est.mean/s, if(is.null(m)) NA else m$est.sd/s, if(is.null(m)) NA else m$shape))
  }
}
cat("\n== T6 QE parameter box: normal sigma capped at 50 (data with SD > 50) ==\n")
for (a in list(list(q1.val=-300, med.val=-100, q3.val=100, n=100), list(q1.val=-30, med.val=-10, q3.val=10, n=100),
               list(min.val=-900, med.val=-100, max.val=700, n=100),
               list(q1.val=432.55, med.val=500, q3.val=567.45, n=100), list(q1.val=43.255, med.val=50, q3.val=56.745, n=100),
               list(q1.val=150, med.val=250, q3.val=420, n=80), list(q1.val=1.5, med.val=2.5, q3.val=4.2, n=80),
               list(q1.val=0.0015, med.val=0.0025, q3.val=0.0042, n=80))) {
  cat(paste(names(a), unlist(a), sep="=", collapse=" "), "\n")
  r <- TRY(do.call(qe.mean.sd, a)); if(!is.null(r)) {cat("  selected", r$selected.dist, "mean", S(r$est.mean), "sd", S(r$est.sd), "| normal fit par", S(r$fitted.dists$norm.par,6), "\n   values:", paste(names(r$values), signif(r$values,5), collapse="  "), "\n")}
  X <- unlist(a)[1:3]; cat("   Luo mean", S(Luo.mean(X, a$n, if(names(a)[1]=="q1.val") "S2" else "S1")$muhat), " Wan sd", S(Wan.std(X, a$n, if(names(a)[1]=="q1.val") "S2" else "S1")$sigmahat), "\n")
}
cat("\n== T7 bc.mean.sd(avoid.mc = TRUE) then get_SE ==\n")
r <- bc.mean.sd(q1.val=2, med.val=3, q3.val=5, n=50, avoid.mc=TRUE); cat("names:", paste(names(r), collapse=","), "\n")
se <- TRY(get_SE(r, nboot=20)); if (!is.null(se)) cat("  est.se", S(se$est.se), "\n")
r2 <- bc.mean.sd(q1.val=2, med.val=3, q3.val=5, n=50); set.seed(3); se <- TRY(get_SE(r2, nboot=50)); if (!is.null(se)) cat("  default object: est.se", S(se$est.se), "\n")
cat("\n== T8 n limits ==\n")
for (n in c(2, 3, 4, 5, 1e6, 1e6+1, 2e6, 10.5)) { cat("n =", n, ":"); r <- TRY(qe.mean.sd(q1.val=2, med.val=3, q3.val=5, n=n)); if(!is.null(r)) cat(" QE", r$selected.dist, S(r$est.mean,6), S(r$est.sd,6));
  b <- TRY(bc.mean.sd(q1.val=2, med.val=3, q3.val=5, n=n, avoid.mc=TRUE)); if(!is.null(b)) cat(" | BC", S(b$est.mean,6), S(b$est.sd,6)); cat("\n")}
cat("Luo/Wan for n = 2e6 (closed forms exist):", S(Luo.mean(c(2,3,5), 2e6, "S2")$muhat), S(Wan.std(c(2,3,5), 2e6, "S2")$sigmahat), "\n")
cat("\n== T9 ties ==\n")
for (a in list(list(q1.val=3, med.val=3, q3.val=5, n=50), list(q1.val=2, med.val=5, q3.val=5, n=50), list(q1.val=3, med.val=3, q3.val=3, n=50),
               list(min.val=1, q1.val=3, med.val=3, q3.val=5, max.val=9, n=50))) {
  cat(paste(names(a), unlist(a), sep="=", collapse=" "), "\n")
  r <- TRY(do.call(qe.mean.sd, a)); if(!is.null(r)) cat("  QE", r$selected.dist, "mean", S(r$est.mean), "sd", S(r$est.sd), "\n")
  set.seed(1); r <- TRY(do.call(bc.mean.sd, a)); if(!is.null(r)) cat("  BC mean", S(r$est.mean), "sd", S(r$est.sd), "shape", S(r$shape), "\n")
  set.seed(1); r <- TRY(do.call(mln.mean.sd, a)); if(!is.null(r)) cat("  MLN mean", S(r$est.mean), "sd", S(r$est.sd), "shape", S(r$shape), "\n")
}
cat("\n== T10 scenario selection with partial NA ==\n")
for (a in list(list(min.val=1, q1.val=2, med.val=3, q3.val=5, max.val=NA, n=50), list(min.val=1, q1.val=2, med.val=3, q3.val=NA, max.val=9, n=50),
               list(min.val=1, q1.val=NA, med.val=3, q3.val=5, max.val=NA, n=50), list(min.val=NA, q1.val=2, med.val=NA, q3.val=5, max.val=NA, n=50))) {
  cat(paste(names(a), unlist(a), sep="=", collapse=" "), "->"); r <- TRY(do.call(qe.mean.sd, a)); if(!is.null(r)) cat(" scenario", r$scenario, "\n")
}
cat("\n== T11 left-skewed data: BC lambda search includes (-2,3) but round_lambda floors at 0; MLN searches (0,10) ==\n")
for (a in list(list(q1.val=10, med.val=17, q3.val=20, n=100), list(q1.val=2, med.val=3, q3.val=10, n=100), list(q1.val=2, med.val=2.2, q3.val=10, n=100))) {
  cat(paste(names(a), unlist(a), sep="=", collapse=" "), "\n")
  X <- unlist(a)[1:3]
  raw <- E$find.lambda(NA, a$q1.val, a$med.val, a$q3.val, NA, a$n, X, "S2"); cat("  find.lambda raw", S(raw), "-> round_lambda", S(E$round_lambda(raw)), "\n")
  b <- TRY(do.call(bc.mean.sd, c(a, avoid.mc=TRUE))); if(!is.null(b)) cat("  BC mean", S(b$est.mean), "sd", S(b$est.sd), "shape", S(b$shape), "\n")
  set.seed(1); m <- TRY(do.call(mln.mean.sd, a)); if(!is.null(m)) cat("  MLN mean", S(m$est.mean), "sd", S(m$est.sd), "shape", S(m$shape), "\n")
  q <- TRY(do.call(qe.mean.sd, a)); if(!is.null(q)) cat("  QE", q$selected.dist, "mean", S(q$est.mean), "sd", S(q$est.sd), "\n")
}
