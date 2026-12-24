# Coverage of puni_star() ML CIs under its own model. Time-boxed; rows printed as each cell finishes.
library(puniform); library(parallel)
options(width=250)
t0 <- Sys.time(); el <- function() as.numeric(difftime(Sys.time(), t0, units="mins"))
cl <- tryCatch({ c0 <- makeCluster(3); clusterEvalQ(c0, {library(puniform); pdf(NULL)}); clusterSetRNGStream(c0, 20261225); c0 }, error=function(e) { cat("cluster failed:", conditionMessage(e), "-> serial\n"); NULL })
set.seed(20261225)
one <- function(i, k, mu, tau, pns) { zc <- qnorm(.975); y <- v <- numeric(0)
  while (length(y) < k) { n <- 200; vv <- runif(n, .02, .1); yy <- rnorm(n, mu, sqrt(vv+tau^2)); s <- (yy/sqrt(vv) > zc) | (runif(n) < pns); y <- c(y, yy[s]); v <- c(v, vv[s]) }
  y <- y[1:k]; v <- v[1:k]; w <- FALSE
  tm <- system.time(r <- tryCatch(withCallingHandlers(puniform::puni_star(yi=y, vi=v, side="right"), warning=function(cond) { w <<- TRUE; invokeRestart("muffleWarning") }), error=function(e) NULL))[3]
  if (is.null(r)) return(data.frame(est=NA, lb=NA, ub=NA, t2=NA, t2lb=NA, t2ub=NA, p0=NA, phet=NA, err=TRUE, warn=w, ksig=sum(y/sqrt(v)>zc), sec=tm))
  data.frame(est=r$est, lb=r$ci.lb, ub=r$ci.ub, t2=r$tau2, t2lb=r$tau2.lb, t2ub=r$tau2.ub, p0=r$pval.0, phet=r$pval.het, err=FALSE, warn=w, ksig=r$ksig, sec=tm) }
run <- function(n, ...) if (is.null(cl)) lapply(seq_len(n), one, ...) else parLapply(cl, seq_len(n), one, ...)
cells <- data.frame(k=c(10,10,5,30,10,30,10,30,10,30,10,5,30), mu=c(.3,0,.3,.3,.3,.3,.3,.3,0,0,.3,0,0), tau=c(0,0,0,0,0,0,.2,.2,0,0,.2,0,0), pns=c(0,0,0,0,.25,.25,.25,.25,.25,.25,1,0,0)); budget <- 2.4; tab <- NULL
cat("Coverage of the 95% profile-likelihood CIs of puni_star(method='ML'); vi ~ U(.02,.1).\np_nonsig_published = 0: only significant studies observed (all studies significant); .25: nonsignificant studies published with prob .25; 1: no selection.\nreject_p0_05: share with pval.0 < .05 (at mu=0 nominal .05); reject_het_05 at tau=0: nominal <= .05; tau2_cov: coverage of the tau2 interval.\n\n")
for (j in 1:nrow(cells)) { if (el() > 34) { cat("time budget reached, skipping cell", j, "\n"); next }; cc <- cells[j,]
  tp <- system.time(pil <- run(30, k=cc$k, mu=cc$mu, tau=cc$tau, pns=cc$pns))[3]; R2 <- max(0, min(970, floor(30*(budget*60 - tp)/tp)))
  x <- do.call(rbind, c(pil, if (R2 > 0) run(R2, k=cc$k, mu=cc$mu, tau=cc$tau, pns=cc$pns))); comp <- !is.na(x$lb) & !is.na(x$ub); cov <- mean(x$lb[comp] <= cc$mu & x$ub[comp] >= cc$mu)
  lbinf <- ifelse(is.na(x$lb), -Inf, x$lb); ok2 <- !is.na(x$ub); cov2 <- mean(lbinf[ok2] <= cc$mu & x$ub[ok2] >= cc$mu)
  tc <- !is.na(x$t2lb) & !is.na(x$t2ub); tcov <- mean(x$t2lb[tc] <= cc$tau^2 + 1e-12 & x$t2ub[tc] >= cc$tau^2)
  row <- data.frame(k=cc$k, mu=cc$mu, tau=cc$tau, p_nonsig_published=cc$pns, n=nrow(x), err=sum(x$err), conv_warn=sum(x$warn), est_NA=sum(is.na(x$est)), lb_NA=sum(is.na(x$lb)), ub_NA=sum(is.na(x$ub)), n_complete=sum(comp),
    coverage=round(cov,4), mcse=round(sqrt(cov*(1-cov)/sum(comp)),4), miss_low=round(mean(x$ub[comp] < cc$mu),4), miss_high=round(mean(x$lb[comp] > cc$mu),4), cov_NAlb_as_minusInf=round(cov2,4),
    median_est=round(median(x$est, na.rm=TRUE),4), mean_est=round(mean(x$est, na.rm=TRUE),4), est_below_minus2=sum(x$est < -2, na.rm=TRUE), reject_p0_05=round(mean(x$p0 < .05, na.rm=TRUE),4),
    tau2_ci_NA=sum(!tc), tau2_cov=round(tcov,4), median_tau2ub=round(median(x$t2ub, na.rm=TRUE),4), reject_het_05=round(mean(x$phet < .05, na.rm=TRUE),4), sec_per_fit=round(mean(x$sec),3))
  tab <- rbind(tab, row); if (j == 1) cat(paste(names(row), collapse=" "), "\n"); cat(paste(sapply(row, format), collapse=" "), "\n  [elapsed", round(el(),2), "min]\n") }
if (!is.null(cl)) stopCluster(cl)
cat("\nFull table\n"); print(tab, row.names=FALSE)
cat("\nDONE\n")
