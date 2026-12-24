# Coverage of puniform() CIs under its own model: homogeneous true effect, only significant (right-tail, alpha=.05 two-tailed) studies observed.
# Time-boxed: rows are printed as soon as a cell is finished; replicate number per cell adapts to the measured speed (max 1000).
library(puniform); library(parallel)
options(width=220)
t0 <- Sys.time(); el <- function() as.numeric(difftime(Sys.time(), t0, units="mins"))
cl <- tryCatch({ c0 <- makeCluster(3); clusterEvalQ(c0, {library(puniform); pdf(NULL)}); clusterSetRNGStream(c0, 20261224); c0 }, error=function(e) { cat("cluster failed:", conditionMessage(e), "-> serial\n"); NULL })
set.seed(20261224)
one <- function(i, k, mu, methods) { zc <- qnorm(.975); y <- v <- numeric(0)
  while (length(y) < k) { n <- 200; vv <- runif(n, .02, .1); yy <- rnorm(n, mu, sqrt(vv)); s <- yy/sqrt(vv) > zc; y <- c(y, yy[s]); v <- c(v, vv[s]) }
  y <- y[1:k]; v <- v[1:k]; out <- NULL
  for (m in methods) { tm <- system.time(r <- tryCatch(suppressWarnings(puniform::puniform(yi=y, vi=v, side="right", method=m)), error=function(e) NULL))[3]
    out <- rbind(out, data.frame(method=m, est=if (is.null(r)) NA else r$est, lb=if (is.null(r)) NA else r$ci.lb, ub=if (is.null(r)) NA else r$ci.ub, p0=if (is.null(r)) NA else r$pval.0, err=is.null(r), sec=tm)) }
  out }
run <- function(n, ...) if (is.null(cl)) lapply(seq_len(n), one, ...) else parLapply(cl, seq_len(n), one, ...)
methods <- c("P","LNP","LN1MINP","ML","KS","AD"); tab <- NULL
cells <- data.frame(mu=c(.3, 0, .3, 0, .3, 0, .5, .5, .5), k=c(10, 10, 5, 5, 30, 30, 10, 5, 30)); budget <- 3.2  # minutes per cell
cat("Coverage of the 95% CI of puniform(); all studies significant, homogeneous effect, vi ~ U(.02,.1).\nKS and AD give no CI by design. reject_p0_05 = share with one-tailed pval.0 < .05 (type I error at mu=0, nominal .05).\n\n")
for (j in 1:nrow(cells)) { if (el() > 33) { cat("time budget reached, skipping cell", j, "\n"); next }; mu <- cells$mu[j]; k <- cells$k[j]
  tp <- system.time(pil <- run(30, k=k, mu=mu, methods=methods))[3]; R2 <- max(0, min(970, floor(30*(budget*60 - tp)/tp)))
  res <- do.call(rbind, c(pil, if (R2 > 0) run(R2, k=k, mu=mu, methods=methods)))
  for (m in methods) { x <- res[res$method==m,]; comp <- !is.na(x$lb) & !is.na(x$ub); cov <- mean(x$lb[comp] <= mu & x$ub[comp] >= mu)
    lbinf <- ifelse(is.na(x$lb), -Inf, x$lb); ok2 <- !is.na(x$ub) & !is.na(x$est); cov2 <- mean(lbinf[ok2] <= mu & x$ub[ok2] >= mu)
    row <- data.frame(mu=mu, k=k, method=m, n=nrow(x), err=sum(x$err), est_NA=sum(is.na(x$est)), lb_NA=sum(is.na(x$lb)), ub_NA=sum(is.na(x$ub)), n_complete=sum(comp),
      coverage=round(cov,4), mcse=round(sqrt(cov*(1-cov)/sum(comp)),4), miss_low=round(mean(x$ub[comp] < mu),4), miss_high=round(mean(x$lb[comp] > mu),4), cov_NAlb_as_minusInf=round(cov2,4),
      median_est=round(median(x$est, na.rm=TRUE),4), mean_est=round(mean(x$est, na.rm=TRUE),4), reject_p0_05=round(mean(x$p0 < .05, na.rm=TRUE),4), sec_per_fit=round(mean(x$sec),4))
    tab <- rbind(tab, row); if (j == 1 && m == "P") cat(paste(names(row), collapse=" "), "\n"); cat(paste(sapply(row, format), collapse=" "), "\n") }
  cat("  [cell done, elapsed", round(el(),2), "min]\n") }
if (!is.null(cl)) stopCluster(cl)
cat("\nFull table\n"); print(tab, row.names=FALSE)
cat("\nDONE\n")
