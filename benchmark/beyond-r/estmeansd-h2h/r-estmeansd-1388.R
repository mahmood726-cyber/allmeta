# estmeansd SD intervals on the SAME summaries as PR #1388 (data-1388.csv from export-1388.cjs), then scoring against the page's SD band.
# SD interval = estimated SD +/- 1.96 * sd(bootstrap SDs) from get_SE(); the page's interval is its band over the plausible families.
# usage: Rscript r-estmeansd-1388.R [nboot=100] [maxrep=20] [cores=3]
suppressMessages({library(estmeansd);library(parallel)})
a <- commandArgs(TRUE); nboot <- if(length(a)>=1) as.integer(a[1]) else 100L; maxrep <- if(length(a)>=2) as.integer(a[2]) else 20L
cores <- if(length(a)>=3) as.integer(a[3]) else 3L
d <- read.csv("data-1388.csv"); d <- d[d$rep < maxrep,]; rownames(d) <- NULL
one <- function(i){ r <- d[i,]; g <- function(x) if(is.na(x)) NA else x
  args <- list(min.val=g(r$min),q1.val=g(r$q1),med.val=r$median,q3.val=g(r$q3),max.val=g(r$max),n=r$n); res <- list(row=i)
  for(m in c("bc","qe")){
    fit <- tryCatch(do.call(if(m=="bc") bc.mean.sd else qe.mean.sd, args),error=function(e)NULL)
    t0 <- proc.time()[3]
    se <- if(is.null(fit)) NULL else tryCatch(suppressWarnings(get_SE(fit,nboot=nboot)),error=function(e)NULL)
    res[[paste0(m,"_sd")]] <- if(is.null(fit)) NA else fit$est.sd
    res[[paste0(m,"_se_sd")]] <- if(is.null(se)) NA else sd(se$boot_sds)
    res[[paste0(m,"_ms")]] <- (proc.time()[3]-t0)*1000 }
  as.data.frame(res) }
cl <- makeCluster(cores); clusterExport(cl,c("d","nboot","one")); invisible(clusterEvalQ(cl,suppressMessages(library(estmeansd))))
out <- parLapply(cl, seq_len(nrow(d)), one); stopCluster(cl)
res <- do.call(rbind,out); m <- cbind(d, res[,-1]); write.csv(m,"results-1388.csv",row.names=FALSE)
z <- qnorm(.975); S <- function(lo,hi,truth,ms,fail){ ok <- is.finite(lo)&is.finite(hi); data.frame(N=length(lo), failures=sum(!ok), coverage_of_successes=mean((lo<=truth&truth<=hi)[ok]),
  coverage_failures_as_miss=sum((lo<=truth&truth<=hi)[ok])/length(lo), median_width_over_true_sd=median(((hi-lo)/truth)[ok]), median_ms=median(ms[ok])) }
rows <- list()
for(grp in c("all","in_family","out_of_family")){ x <- if(grp=="all") m else m[m$in_family==(grp=="in_family"),]
  rows[[length(rows)+1]] <- cbind(group=grp, tool="page_band", S(x$page_band_lo,x$page_band_hi,x$true_sd,x$page_ms))
  for(t in c("bc","qe")){ e <- x[[paste0(t,"_sd")]]; s <- x[[paste0(t,"_se_sd")]]
    rows[[length(rows)+1]] <- cbind(group=grp, tool=paste0("estmeansd_",t), S(e-z*s, e+z*s, x$true_sd, x[[paste0(t,"_ms")]])) } }
sm <- do.call(rbind,rows); write.csv(sm,"summary-1388.csv",row.names=FALSE); print(sm,digits=3)
