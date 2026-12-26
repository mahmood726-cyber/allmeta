# Scores page vs estmeansd on the SAME summaries: coverage of the true mean by est +/- 1.96*SE, median relative width, failures, time.
# usage: Rscript score-1264.R [data=data-1264.csv] [res=results-1264.csv] [out=summary-1264.csv]
a <- commandArgs(TRUE); inf <- if(length(a)>=1) a[1] else "data-1264.csv"; resf <- if(length(a)>=2) a[2] else "results-1264.csv"; outf <- if(length(a)>=3) a[3] else "summary-1264.csv"
d <- read.csv(inf); r <- read.csv(resf)
m <- merge(d, r, by=c("setting","dist","n","scenario","rep","true_mean","true_sd"))
z <- qnorm(.975)
tools <- list(
  page_luo = list(est="luo_mean", se="page_luo_se", ms="page_luo_ms"),
  page_bc  = list(est="page_bc_mean", se="page_bc_se", ms="page_bc_ms"),
  estmeansd_bc = list(est="bc_mean", se="bc_se_mean", ms="bc_ms"),
  estmeansd_qe = list(est="qe_mean", se="qe_se_mean", ms="qe_ms"))
score <- function(x){ do.call(rbind, lapply(names(tools), function(tn){ t <- tools[[tn]]
  est <- x[[t$est]]; se <- x[[t$se]]; ok <- is.finite(est)&is.finite(se)&se>0
  cov <- abs(est-x$true_mean) <= z*se
  data.frame(tool=tn, N=nrow(x), failures=sum(!ok), coverage_of_successes=mean(cov[ok]), coverage_failures_as_miss=sum(cov[ok])/nrow(x),
    median_rel_width=median((2*z*se/x$true_mean)[ok]), median_ms=median(x[[t$ms]][ok]), bias_rel=median(((est-x$true_mean)/x$true_mean)[ok]))})) }
overall <- score(m); overall$setting <- "ALL"
per <- do.call(rbind, lapply(split(m, m$setting), function(x){ s <- score(x); s$setting <- x$setting[1]; s$label <- ""; s }))
per$label <- NULL
write.csv(rbind(overall, per), outf, row.names=FALSE)
print(overall, digits=3)
# per-setting coverage medians (equal weight to each of the 36 settings)
cat("\nmedian over settings of per-setting coverage:\n"); print(aggregate(coverage_of_successes ~ tool, per, median), digits=3)
cat("\nsettings where coverage >= 0.90:\n"); print(aggregate(coverage_of_successes ~ tool, per, function(v) sum(v>=.90)))
cat("replicates scored:", nrow(m), " MC SE of a 0.95 coverage over all rows ~", round(sqrt(.95*.05/nrow(m)),3), "; per setting ~", round(sqrt(.95*.05/(nrow(m)/36)),3), "\n")
