# Scores the page's SD band (data-1388.csv, from export-1388.cjs) against estmeansd's SD intervals (results-1388.csv, from r-estmeansd-1388.R)
# on the same replicates (rep < maxrep). A replicate where the page returns no plausible family counts as a FAILURE of the page (no band), as a miss.
a <- commandArgs(TRUE); maxrep <- if(length(a)>=1) as.integer(a[1]) else 20L
d <- read.csv("data-1388.csv"); d <- d[d$rep < maxrep,]; r <- read.csv("results-1388.csv")
key <- c("setting","rep"); m <- merge(d, r[,c(key,"bc_sd","bc_se_sd","bc_ms","qe_sd","qe_se_sd","qe_ms")], by=key)
z <- qnorm(.975); S <- function(lo,hi,truth,ms){ ok <- is.finite(lo)&is.finite(hi)&hi>lo; cv <- (lo<=truth&truth<=hi)
  data.frame(N=length(lo), failures=sum(!ok), coverage_of_successes=round(mean(cv[ok]),3), coverage_failures_as_miss=round(sum(cv[ok])/length(lo),3),
    median_width_over_true_sd=round(median(((hi-lo)/truth)[ok]),3), median_ms=round(median(ms[ok]),1)) }
rows <- list()
for(grp in c("all","in_family","out_of_family")){ x <- if(grp=="all") m else m[m$in_family==(grp=="in_family"),]
  rows[[length(rows)+1]] <- cbind(group=grp, tool="page_band", S(x$page_band_lo,x$page_band_hi,x$true_sd,x$page_ms))
  for(t in c("bc","qe")){ e <- x[[paste0(t,"_sd")]]; s <- x[[paste0(t,"_se_sd")]]
    rows[[length(rows)+1]] <- cbind(group=grp, tool=paste0("estmeansd_",t), S(e-z*s, e+z*s, x$true_sd, x[[paste0(t,"_ms")]])) } }
sm <- do.call(rbind,rows); write.csv(sm,"summary-1388.csv",row.names=FALSE); print(sm)
cat("\nBinomial MC SE of a coverage near 0.9 over N=560:", round(sqrt(.9*.1/560),3), "; in-family N=400:", round(sqrt(.9*.1/400),3), "; out-of-family N=160:", round(sqrt(.9*.1/160),3), "\n")
cat("median band ratio hi/lo of page:", round(median(m$page_band_hi/m$page_band_lo, na.rm=TRUE),2), "\n")
