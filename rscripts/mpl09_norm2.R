if (file.exists("/host/mpl/load_mp.R")) { source("/host/mpl/load_mp.R")
} else { suppressPackageStartupMessages({library(metafor); library(metaplus)}); cat("metaplus", as.character(packageVersion("metaplus")), "metafor", as.character(packageVersion("metafor")), R.version.string, "\n") }
options(width=200, digits=7)
sg <- function(x, d=6) paste(format(signif(as.numeric(x), d)), collapse=" ")
# run expr, collect warnings, report errors, timing
W <- function(expr) { ws <- character(0); t0 <- Sys.time()
  v <- withCallingHandlers(tryCatch(expr, error=function(e) structure(list(msg=conditionMessage(e)), class="ERR")),
        warning=function(w) { ws <<- c(ws, conditionMessage(w)); invokeRestart("muffleWarning") })
  attr(v, "ws") <- unique(ws); attr(v, "secs") <- round(as.numeric(difftime(Sys.time(), t0, units="secs")),1); v }
rep1 <- function(tag, m, s=1, shift=0) { if (inherits(m,"ERR")) { cat(sprintf("%-28s ERROR: %s\n", tag, m$msg)); return(invisible()) }
  r <- m$results; if (is.null(dim(r))) r <- cbind(r, NA, NA, NA)
  rn <- rownames(r); out <- sprintf("%-28s mu=%s ci=[%s, %s] p=%s", tag, sg((r[1,1]-shift)/s), sg((r[1,2]-shift)/s), sg((r[1,3]-shift)/s), sg(r[1,4],4))
  out <- paste0(out, " tau2/s2=", sg(r[2,1]/s^2))
  if (m$random=="t-dist") out <- paste0(out, " vinv=", sg(r[3,1]))
  if (m$random=="mixture") out <- paste0(out, " tau2out/s2=", sg(r[3,1]/s^2), " pout=", sg(if (m$justfit) plogis(r[4,1]) else r[4,1]))
  if (nrow(r) > c(normal=2,"t-dist"=3,mixture=4)[m$random]) { k0 <- c(normal=2,"t-dist"=3,mixture=4)[m$random]; for (j in (k0+1):nrow(r)) out <- paste0(out, sprintf(" | %s=%s ci=[%s, %s] p=%s", rn[j], sg(r[j,1]/s), sg(r[j,2]/s), sg(r[j,3]/s), sg(r[j,4],4))) }
  out <- paste0(out, " ll=", sg(as.numeric(logLik(m)) + length(m$yi)*log(s), 8), " [", attr(m,"secs"), "s]")
  cat(out, "\n"); if (length(attr(m,"ws"))) cat("     warnings:", paste(attr(m,"ws"), collapse=" || "), "\n"); invisible() }
bcg <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=metadat::dat.bcg); bcg$sei <- sqrt(bcg$vi)
# exact ML profile-likelihood CI for mu in the normal model (own code)
plci <- function(yi, sei, level=0.95) { vi <- sei^2
  nll <- function(mu, t2) 0.5*sum(log(2*pi*(vi+t2)) + (yi-mu)^2/(vi+t2))
  prof <- function(mu) optimize(function(t2) nll(mu, t2), c(0, 100*var(yi)+100*max(vi)), tol=1e-12)$objective
  full <- optim(c(mean(yi), var(yi)), function(p) if (p[2]<0) 1e100 else nll(p[1],p[2]), control=list(reltol=1e-14, maxit=5000))
  w <- 20*sd(yi)+20*max(sei); rg <- range(yi)+c(-1,1)*max(sei)
  fmin <- min(full$value, optimize(prof, rg, tol=1e-12)$objective); muh <- optimize(prof, rg, tol=1e-12)$minimum
  g <- function(mu) 2*(prof(mu)-fmin) - qchisq(level,1)
  c(mu=muh, lb=uniroot(g, c(muh-w, muh), tol=1e-10)$root, ub=uniroot(g, c(muh, muh+w), tol=1e-10)$root, p0=pchisq(2*(prof(0)-fmin),1,lower.tail=FALSE)) }
tight <- list(threshold=1e-13, maxiter=10000, stepadj=0.5)
cmp <- function(tag, y, se) { m <- W(metaplus(y, se)); rep1(tag, m); r <- rma(y, sei=se, method="ML", control=tight); e <- plci(y, se)
  cat(sprintf("        reference: mu=%s ci=[%s, %s] p=%s tau2=%s ll=%s\n", sg(r$b), sg(e[2]), sg(e[3]), sg(e[4],4), sg(r$tau2), sg(logLik(r),8))) }
cat("===== A. finer grid of units, dat.bcg log RR (reference: mu -0.711199, CI [-1.08879, -0.354976], p 0.0008618, tau2 0.280028) =====\n")
for (s in c(0.005, 0.02, 0.05, 20, 50, 100, 200, 500)) rep1(paste("s =", s), W(metaplus(bcg$yi*s, bcg$sei*s)), s=s)
cat("\n===== B. data sets in their natural units =====\n")
d <- escalc("MD", m1i=m1i, sd1i=sd1i, n1i=n1i, m2i=m2i, sd2i=sd2i, n2i=n2i, data=metadat::dat.normand1999); cmp("normand1999 MD (days)", d$yi, sqrt(d$vi))
cmp("normand1999 MD in hours (x24)", d$yi*24, sqrt(d$vi)*24)
cmp("normand1999 MD in weeks (/7)", d$yi/7, sqrt(d$vi)/7)
bw <- data.frame(yi=c(-120, -45, -210, 30, -95, -160, -20, -75, -130, -60), sei=c(40, 55, 70, 35, 60, 80, 45, 50, 65, 30)); cmp("birth weight MD (grams, illustrative)", bw$yi, bw$sei)
cmp("  same in kilograms", bw$yi/1000, bw$sei/1000)
rd <- escalc("RD", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=metadat::dat.bcg); cmp("bcg risk difference (proportion)", rd$yi, sqrt(rd$vi)); cmp("bcg risk difference (per 100000)", rd$yi*1e5, sqrt(rd$vi)*1e5)
cat("\n===== C. what the optimiser returns at s = 1000: start value against fit =====\n")
y <- bcg$yi*1000; se <- bcg$sei*1000; dl <- rma(y, sei=se, method="DL"); m <- metaplus(y, se, justfit=TRUE)
cat("DL start + 0.001: mu", sg(dl$b+0.001,10), "tau2", sg(dl$tau2+0.001,10), "\nmetaplus fit    : mu", sg(m$results[1],10), "tau2", sg(m$results[2],10), " convergence code", m$fittedmodel@details$convergence, " message:", m$fittedmodel@details$message, "\n")
cat("logLik at the returned fit", sg(logLik(m),10), " at the ML optimum", sg(logLik(rma(y, sei=se, method="ML", control=tight)),10), "\n")
