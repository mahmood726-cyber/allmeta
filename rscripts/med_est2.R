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
cat("\n== A. MLN: dependence on the unit of measurement ==\n")
mlnrow <- function(lab, q, n, s) { set.seed(7); r <- TRY(mln.mean.sd(q1.val=q[1]*s, med.val=q[2]*s, q3.val=q[3]*s, n=n))
  if (!is.null(r)) cat(sprintf("  %-34s s=%-8g shape=%-10.5g mean/s=%-10.6g sd/s=%-10.6g\n", lab, s, r$shape, r$est.mean/s, r$est.sd/s)) }
for (s in c(1, 88.4)) mlnrow("creatinine 0.7/0.9/1.2 mg/dL n=60", c(0.7,0.9,1.2), 60, s)
for (s in c(1, 0.1, 1000)) mlnrow("CRP 0.5/1.5/4 mg/L n=40", c(0.5,1.5,4), 40, s)
for (s in c(1, 60)) mlnrow("stay 2/4/9 h n=120 (h -> min)", c(2,4,9), 120, s)
for (s in c(0.01, 0.1, 1, 10, 100)) mlnrow("symmetric 8/10/12 n=50", c(8,10,12), 50, s)
for (s in c(0.01, 0.1, 1, 10, 100)) mlnrow("symmetric 8/10/12 n=1000", c(8,10,12), 1000, s)
cat("-- lambda-hat from the package's profile criterion vs the same criterion plus the Box-Cox Jacobian (lambda-1)*sum(log x) --\n")
prof <- function(q, n, jac) { h <- floor(0.25*n+1); j <- floor(0.5*n+1); k <- floor(0.75*n+1)
  f <- function(lambda) { t <- if (lambda == 0) log(q) else (q^lambda - 1)/lambda
    mu <- Luo.mean(t, n, "S2")$muhat; sg <- Wan.std(t, n, "S2")$sigmahat
    sum(dnorm(t, mu, sg, log=TRUE)) + (h-1)*pnorm(t[1], mu, sg, log.p=TRUE) + (j-h-1)*log(pnorm(t[2],mu,sg)-pnorm(t[1],mu,sg)) +
      (k-j-1)*log(pnorm(t[3],mu,sg)-pnorm(t[2],mu,sg)) + (n-k)*pnorm(t[3],mu,sg,lower.tail=FALSE,log.p=TRUE) + if (jac) (lambda-1)*sum(log(q)) else 0 }
  suppressWarnings(optimize(f, c(0,10), tol=0.001, maximum=TRUE))$maximum }
for (s in c(1e-2, 0.1, 1, 10, 100)) cat(sprintf("  q=(2,3,5)*%-6g n=30: package criterion lambda=%-9.5g  with Jacobian lambda=%-9.5g\n", s, prof(c(2,3,5)*s, 30, FALSE), prof(c(2,3,5)*s, 30, TRUE)))
for (s in c(1e-2, 0.1, 1, 10, 100)) cat(sprintf("  q=(8,10,12)*%-6g n=50: package criterion lambda=%-9.5g  with Jacobian lambda=%-9.5g\n", s, prof(c(8,10,12)*s, 50, FALSE), prof(c(8,10,12)*s, 50, TRUE)))

cat("\n== B. get_SE: shift.val = 0.5 is in data units ==\n")
for (s in c(0.01, 1, 100)) { r <- qe.mean.sd(q1.val=-0.5*s, med.val=1*s, q3.val=2.5*s, n=30); set.seed(11); se <- TRY(get_SE(r, nboot=200))
  cat(sprintf("  QE q=(-0.5,1,2.5)*%-5g n=30: %s mean/s=%.5g sd/s=%.5g  bootstrap SE/s=%.5g  (naive sd/sqrt(n)/s=%.5g)\n", s, r$selected.dist, r$est.mean/s, r$est.sd/s, if(is.null(se)) NA else se$est.se/s, r$est.sd/sqrt(30)/s)) }
for (s in c(0.01, 1, 100)) { r <- qe.mean.sd(min.val=0.2*s, med.val=3*s, max.val=6*s, n=20); set.seed(11); se <- TRY(get_SE(r, nboot=200))
  cat(sprintf("  QE S1 q=(0.2,3,6)*%-5g n=20: %s mean/s=%.5g sd/s=%.5g  bootstrap SE/s=%.5g\n", s, r$selected.dist, r$est.mean/s, r$est.sd/s, if(is.null(se)) NA else se$est.se/s)) }

cat("\n== C. metamedian::describe_studies skewness test ==\n")
d <- data.frame(q1.g1=c(8,18,28), med.g1=c(10,20,30), q3.g1=c(12,22,32), n.g1=c(100,100,100),
                q1.g2=c(1,2,3), med.g2=c(2,4,6), q3.g2=c(20,40,60), n.g2=c(100,100,100))
ds <- TRY(describe_studies(d, method="qe")); cat("group 1 (symmetric) skew test:\n"); print(ds$skew_test_g1); cat("group 2 (very skewed: 1/2/20) skew test as returned:\n"); print(ds$skew_test_g2)
cat("Bowley g2:", S(ds$bowley_g2), "\n")
cat("expected for group 2: T =", S((d$q1.g2+d$q3.g2-2*d$med.g2)/(d$q3.g2-d$q1.g2)), " critical", S(2.65/sqrt(100)-6/100^2), "\n")
d3 <- data.frame(min.g1=c(0,0), q1.g1=c(10,14), med.g1=c(17,17), q3.g1=c(20,24), max.g1=c(34,34), n.g1=c(100,100))
ds3 <- TRY(describe_studies(d3, method="qe")); cat("S3: row 1 = left-skewed quartiles (10,17,20), row 2 = its mirror image (14,17,24):\n"); print(ds3$skew_test_g1)

cat("\n== D. metamean(mean_method = 'yang') with a zero or negative quantile ==\n")
dy <- data.frame(min.g1=c(0,1,2), med.g1=c(2,4,5), max.g1=c(10,12,11), n.g1=c(50,60,70))
r <- TRY(metamean(dy, mean_method="yang", pool_studies=FALSE)); if(!is.null(r)) print(r)
dy2 <- transform(dy, min.g1=c(-1,1,2)); r <- TRY(metamean(dy2, mean_method="yang", pool_studies=FALSE)); if(!is.null(r)) print(r)
dy3 <- transform(dy, min.g1=c(0.5,1,2)); r <- TRY(metamean(dy3, mean_method="yang", pool_studies=FALSE)); if(!is.null(r)) print(r)
cat("BLUE_s directly on (-1,2,10), n=50:", S(unlist(BLUE_s(c(-1,2,10), 50, "S1")[c("muhat","sigmahat","Var_mu")])), "\n")

cat("\n== E. study reporting BOTH mean/sd and median/quartiles ==\n")
de <- data.frame(q1.g1=c(2,3), med.g1=c(3,5), q3.g1=c(5,9), n.g1=c(50,80), mean.g1=c(4.4,NA), sd.g1=c(3.9,NA))
r <- TRY(metamean(de, mean_method="luo", pool_studies=FALSE)); print(r)
cat("reported mean/SE of study 1: 4.4 /", S(3.9/sqrt(50)), "\n")
r <- TRY(metamedian(de, median_method="qe", pool_studies=FALSE)); print(r)

cat("\n== F. metamedian QE (two.sample.default box): variance of the median vs units ==\n")
for (s in c(1e-3, 1e-2, 0.1, 1, 10, 100, 1e3)) { r <- TRY(qe.study.level(q1.g1=2*s, med.g1=3*s, q3.g1=5*s, n.g1=100))
  r2 <- TRY(qe.study.level(q1.g1=8*s, med.g1=10*s, q3.g1=12*s, n.g1=100))
  cat(sprintf("  s=%-6g (2,3,5): %-10s var/s^2=%-11.6g | (8,10,12): %-10s var/s^2=%-11.6g\n", s, r$selected.dist, r$var/s^2, r2$selected.dist, r2$var/s^2)) }
cat("  reference for N(10, sd=2.965) n=100: var(median) = pi*sd^2/(2n) =", S(pi*(2/qnorm(.75))^2/200), "\n")
dq <- data.frame(q1.g1=c(2,3,2.5,4), med.g1=c(3,5,4,6), q3.g1=c(5,9,7,9), n.g1=c(50,80,60,90))
for (s in c(0.01, 1, 100)) { r <- TRY(metamedian(dq*c(s,s,s,1)[col(dq)], median_method="qe")); cat(sprintf("  pooled median (QE) units x%-5g: est/s=%.6g se/s=%.6g tau2/s^2=%.6g\n", s, r$beta[1]/s, r$se/s, r$tau2/s^2)) }

cat("\n== G. metamean default (MLN + bootstrap): two identical calls ==\n")
for (i in 1:3) { r <- TRY(metamean(dq, nboot=100)); cat(sprintf("  call %d: pooled=%.5f se=%.5f ci=[%.5f, %.5f] tau2=%.5f\n", i, r$beta[1], r$se, r$ci.lb, r$ci.ub, r$tau2)) }

cat("\n== H. cd(): C5 variance uses round(n/4), round(3n/4) (R rounds half to even) ==\n")
for (n in c(6, 8, 10, 12, 14, 16, 18, 20, 22)) { r <- cd(q1=c(2,2), med=c(3,3), q3=c(5,5), n=c(n,n), pool_studies=FALSE); cat(sprintf("  n=%-3d r=%g s=%g  sei=%.6f  sei*sqrt(n)=%.6f\n", n, round(n*.25), round(n*.75), r$sei[1], r$sei[1]*sqrt(n))) }

cat("\n== J. closed forms against the published formulas (own implementation) ==\n")
mx <- 0
for (n in c(3,5,9,10,25,50,51,100,201,202,1000,1e5)) {
  X1 <- c(1,4,10); X2 <- c(2,4,7); X3 <- c(1,2,4,7,10)
  ref <- c((4/(4+n^.75))*(X1[1]+X1[3])/2 + (n^.75/(4+n^.75))*X1[2], (0.7+0.39/n)*(X2[1]+X2[3])/2 + (0.3-0.39/n)*X2[2],
           (2.2/(2.2+n^.75))*(X3[1]+X3[5])/2 + (0.7-0.72/n^.55)*(X3[2]+X3[4])/2 + (0.3+0.72/n^.55-2.2/(2.2+n^.75))*X3[3],
           (X1[3]-X1[1])/(2*qnorm((n-.375)/(n+.25))), (X2[3]-X2[1])/(2*qnorm((.75*n-.125)/(n+.25))),
           (X3[5]-X3[1])/(4*qnorm((n-.375)/(n+.25))) + (X3[4]-X3[2])/(4*qnorm((.75*n-.125)/(n+.25))))
  got <- c(Luo.mean(X1,n,"S1")$muhat, Luo.mean(X2,n,"S2")$muhat, Luo.mean(X3,n,"S3")$muhat, Wan.std(X1,n,"S1")$sigmahat, Wan.std(X2,n,"S2")$sigmahat, Wan.std(X3,n,"S3")$sigmahat)
  mx <- max(mx, abs(got/ref-1)) }
cat("metaBLUE Luo.mean / Wan.std vs formulas, max rel diff over n grid:", S(mx,3), "\n")

cat("\n== K. simulation bias under the stated model (20000 samples each; quantile type 7) ==\n")
set.seed(2026)
simN <- function(n, R=20000) { out <- replicate(R, { x <- rnorm(n); q <- quantile(x, c(0,.25,.5,.75,1), names=FALSE)
    c(Luo.mean(q[c(1,3,5)],n,"S1")$muhat, Luo.mean(q[2:4],n,"S2")$muhat, Luo.mean(q,n,"S3")$muhat,
      Wan.std(q[c(1,3,5)],n,"S1")$sigmahat, Wan.std(q[2:4],n,"S2")$sigmahat, Wan.std(q,n,"S3")$sigmahat,
      ((q[5]-q[1])/((2+0.14*n^0.6)*qnorm((n-.375)/(n+.25))) + (q[4]-q[2])/((2+2/(0.07*n^0.6))*qnorm((.75*n-.125)/(n+.25)))), sd(x), mean(x)) })
  rowMeans(out) }
cat("normal(0,1): mean of estimates [Luo S1,S2,S3 mean | Wan S1,S2,S3 sd | Shi S3 sd | sample sd | sample mean]\n")
for (n in c(5, 6, 8, 10, 13, 25, 100, 400)) cat(sprintf("  n=%-4d", n), sprintf("%8.4f", simN(n)), "\n")
simL <- function(n, sig, R=20000) { tm <- exp(sig^2/2); tsd <- sqrt((exp(sig^2)-1)*exp(sig^2))
  out <- replicate(R, { x <- rlnorm(n, 0, sig); q <- quantile(x, c(0,.25,.5,.75,1), names=FALSE); res <- numeric(0)
    for (sc in c("S1","S2","S3")) { d <- switch(sc, S1=data.frame(min.g1=q[1],med.g1=q[3],max.g1=q[5],n.g1=n), S2=data.frame(q1.g1=q[2],med.g1=q[3],q3.g1=q[4],n.g1=n),
                                                 S3=data.frame(min.g1=q[1],q1.g1=q[2],med.g1=q[3],q3.g1=q[4],max.g1=q[5],n.g1=n))
      r <- metamean(d, mean_method="shi_lognormal", se_method="naive", sd_method="shi_lognormal", pool_studies=FALSE); res <- c(res, r$yi, r$sei*sqrt(n)) }
    c(res, mean(x), sd(x)) })
  cat(sprintf("  lognormal(0,%g) n=%-4d true mean %.4f sd %.4f | shi_lognormal mean,sd: S1 %.4f %.4f  S2 %.4f %.4f  S3 %.4f %.4f | sample mean %.4f sd %.4f\n", sig, n, tm, tsd,
      mean(out[1,]), mean(out[2,]), mean(out[3,]), mean(out[4,]), mean(out[5,]), mean(out[6,]), mean(out[7,]), mean(out[8,]))) }
for (n in c(20, 100, 400)) for (sig in c(0.5, 1)) simL(n, sig, R = 4000)
