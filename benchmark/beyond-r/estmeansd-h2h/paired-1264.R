# Paired comparison on identical summaries: page BC+bootstrap SE vs estmeansd bc+get_SE (and Luo+propagated).
d <- read.csv("data-1264.csv"); r <- read.csv("results-1264.csv")
m <- merge(d, r, by=c("setting","dist","n","scenario","rep","true_mean","true_sd")); z <- qnorm(.975)
cv <- function(est,se) abs(est-m$true_mean) <= z*se
A <- cv(m$page_bc_mean,m$page_bc_se); Bc <- cv(m$bc_mean,m$bc_se_mean); L <- cv(m$luo_mean,m$page_luo_se); Q <- cv(m$qe_mean,m$qe_se_mean)
pair <- function(x,y,nm){ b <- sum(x&!y); c <- sum(!x&y); p <- if(b+c>0) binom.test(b,b+c,0.5)$p.value else 1
  cat(sprintf("%-34s only-first %3d only-second %3d  exact McNemar p=%.3g  (cov %.3f vs %.3f)\n",nm,b,c,p,mean(x),mean(y))) }
pair(A,Bc,"page BC+SE vs estmeansd bc"); pair(A,Q,"page BC+SE vs estmeansd qe"); pair(L,Bc,"page Luo+SE vs estmeansd bc")
cat("\nper-summary-type coverage (S1 min/med/max, S2 Q1/med/Q3, S3 five-number):\n")
print(round(sapply(split(data.frame(page_bc=A,page_luo=L,est_bc=Bc,est_qe=Q), m$scenario), colMeans),3))
cat("\nper-sample-size coverage:\n"); print(round(sapply(split(data.frame(page_bc=A,page_luo=L,est_bc=Bc,est_qe=Q), m$n), colMeans),3))
cat("\nper-distribution coverage:\n"); print(round(sapply(split(data.frame(page_bc=A,page_luo=L,est_bc=Bc,est_qe=Q), m$dist), colMeans),3))
cat("\nSE ratio (page BC SE / estmeansd bc SE), median:", round(median(m$page_bc_se/m$bc_se_mean),3), " (page Luo SE / estmeansd bc SE):", round(median(m$page_luo_se/m$bc_se_mean),3), "\n")
cat("median |bias|/true mean: page_luo", round(median(abs(m$luo_mean-m$true_mean)/m$true_mean),3), " page_bc", round(median(abs(m$page_bc_mean-m$true_mean)/m$true_mean),3), " est_bc", round(median(abs(m$bc_mean-m$true_mean)/m$true_mean),3), " est_qe", round(median(abs(m$qe_mean-m$true_mean)/m$true_mean),3),"\n")
