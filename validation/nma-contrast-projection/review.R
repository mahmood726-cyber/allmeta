# Independent rerun using only CSV inputs and the locally installed netmeta.
args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==1L)
where <- args[1]
suppressPackageStartupMessages(library(netmeta))
cat('R:', as.character(getRversion()), 'netmeta:', as.character(packageVersion('netmeta')), '\n')
d <- read.csv(file.path(where, 'netmeta-input.csv'), stringsAsFactors=FALSE)
out <- list()
for (name in unique(d$fixture)) {
  s <- d[d$fixture==name,]
  tau <- unique(s$tau2)
  fit <- netmeta(TE=-s$est, seTE=s$se, treat1=s$t1, treat2=s$t2, studlab=s$study,
                 sm='MD', common=TRUE, random=tau>0, tau.preset=sqrt(tau), warn=FALSE)
  split <- netsplit(fit, method='Back-calculation')
  labels <- sort(unique(c(s$t1,s$t2)))
  for (a in seq_len(length(labels)-1L)) for (b in (a+1L):length(labels)) {
    i <- labels[a]; j <- labels[b]
    key <- paste(i,j,sep=':')
    ix <- which(vapply(strsplit(split$comparison,':',fixed=TRUE),function(x) setequal(x,c(i,j)),FALSE))
    observed <- any((s$t1==i & s$t2==j) | (s$t1==j & s$t2==i))
    stopifnot(length(ix)==1L || !observed)
    out[[length(out)+1L]] <- data.frame(fixture=name,a=i,b=j,
      est=-fit$TE.common[i,j],variance=fit$seTE.common[i,j]^2,prop=if(length(ix)) split$prop.common[ix] else 0,
      reEst=if(tau>0) -fit$TE.random[i,j] else NA,
      reVariance=if(tau>0) fit$seTE.random[i,j]^2 else NA)
  }
}
write.csv(do.call(rbind,out), file.path(where,'netmeta-output.csv'),row.names=FALSE)
g <- expand.grid(df=1:600, multiple=c(0,1e-8,.01,.5,1,2,10,100))
g$q <- g$df*g$multiple
g <- rbind(g, data.frame(df=c(1,2,10,100,600),multiple=NA,q=c(1000,1400,1500,2000,4000)))
g$p <- pchisq(g$q,g$df,lower.tail=FALSE)
write.csv(g[,c('df','q','p')],file.path(where,'gamma.csv'),row.names=FALSE)
cat(nrow(do.call(rbind,out)), 'netmeta targets;', nrow(g), 'pchisq values\n')
