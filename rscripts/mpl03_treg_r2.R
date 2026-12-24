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
# deterministic data sets: 'out' = 12 studies, one gross outlier; 'nrm' = normal-looking data
se12 <- c(.12,.15,.18,.2,.22,.25,.28,.3,.16,.21,.26,.19)
out <- data.frame(yi = c(.31,.22,.45,.18,.35,.27,.40,.12,.33,.29,.24, 2.60), sei = se12)
nrm <- data.frame(yi = 0.3 + c(-.42,.31,-.12,.55,-.63,.18,.07,-.27,.36,-.08,.49,-.44)*0.45, sei = se12)
cat("===== t-dist meta-regression: centred vs uncentred moderator (same model; slope, tau2, vinv, logLik must agree) =====\n")
out$xc <- c(-10,-8,-6,-4,-2,0,2,4,6,8,10,1); out$y2 <- out$yi + 0.05*out$xc
for (sh in c(0, 20, 100, 2000)) { out$x <- out$xc + sh
  rep1(paste("normal, x = xc +", sh), W(metaplus(y2, sei, mods=x, data=out, justfit=TRUE)))
  rep1(paste("t-dist, x = xc +", sh), W(metaplus(y2, sei, mods=x, data=out, random="t-dist", justfit=TRUE))) }
cat("\n===== full fit with CI, centred and x = xc + 100 =====\n")
out$x <- out$xc; rep1("t-dist full, centred", W(metaplus(y2, sei, mods=x, data=out, random="t-dist")))
out$x <- out$xc + 100; rep1("t-dist full, +100", W(metaplus(y2, sei, mods=x, data=out, random="t-dist")))
