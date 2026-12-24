# Generator for rbug-mf-tol-reference.json: metafor fits with tight convergence control
# (control = list(tol = 1e-12, ...)), so the reference is the converged value rather than
# the value at metafor's default absolute tolerances. R 4.5.1, metafor 4.8-0.
suppressPackageStartupMessages(library(metafor))
tight <- list(tol=1e-12, maxiter=10000, threshold=1e-14, stepadj=0.5)
dat <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
set.seed(5); pr <- data.frame(xi=rbinom(12, 2000, plogis(rnorm(12, -3.5, 0.25))), ni=2000)
pr <- escalc(measure="PR", xi=xi, ni=ni, data=pr)
set.seed(11); nz <- data.frame(yi=rnorm(9, 0.2, 0.05), vi=runif(9, 0.02, 0.2))   # near-zero heterogeneity
set.seed(12); k2 <- data.frame(yi=c(0.1, 0.9), vi=c(0.04, 0.09))
k3 <- data.frame(yi=c(0.1, 0.9, 0.35), vi=c(0.04, 0.09, 0.02))
tiny <- data.frame(yi=c(dat$yi[1:6], -0.5), vi=c(dat$vi[1:6], 1e-10))            # one study SE 1e-5
sets <- list(bcg=data.frame(yi=c(dat$yi), vi=c(dat$vi)), prop=data.frame(yi=c(pr$yi), vi=c(pr$vi), xi=pr$xi, ni=pr$ni), nearzero=nz, k2=k2, k3=k3, tiny=tiny)
meths <- c("DL","PM","REML","ML","EB","SJ","HE","HS","HSk","PMM","GENQM")
out <- list()
for (nm in names(sets)) { d <- sets[[nm]]; o <- list(yi=d$yi, vi=d$vi); if (!is.null(d$xi)) { o$xi <- d$xi; o$ni <- d$ni }
  for (m in meths) { r <- tryCatch(rma(yi, vi, data=d, method=m, control=tight), error=function(e) NULL)
    if (is.null(r)) next
    o[[m]] <- list(tau2=r$tau2, mu=c(r$beta), se=r$se, I2=r$I2, H2=r$H2, QE=r$QE)
    rd <- tryCatch(rma(yi, vi, data=d, method=m), error=function(e) NULL); if (!is.null(rd)) o[[m]]$tau2_default <- rd$tau2
    ci <- tryCatch(confint(r, control=list(tol=1e-14, maxiter=10000)), error=function(e) NULL)
    if (!is.null(ci)) o[[m]]$ci <- list(tau2=ci$random[1,2:3], I2=ci$random[3,2:3], H2=ci$random[4,2:3])
    if (m %in% c("REML","PM")) { cid <- tryCatch(confint(rma(yi,vi,data=d,method=m)), error=function(e) NULL); if (!is.null(cid)) o[[m]]$ci_default <- cid$random[1,2:3] }
    if (m %in% c("REML","ML")) { o[[m]]$ll <- c(logLik(r)); pl <- tryCatch(confint(r, type="PL", control=list(tol=1e-14)), error=function(e) NULL); if (!is.null(pl)) o[[m]]$pl <- pl$random[1,2:3] }
  }
  out[[nm]] <- o }
f <- function(x) if (is.list(x)) paste0("{", paste0('"', names(x), '":', sapply(x, f), collapse=","), "}") else if (length(x) > 1) paste0("[", paste(sprintf("%.17g", x), collapse=","), "]") else sprintf("%.17g", x)
writeLines(gsub("NaN|NA", "null", f(out)), "rbug-mf-tol-reference.json"); cat("done\n")
for (nm in names(out)) cat(nm, "PM", out[[nm]]$PM$tau2, out[[nm]]$PM$tau2_default, "REML", out[[nm]]$REML$tau2, "ci", out[[nm]]$REML$ci$tau2, "\n")
