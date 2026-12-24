PRELUDE <- "# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists(\"/host/rh/load_cs.R\")) { source(\"/host/rh/load_cs.R\")
} else { suppressPackageStartupMessages({library(metafor); library(clubSandwich); library(robumeta); library(nlme)}); data(corrdat, package=\"robumeta\"); data(hierdat, package=\"robumeta\") }
options(width=220, digits=7)
sg <- function(x) format(signif(as.numeric(x),6))
"
if (file.exists("/host/scratch/rscripts/_prelude.R")) source("/host/scratch/rscripts/_prelude.R") else eval(parse(text=PRELUDE))
# Wald_test small-sample tests (HTZ default, HTA, HTB, EDF, EDT) against covariate units.
# Reference = the same model with both covariates standardised (mean 0, sd 1): the hypothesis
# "both slopes are zero" is the same hypothesis, and Q (chi-sq row) is identical.
# A second reference lowers the cut-off inside matrix_power() from 1e-12 to 1e-300 (patched copy).
dat <- metadat::dat.konstantopoulos2011
set.seed(1); dat$n <- round(exp(rnorm(nrow(dat), 6, 1)))
mp_patched <- function(x, p, symmetric = TRUE, tol = -300) { eig <- eigen(x, symmetric = symmetric); val_p <- with(eig, ifelse(values > 10^tol, values^p, 0)); with(eig, vectors %*% (val_p * t(vectors))) }
fit <- function(d, m) if (m=="rma.mv") rma.mv(yi, vi, mods=~x1+x2, random=~1|district/school, data=d, sigma2=c(0.065,0.033)) else rma(yi, vi, mods=~x1+x2, data=d, tau2=0.08)
run <- function(d, ty, patched=FALSE, m="rma.mv") {
  f <- fit(d, m)
  if (patched) { ns <- if ("clubSandwich" %in% loadedNamespaces()) asNamespace("clubSandwich") else globalenv()
    old <- get("matrix_power", ns); if (!identical(ns, globalenv())) { unlockBinding("matrix_power", ns) }; assign("matrix_power", mp_patched, ns)
    on.exit(assign("matrix_power", old, ns)) }
  as.data.frame(Wald_test(f, constraints=constrain_zero(2:3), vcov=ty, cluster=d$district, test="All")) }
cases <- list("standardised (reference)"=function(d) transform(d, x1=as.numeric(scale(year)), x2=as.numeric(scale(n))),
              "year, n as recorded"=function(d) transform(d, x1=year, x2=n),
              "year centred, n as recorded"=function(d) transform(d, x1=year-1990, x2=n),
              "year, n/1000"=function(d) transform(d, x1=year, x2=n/1000),
              "year centred, n/100"=function(d) transform(d, x1=year-1990, x2=n/100),
              "year centred, log(n)"=function(d) transform(d, x1=year-1990, x2=log(n)),
              "year centred only vs std log n"=function(d) transform(d, x1=year-1990, x2=as.numeric(scale(log(n)))))
cases[["year/10, n in thousands (x1000 smaller units)"]] <- function(d) transform(d, x1=year*10, x2=n*1000)
for (m in c("rma.uni","rma.mv")) for (ty in c("CR0","CR2")) for (nm in names(cases)) { d <- cases[[nm]](dat)
  w <- tryCatch(run(d, ty, FALSE, m), error=function(e) NULL); wp <- tryCatch(run(d, ty, TRUE, m), error=function(e) NULL)
  f <- fit(d, m); se <- coef_test(f, vcov=ty, cluster=d$district)$SE
  cat("\n", m, ty, "|", nm, "| slope SEs:", sg(se[2:3]), "\n")
  if (!is.null(w)) { out <- data.frame(test=w$test, F=signif(w$Fstat,6), df=signif(w$df_denom,6), p=signif(w$p_val,6))
    if (!is.null(wp)) { out$F_cut1e300 <- signif(wp$Fstat,6); out$df_cut1e300 <- signif(wp$df_denom,6); out$p_cut1e300 <- signif(wp$p_val,6) }
    print(out, row.names=FALSE) } else cat("ERROR\n") }
