# benefit-risk page example (3 treatments x 2 criteria) vs CRAN smaa. Page numbers are the full-precision values printed in
# benefit-risk/tests/example-replay.R (generated from the page, seed 12345, 10000 iterations); smaa uses its own RNG, so
# P(best) is compared within Monte Carlo error (3 SE at N=2e6 draws), not to 1e-9.
suppressPackageStartupMessages(library(smaa)); cat(R.version.string,"| smaa",as.character(packageVersion("smaa")),"\n")
trt <- c("Tirzepatide","Semaglutide","Liraglutide")
mu <- matrix(c(17.8,24, 12.4,20, 5.4,18),nrow=3,byrow=TRUE); se <- matrix(c(0.7,2, 0.6,2, 0.5,2),nrow=3,byrow=TRUE)
w <- c(0.6,0.4); type <- c("benefit","harm")
lo <- apply(mu-qnorm(.975)*se,2,min); hi <- apply(mu+qnorm(.975)*se,2,max)
val <- function(x) { v <- (x - rep(lo,each=nrow(x)))/(rep(hi,each=nrow(x))-rep(lo,each=nrow(x))); for(j in 2) v[,j] <- 1-v[,j]; v }
vdet <- val(mu); tot <- as.vector(vdet %*% w); cat(sprintf("deterministic values: R %s | page 0.657492154 0.553468414 0.326564491\n",paste(sprintf("%.9f",tot),collapse=" ")))
set.seed(1); N <- 2e6
meas <- array(NA_real_,c(N,3,2),dimnames=list(NULL,trt,c("wl","na")))
for(j in 1:2) for(i in 1:3) meas[,i,j] <- rnorm(N,mu[i,j],se[i,j])
# partial value functions applied draw-wise
vm <- meas; for(j in 1:2){ vm[,,j] <- (meas[,,j]-lo[j])/(hi[j]-lo[j]); if(j==2) vm[,,j] <- 1-vm[,,j] }
pref <- matrix(w,nrow=N,ncol=2,byrow=TRUE)
res <- smaa(vm,pref); ra <- smaa.ra(smaa.ranks(smaa.values(vm,pref)))
pb <- ra[,1]; se_mc <- sqrt(pb*(1-pb)/N)
pg <- c(0.8778,0.1222,0)
for(i in 1:3) cat(sprintf("%-12s P(best): smaa %.5f (MC se %.5f) | page %.4f | |diff| %.4f = %.1f page-MC-se (page N=10000 se %.4f)\n",trt[i],pb[i],se_mc[i],pg[i],abs(pb[i]-pg[i]),abs(pb[i]-pg[i])/sqrt(pg[i]*(1-pg[i])/1e4+1e-12),sqrt(pg[i]*(1-pg[i])/1e4)))
