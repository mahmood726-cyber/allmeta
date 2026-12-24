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
cat("cores: logical", parallel::detectCores(), "physical", parallel::detectCores(logical=FALSE), " default cores for testOutliersMeta =", max(parallel::detectCores() %/% 2, 1), " OS:", .Platform$OS.type, "\n")
set.seed(1); mm <- W(metaplus(yi, sei, data=out, random="mixture", cores=1)); rep1("out mixture", mm)
cat("\n===== testOutliersMeta (mixture), R = 39: same seed twice, cores = 1 =====\n")
for (i in 1:2) { set.seed(42); t1 <- W(testOutliersMeta(mm, R=39, cores=1)); if (inherits(t1,"ERR")) cat("ERROR", t1$msg, "\n") else cat("run", i, "observed", sg(t1$observed), "p", sg(t1$pvalue), " sims head", sg(head(t1$sims,5),4), " n zero sims", sum(t1$sims==0), " [", attr(t1,"secs"), "s]\n") }
cat("p by (b+1)/(R+1) from sims:", sg((sum(t1$sims >= t1$observed)+1)/(length(t1$sims)+1)), "\n")
cat("\n===== same seed twice, default cores =====\n")
for (i in 1:2) { set.seed(42); t2 <- W(testOutliersMeta(mm, R=39)); if (inherits(t2,"ERR")) cat("ERROR", t2$msg, "\n") else cat("run", i, "observed", sg(t2$observed), "p", sg(t2$pvalue), " sims head", sg(head(t2$sims,5),4), " [", attr(t2,"secs"), "s]\n"); if (length(attr(t2,"ws"))) cat("   warnings:", attr(t2,"ws"), "\n") }
cat("\n===== data units: observed LRT statistic and p (cores = 1, seed 42) =====\n")
for (s in c(1e-3, 1e3)) { set.seed(1); ms <- W(metaplus(yi*s, sei*s, data=out, random="mixture", cores=1)); rep1(paste("out mixture s =", s), ms, s=s)
  if (!inherits(ms,"ERR")) { set.seed(42); t3 <- W(testOutliersMeta(ms, R=39, cores=1)); if (inherits(t3,"ERR")) cat("ERROR", t3$msg, "\n") else cat("   observed", sg(t3$observed), "p", sg(t3$pvalue), " sims head", sg(head(t3$sims,5),4), " n zero sims", sum(t3$sims==0), "\n") } }
