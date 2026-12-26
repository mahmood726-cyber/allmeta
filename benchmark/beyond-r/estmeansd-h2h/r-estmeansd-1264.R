# estmeansd::get_SE() on the SAME seeded summaries the page saw (data-1264.csv from export-1264.cjs).
# Interval = estimate +/- 1.96 * bootstrap SE, exactly as in benchmark/beyond-r/median-to-mean/run.cjs (PR #1264).
# usage: Rscript r-estmeansd-1264.R [nboot=200] [in=data-1264.csv] [out=results-1264.csv] [cores=3] [maxrep=20]
# get_SE costs seconds per summary, so only replicates 0..maxrep-1 of each setting are scored (same seeded datasets as the page).
suppressMessages({library(estmeansd);library(parallel)})
a <- commandArgs(TRUE); nboot <- if(length(a)>=1) as.integer(a[1]) else 200L
inf <- if(length(a)>=2) a[2] else "data-1264.csv"; outf <- if(length(a)>=3) a[3] else "results-1264.csv"
cores <- if(length(a)>=4) as.integer(a[4]) else 3L
maxrep <- if(length(a)>=5) as.integer(a[5]) else 20L
d <- read.csv(inf, stringsAsFactors=FALSE); d <- d[d$rep < maxrep,]; rownames(d) <- NULL
one <- function(i){
  r <- d[i,]; g <- function(x) if(is.na(x)) NA else x
  args <- list(min.val=g(r$min),q1.val=g(r$q1),med.val=r$median,q3.val=g(r$q3),max.val=g(r$max),n=r$n)
  res <- list(row=i)
  for(m in c("bc","qe")){
    fit <- tryCatch(do.call(if(m=="bc") bc.mean.sd else qe.mean.sd, args),error=function(e)NULL)
    t0 <- proc.time()[3]
    se <- if(is.null(fit)) NULL else tryCatch(suppressWarnings(get_SE(fit,nboot=nboot)),error=function(e)NULL)
    el <- (proc.time()[3]-t0)*1000
    res[[paste0(m,"_mean")]] <- if(is.null(fit)) NA else fit$est.mean
    res[[paste0(m,"_sd")]]   <- if(is.null(fit)) NA else fit$est.sd
    res[[paste0(m,"_se_mean")]] <- if(is.null(se)) NA else se$est.se
    res[[paste0(m,"_se_sd")]]   <- if(is.null(se)) NA else sd(se$boot_sds)
    res[[paste0(m,"_ms")]] <- el
  }
  as.data.frame(res)
}
set.seed(1)
cl <- makeCluster(cores); clusterExport(cl,c("d","nboot","one")); clusterEvalQ(cl,suppressMessages(library(estmeansd)))
t0 <- proc.time()[3]; out <- parLapply(cl, seq_len(nrow(d)), one); stopCluster(cl)
res <- do.call(rbind,out); res <- cbind(d[res$row,c("setting","dist","n","scenario","rep","true_mean","true_sd")], res[,-1])
write.csv(res,outf,row.names=FALSE); cat("wall s:",proc.time()[3]-t0,"rows",nrow(res),"\n")
