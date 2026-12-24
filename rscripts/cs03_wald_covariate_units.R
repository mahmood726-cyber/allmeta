PRELUDE <- "# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists(\"/host/rh/load_cs.R\")) { source(\"/host/rh/load_cs.R\")
} else { suppressPackageStartupMessages({library(metafor); library(clubSandwich); library(robumeta); library(nlme)}); data(corrdat, package=\"robumeta\"); data(hierdat, package=\"robumeta\") }
options(width=220, digits=7)
sg <- function(x) format(signif(as.numeric(x),6))
"
if (file.exists("/host/scratch/rscripts/_prelude.R")) source("/host/scratch/rscripts/_prelude.R") else eval(parse(text=PRELUDE))
# (a) Wald_test on a meta-regression: rescaling a COVARIATE must not change a test that its slope is zero
#     jointly with another slope. (b) rma.uni with user weights. (c) fine grid of outcome scales.
dat <- metadat::dat.konstantopoulos2011
set.seed(1); dat$n <- round(exp(rnorm(nrow(dat), 6, 1))); dat$z <- rnorm(nrow(dat))
cat("== (a) covariate units: year as given (1976-2000), n as given; test H0: slope(year)=slope(n)=0 ==\n")
for (m in c("rma.uni","rma.mv")) for (cy in c(1, 10, 100, 1000, 1e4)) for (cn in c(1, 1e3, 1e5)) {
  d <- dat; d$yr <- d$year*cy; d$nn <- d$n*cn
  f <- if (m=="rma.uni") rma(yi, vi, mods=~yr+nn, data=d, tau2=0.08) else rma.mv(yi, vi, mods=~yr+nn, random=~1|district/school, data=d, sigma2=c(0.065,0.033))
  for (ty in c("CR0","CR2")) {
  w <- tryCatch(as.data.frame(Wald_test(f, constraints=constrain_zero(2:3), vcov=ty, cluster=d$district, test="All")), error=function(e) conditionMessage(e))
  if (is.character(w)) cat(m, ty, "year x",cy," n x",cn," ERROR:", w, "\n") else
  cat(m, ty, "year x",cy," n x",cn," | chi-sq F", sg(w$Fstat[1]), "| HTZ F,df,p:", sg(w$Fstat[w$test=="HTZ"]), sg(w$df_denom[w$test=="HTZ"]), sg(w$p_val[w$test=="HTZ"]),
      "| EDF F,df,p:", sg(w$Fstat[w$test=="EDF"]), sg(w$df_denom[w$test=="EDF"]), sg(w$p_val[w$test=="EDF"]), "| EDT p:", sg(w$p_val[w$test=="EDT"]), "\n") } }
cat("\n== (b) rma.uni with user weights (weights = 1/vi), outcome rescaled: CR2 SE/s and df ==\n")
for (s in c(1,1e-1,1e-2,3e-3,2e-3,1e-3,1e-4,1e3,1e6,1e8)) { d <- dat; d$yi <- d$yi*s; d$vi <- d$vi*s^2
  f <- rma(yi, vi, mods=~z, data=d, tau2=0.08*s^2, weights=1/d$vi)
  ct <- tryCatch(coef_test(f, vcov="CR2", cluster=d$district), error=function(e) NULL)
  ct0 <- coef_test(f, vcov="CR0", cluster=d$district)
  if (is.null(ct)) cat("s=",s,"error\n") else cat("s=",s," CR2 SE/s:", sg(ct$SE/s), " df:", sg(ct$df_Satt), " | CR0 SE/s:", sg(ct0$SE/s), " df:", sg(ct0$df_Satt), "\n") }
cat("\n== (c) fine grid, rma.mv three-level, CR2: SE/s relative to the scale-1 value, and HTZ ==\n")
f0 <- rma.mv(yi, vi, mods=~z, random=~1|district/school, data=dat, sigma2=c(0.065,0.033)); r0 <- coef_test(f0, vcov="CR2")
for (s in c(1e-2, 7e-3, 5e-3, 4e-3, 3e-3, 2.5e-3, 2e-3, 1.5e-3, 1.2e-3, 1e-3, 5e-4, 1e7, 3e7, 1e8, 1e9)) { d <- dat; d$yi <- d$yi*s; d$vi <- d$vi*s^2
  f <- rma.mv(yi, vi, mods=~z, random=~1|district/school, data=d, sigma2=c(0.065,0.033)*s^2)
  ct <- coef_test(f, vcov="CR2"); w <- tryCatch(Wald_test(f, constrain_zero(1:2), vcov="CR2"), error=function(e) data.frame(Fstat=NA, df_denom=NA, p_val=NA))
  cat("s=",s," SE ratio:", sg(ct$SE/s/r0$SE), " df:", sg(ct$df_Satt), " p:", sg(ct$p_Satt), " | HTZ F, df, p:", sg(w$Fstat), sg(w$df_denom), sg(w$p_val), "\n") }
cat("scale 1: df", sg(r0$df_Satt), " p", sg(r0$p_Satt), "\n")
cat("\n== (d) realistic small-unit data: risk differences for a rare adverse event, 14 trials x 2 time points ==\n")
set.seed(7); k <- 14; dd <- data.frame(study=rep(1:k, each=2), time=rep(1:2, k))
n <- rep(round(runif(k, 4000, 40000)), each=2); p0 <- rep(runif(k, 0.002, 0.008), each=2); u <- rep(rnorm(k, 0, 0.0004), each=2)
p1 <- pmax(p0 + 0.0008 + u, 1e-4); e1 <- rbinom(2*k, n, p1); e0 <- rbinom(2*k, n, p0)
dd$yi <- e1/n - e0/n; dd$vi <- (e1/n)*(1-e1/n)/n + (e0/n)*(1-e0/n)/n; dd$late <- as.numeric(dd$time==2)
cat("study SEs range:", sg(range(sqrt(dd$vi))), "\n")
for (s in c(1, 100, 1000)) { d <- dd; d$yi <- d$yi*s; d$vi <- d$vi*s^2   # 100 = percentage points, 1000 = per 1,000 people
  f <- rma.mv(yi, vi, mods=~late, random=~1|study/time, data=d, sigma2=c(1.6e-7, 0)*s^2)
  for (ty in c("CR0","CR1","CR2","CR3")) { ct <- coef_test(f, vcov=ty); cat(c("risk as proportion  ","","percentage points   ","per 1,000 people    ")[log10(s)+1], ty, " est/s", sg(ct$beta/s), " SE/s", sg(ct$SE/s), " df", sg(ct$df_Satt), " p", sg(ct$p_Satt), "\n") } }
