library(metafor); library(metadat)
sets <- list()
d <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg); sets$bcg_year <- list(yi=d$yi, vi=d$vi, x=d$year)
sets$bcg_ablat <- list(yi=d$yi, vi=d$vi, x=d$ablat)
r <- dat.raudenbush1985; sets$raud_weeks <- list(yi=r$yi, vi=r$vi, x=r$weeks)
m <- escalc(measure="ZCOR", ri=ri, ni=ni, data=dat.mcdaniel1994); sets$mcd_struct <- list(yi=m$yi, vi=m$vi, x=m$struct %in% "u")
sets$mcd_n <- list(yi=m$yi, vi=m$vi, x=log(m$ni))
h <- dat.hackshaw1998; sets$hack_year <- list(yi=h$yi, vi=h$vi, x=h$year)
b <- escalc(measure="SMD", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=dat.normand1999); sets$norm_n <- list(yi=b$yi, vi=b$vi, x=log(b$n1i+b$n2i))
for (nm in names(sets)) { s <- sets[[nm]]
  fit <- try(rma(s$yi, s$vi, mods=~s$x, scale=~s$x, link="log", method="ML"), silent=TRUE)
  if (inherits(fit,"try-error")) { cat("FAIL", nm, "\n"); next }
  cat("CASE", nm, "\nYI", paste(format(s$yi, digits=15), collapse=","), "\nVI", paste(format(s$vi, digits=15), collapse=","), "\nX", paste(format(as.numeric(s$x), digits=15), collapse=","),
      "\nBETA", paste(format(c(fit$beta, fit$se), digits=12), collapse=","), "\nALPHA", paste(format(c(fit$alpha, fit$se.alpha), digits=12), collapse=","), "\nLL", format(logLik(fit)[1], digits=12), "\nCONV", fit$conv, "\n") }
