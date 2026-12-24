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
cat("===== A. normal model vs metafor ML and an exact profile CI (dat.bcg log RR) =====\n")
m <- W(metaplus(yi, sei, data=bcg)); rep1("metaplus normal", m)
r <- rma(yi, vi, data=bcg, method="ML"); cat("rma ML: mu", sg(r$b), "tau2", sg(r$tau2), "Wald ci", sg(c(r$ci.lb, r$ci.ub)), "ll", sg(logLik(r),8), "\n")
cat("own exact profile CI:", sg(plci(bcg$yi, bcg$sei)), "\n")
cat("\n===== B. scale equivariance: yi and sei multiplied by s; columns are divided back =====\n")
for (s in c(1e-6, 1e-4, 1e-3, 1e-2, 0.1, 1, 10, 1e3, 1e6)) { y <- bcg$yi*s; se <- bcg$sei*s; rep1(paste("s =", s), W(metaplus(y, se)), s=s) }
cat("\n===== C. shift equivariance: constant added to yi; mu and CI shifted back (p tests mu=0 so differs) =====\n")
for (cc in c(0, 10, 1e3, 1e5, -1e6)) { y <- bcg$yi+cc; rep1(paste("shift =", cc), W(metaplus(y, bcg$sei)), shift=cc); cat("        exact:", sg(plci(y, bcg$sei)[1:3]-cc), "\n") }
cat("\n===== D. row order =====\n")
set.seed(1); o <- sample(nrow(bcg)); rep1("original", W(metaplus(yi, sei, data=bcg))); rep1("shuffled", W(metaplus(yi, sei, data=bcg[o,]))); rep1("reversed", W(metaplus(yi, sei, data=bcg[13:1,])))
cat("\n===== E. missing values =====\n")
d <- bcg; d$yi[3] <- NA; rep1("NA in yi[3]", W(metaplus(yi, sei, data=d))); rep1("  same, row dropped", W(metaplus(yi, sei, data=bcg[-3,])))
d <- bcg; d$sei[5] <- NA; rep1("NA in sei[5]", W(metaplus(yi, sei, data=d))); rep1("  same, row dropped", W(metaplus(yi, sei, data=bcg[-5,])))
d <- bcg; d$sei[5] <- 0; rep1("sei[5] = 0", W(metaplus(yi, sei, data=d)))
d <- bcg; d$sei[5] <- -d$sei[5]; rep1("sei[5] negative", W(metaplus(yi, sei, data=d)))
d <- bcg; d$ablat[2] <- NA; rep1("NA in mods[2]", W(metaplus(yi, sei, mods=ablat, data=d))); rep1("  same, row dropped", W(metaplus(yi, sei, mods=ablat, data=bcg[-2,])))
cat("\n===== F. small k =====\n")
for (k in 2:5) { rep1(paste("k =", k, "normal"), W(metaplus(yi, sei, data=bcg[1:k,]))); if (k>2) cat("        exact:", sg(plci(bcg$yi[1:k], bcg$sei[1:k])), "\n") }
cat("\n===== G. tau2 = 0 boundary =====\n")
y <- rep(0.3, 8); se <- c(.1,.12,.15,.2,.22,.25,.3,.35); rep1("all yi equal", W(metaplus(y, se))); cat("        exact:", sg(plci(y, se)), " FE Wald:", sg(0.3 + c(-1,1)*1.959964/sqrt(sum(1/se^2))), "\n")
set.seed(5); y <- 0.3 + se*c(-.5,.4,-.2,.3,.1,-.3,.2,-.1); rep1("homogeneous (tau2hat=0)", W(metaplus(y, se))); cat("        exact:", sg(plci(y, se)), "\n")
for (s in c(1e-3, 1e3)) rep1(paste("  same, s =", s), W(metaplus(y*s, se*s)), s=s)
cat("\n===== H. meta-regression (ablat) vs rma ML; moderator rescaled; yi rescaled =====\n")
r <- rma(yi, vi, mods=~ablat, data=bcg, method="ML"); cat("rma ML: b", sg(r$b), "tau2", sg(r$tau2), "LRT p slope", sg(anova(r, rma(yi, vi, data=bcg, method="ML"))$pval), " Wald ci slope", sg(c(r$ci.lb[2], r$ci.ub[2])), "\n")
rep1("mods=ablat", W(metaplus(yi, sei, mods=ablat, data=bcg)))
for (a in c(1e-3, 1e3)) { d <- bcg; d$x <- d$ablat*a; m <- W(metaplus(yi, sei, mods=x, data=d)); if (!inherits(m,"ERR")) { m$results[3,1:3] <- m$results[3,1:3]*a }; rep1(paste("ablat x", a, "(slope x a)"), m) }
for (s in c(1e-4, 1e3)) { d <- bcg; d$y <- d$yi*s; d$se <- d$sei*s; rep1(paste("yi,sei x", s), W(metaplus(y, se, mods=ablat, data=d)), s=s) }
d <- bcg; d$year2 <- d$year; rep1("mods=year (uncentred)", W(metaplus(yi, sei, mods=year, data=d))); r <- rma(yi, vi, mods=~year, data=bcg, method="ML"); cat("        rma ML: b", sg(r$b), "tau2", sg(r$tau2), "\n")
rep1("two mods", W(metaplus(yi, sei, mods=cbind(ablat, year), data=bcg))); r <- rma(yi, vi, mods=~ablat+year, data=bcg, method="ML"); cat("        rma ML: b", sg(r$b), "tau2", sg(r$tau2), "\n")
cat("\n===== I. summary output and p-value type =====\n")
m <- metaplus(yi, sei, data=bcg); print(summary(m)); r0 <- rma(yi, vi, data=bcg, method="ML")
cat("Wald z p (rma ML):", sg(r0$pval), " LRT p (own):", sg(plci(bcg$yi,bcg$sei)[4]), " metaplus p:", sg(m$results[1,4]), "\n")
