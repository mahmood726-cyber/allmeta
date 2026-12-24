# Coverage of puni_star() ML CIs under its own model.
library(puniform); library(parallel)
options(width=220)
t0 <- Sys.time()
cl <- makeCluster(3); invisible(clusterEvalQ(cl, {library(puniform); pdf(NULL)})); clusterSetRNGStream(cl, 20261225)
one <- function(i, k, mu, tau, pns) { zc <- qnorm(.975); y <- v <- numeric(0)
  while (length(y) < k) { n <- 200; vv <- runif(n, .02, .1); yy <- rnorm(n, mu, sqrt(vv+tau^2)); s <- (yy/sqrt(vv) > zc) | (runif(n) < pns); y <- c(y, yy[s]); v <- c(v, vv[s]) }
  y <- y[1:k]; v <- v[1:k]; w <- FALSE
  tm <- system.time(r <- tryCatch(withCallingHandlers(puni_star(yi=y, vi=v, side="right"), warning=function(cond) { w <<- TRUE; invokeRestart("muffleWarning") }), error=function(e) NULL))[3]
  if (is.null(r)) return(data.frame(est=NA, lb=NA, ub=NA, t2=NA, t2lb=NA, t2ub=NA, p0=NA, phet=NA, err=TRUE, warn=w, ksig=sum(y/sqrt(v)>zc), sec=tm))
  data.frame(est=r$est, lb=r$ci.lb, ub=r$ci.ub, t2=r$tau2, t2lb=r$tau2.lb, t2ub=r$tau2.ub, p0=r$pval.0, phet=r$pval.het, err=FALSE, warn=w, ksig=r$ksig, sec=tm) }
cells <- rbind(expand.grid(k=c(5,10,30), mu=c(0,.3), tau=0, pns=0), expand.grid(k=c(10,30), mu=c(0,.3), tau=c(0,.2), pns=.25), expand.grid(k=c(10,30), mu=.3, tau=.2, pns=1))
R <- 1000; tab <- NULL
for (j in 1:nrow(cells)) { cc <- cells[j,]; if (as.numeric(difftime(Sys.time(), t0, units="mins")) > 24) { cat("time budget reached; skipping cell", j, "\n"); next }
  x <- do.call(rbind, parLapply(cl, 1:R, one, k=cc$k, mu=cc$mu, tau=cc$tau, pns=cc$pns)); comp <- !is.na(x$lb) & !is.na(x$ub); cov <- mean(x$lb[comp] <= cc$mu & x$ub[comp] >= cc$mu)
  tc <- !is.na(x$t2lb) & !is.na(x$t2ub); tcov <- mean(x$t2lb[tc] <= cc$tau^2 + 1e-12 & x$t2ub[tc] >= cc$tau^2)
  tab <- rbind(tab, data.frame(k=cc$k, mu=cc$mu, tau=cc$tau, p_nonsig_published=cc$pns, n=nrow(x), err=sum(x$err), conv_warn=sum(x$warn), est_NA=sum(is.na(x$est)), lb_NA=sum(is.na(x$lb)), ub_NA=sum(is.na(x$ub)), n_complete=sum(comp),
    coverage=round(cov,4), mcse=round(sqrt(cov*(1-cov)/sum(comp)),4), miss_low=round(mean(x$ub[comp] < cc$mu),4), miss_high=round(mean(x$lb[comp] > cc$mu),4),
    median_est=round(median(x$est, na.rm=TRUE),4), mean_est=round(mean(x$est, na.rm=TRUE),4), est_below_minus2=sum(x$est < -2, na.rm=TRUE), reject_p0_05=round(mean(x$p0 < .05, na.rm=TRUE),4),
    tau2_ci_NA=sum(!tc), tau2_cov=round(tcov,4), reject_het_05=round(mean(x$phet < .05, na.rm=TRUE),4), sec_per_fit=round(mean(x$sec),3)))
  cat("done cell", j, "elapsed", round(as.numeric(difftime(Sys.time(), t0, units="mins")),2), "min\n") }
stopCluster(cl)
cat("\nCoverage of 95% profile-likelihood CI of puni_star(method='ML'), 1000 replicates per cell, vi ~ U(.02,.1).\np_nonsig_published = 0: only significant studies (all studies significant); .25: nonsignificant studies published with prob .25; 1: no selection.\nreject_p0_05: share with pval.0 < .05 (two-sided LR test; at mu=0 nominal .05). reject_het_05 at tau=0: nominal <= .05\n")
print(tab, row.names=FALSE)
write.csv(tab, "rp_sim2_table.csv", row.names=FALSE)
cat("\nDONE\n")
