# Coverage of puniform() CIs under its own model: homogeneous true effect, only significant (right-tail, alpha=.05 two-tailed) studies observed.
library(puniform); library(parallel)
options(width=200)
t0 <- Sys.time()
cl <- makeCluster(3); invisible(clusterEvalQ(cl, {library(puniform); pdf(NULL)})); clusterSetRNGStream(cl, 20261224)
one <- function(i, k, mu, methods) { zc <- qnorm(.975); y <- v <- numeric(0)
  while (length(y) < k) { n <- 200; vv <- runif(n, .02, .1); yy <- rnorm(n, mu, sqrt(vv)); s <- yy/sqrt(vv) > zc; y <- c(y, yy[s]); v <- c(v, vv[s]) }
  y <- y[1:k]; v <- v[1:k]; out <- NULL
  for (m in methods) { tm <- system.time(r <- tryCatch(suppressWarnings(puniform(yi=y, vi=v, side="right", method=m)), error=function(e) NULL))[3]
    out <- rbind(out, data.frame(method=m, est=if (is.null(r)) NA else r$est, lb=if (is.null(r)) NA else r$ci.lb, ub=if (is.null(r)) NA else r$ci.ub, p0=if (is.null(r)) NA else r$pval.0, err=is.null(r), sec=tm)) }
  out }
R <- 1000; methods <- c("P","LNP","LN1MINP","ML","KS","AD"); tab <- NULL
for (mu in c(0, .3, .5)) for (k in c(5, 10, 30)) {
  res <- do.call(rbind, parLapply(cl, 1:R, one, k=k, mu=mu, methods=methods))
  for (m in methods) { x <- res[res$method==m,]; comp <- !is.na(x$lb) & !is.na(x$ub); cov <- mean(x$lb[comp] <= mu & x$ub[comp] >= mu)
    lbinf <- ifelse(is.na(x$lb), -Inf, x$lb); ok2 <- !is.na(x$ub) & !is.na(x$est); cov2 <- mean(lbinf[ok2] <= mu & x$ub[ok2] >= mu)
    tab <- rbind(tab, data.frame(mu=mu, k=k, method=m, n=nrow(x), err=sum(x$err), est_NA=sum(is.na(x$est)), lb_NA=sum(is.na(x$lb)), ub_NA=sum(is.na(x$ub)), n_complete=sum(comp),
      coverage=round(cov,4), mcse=round(sqrt(cov*(1-cov)/sum(comp)),4), miss_low=round(mean(x$ub[comp] < mu),4), miss_high=round(mean(x$lb[comp] > mu),4), cov_NAlb_as_minusInf=round(cov2,4),
      median_est=round(median(x$est, na.rm=TRUE),4), mean_est=round(mean(x$est, na.rm=TRUE),4), reject_p0_05=round(mean(x$p0 < .05, na.rm=TRUE),4), sec_per_fit=round(mean(x$sec),4))) }
  cat("done mu", mu, "k", k, "elapsed", round(as.numeric(difftime(Sys.time(), t0, units="mins")),2), "min\n") }
stopCluster(cl)
cat("\nCoverage of 95% CI of puniform(), 1000 replicates per cell, all studies significant, homogeneous effect, vi ~ U(.02,.1)\n(KS and AD provide no CI by design; reject_p0_05 = share with one-tailed pval.0 < .05: at mu=0 this is the type I error of the test of no effect, nominal .05)\n")
print(tab, row.names=FALSE)
write.csv(tab, "rp_sim1_table.csv", row.names=FALSE)
cat("\nDONE\n")
