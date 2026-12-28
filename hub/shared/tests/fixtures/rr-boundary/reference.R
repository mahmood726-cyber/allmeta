# Local, deterministic oracle for the supplied review fixture and explicit synthetic boundary cases.
# Run from this directory: Rscript --vanilla reference.R
options(digits=17)
suppressPackageStartupMessages({library(meta);library(netmeta);library(metafor);library(jsonlite)})
d <- read.csv('armsc.csv', check.names=FALSE, encoding='UTF-8')
stopifnot(identical(names(d),c('study','treatment','events','n')), !anyNA(d),
          all(d$events>=0 & d$events<=d$n & d$n>0), !anyDuplicated(d[c('study','treatment')]))
pw <- pairwise(treat=treatment,event=events,n=n,studlab=study,data=d,sm='RR',incr=.5,allstudies=TRUE)
fit <- netmeta(pw,reference.group='Incremental',method.tau='REML')
contrasts <- function(p) data.frame(study=p$studlab,treatment1=p$treat1,treatment2=p$treat2,yi=p$TE,se=p$seTE)
ref <- 'Incremental'
effects <- data.frame(treatment=rownames(fit$TE.random), estimate=exp(fit$TE.random[,ref]), lower=exp(fit$lower.random[,ref]), upper=exp(fit$upper.random[,ref]))
b <- data.frame(id=c('interior','one_zero','one_all','both_all_equal','both_all_unequal','both_zero'),
                e1=c(8,0,25,30,18,0),n1=c(40,30,25,30,18,30),e2=c(12,4,20,30,16,0),n2=c(50,120,40,30,16,40))
boundary <- list()
for(sm in c('RR','OR','RD')) {
 p <- metabin(e1,n1,e2,n2,studlab=id,data=b,sm=sm,incr=.5,method='Inverse',allstudies=TRUE)
 e <- escalc(measure=sm,ai=e1,bi=n1-e1,ci=e2,di=n2-e2,data=b,add=.5,to='only0',drop00=FALSE)
 boundary[[sm]] <- cbind(b,yi=p$TE,se=p$seTE,escalc_yi=e$yi,escalc_vi=e$vi)
}
# Contrast-covariance REML is the existing page model. netmeta::calcV uses
# n + 2*incr for the shared-arm covariance of RR counts, even when pairwise
# uses n + incr. Preserve and document that valid model choice, not tune it.
tau_net <- function(p, method) {
  y <- NULL; X <- NULL; V <- list(); st <- NULL; ar <- NULL; tr <- unique(c(p$treat1, p$treat2))
  for (id in unique(p$studlab)) {
    g <- which(p$studlab == id); a <- unique(c(p$treat1[g], p$treat2[g])); d <- v <- matrix(0, length(a), length(a), dimnames = list(a, a))
    for (i in g) { t1 <- p$treat1[i]; t2 <- p$treat2[i]; d[t1, t2] <- p$TE[i]; d[t2, t1] <- -p$TE[i]; v[t1, t2] <- v[t2, t1] <- p$seTE[i]^2 }
    b <- a[1]; o <- a[-1]; y <- c(y, d[o, b]); V[[id]] <- (outer(v[o, b], v[o, b], "+") - v[o, o]) / 2; st <- c(st, rep(id, length(o))); ar <- c(ar, o)
    X <- rbind(X, outer(o, tr[-1], "==") - outer(rep(b, length(o)), tr[-1], "=="))
  }
  sqrt(rma.mv(y, bldiag(V), mods = X, intercept = FALSE, random = ~ factor(ar) | factor(st), rho = 0.5, method = method)$tau2)
}
multi <- list()
for(events in list(c(10,10,10),c(10,10,6),c(10,7,6),c(0,7,6))) {
 a <- data.frame(study='synthetic',treatment=c('A','B','C'),events=events,n=c(10,10,10))
 p <- pairwise(treat=treatment,event=events,n=n,studlab=study,data=a,sm='RR',incr=.5,allstudies=TRUE)
 base <- data.frame(study=rep(c('base1','base2','base3'),each=2),treatment=c('A','B','A','C','B','C'),events=c(3,4,4,6,5,6),n=rep(20,6))
 full <- rbind(a,base)
 net <- tryCatch(netmeta(pairwise(treat=treatment,event=events,n=n,studlab=study,data=full,sm='RR',incr=.5,allstudies=TRUE),reference.group='A',method.tau='REML'),error=function(e)e)
 result <- if(inherits(net,'error'))list(error=conditionMessage(net)) else list(effects=unname(net$TE.random[,'A']),se=unname(net$seTE.random[,'A']),Q=net$Q,tau2=net$tau^2)
 aligned <- NULL
 if (!inherits(net,'error')) {
   pairs <- pairwise(treat=treatment,event=events,n=n,studlab=study,data=full,sm='RR',incr=.5,allstudies=TRUE)
   fit.aligned <- netmeta(pairs,reference.group='A',tau.preset=tau_net(pairs,'REML'))
   aligned <- list(effects=unname(fit.aligned$TE.random[,'A']),se=unname(fit.aligned$seTE.random[,'A']),Q=fit.aligned$Q,tau2=fit.aligned$tau^2)
 }
 multi[[length(multi)+1]] <- list(arms=a,contrasts=contrasts(p),model=list(base=base,result=result,contrast_covariance=aligned))
}
write_json(list(provenance=list(R=R.version.string,meta=as.character(packageVersion('meta')),netmeta=as.character(packageVersion('netmeta')),metafor=as.character(packageVersion('metafor')),
  model='pairwise(sm="RR", incr=.5, allstudies=TRUE); netmeta(reference.group="Incremental", method.tau="REML")',
  input_md5=unname(tools::md5sum('armsc.csv'))), k=fit$k,Q=fit$Q,tau2=fit$tau^2,effects=effects,contrasts=contrasts(pw),boundary=boundary,multi=multi),
  if ('--stdout' %in% commandArgs(TRUE)) stdout() else 'reference.json',pretty=TRUE,auto_unbox=TRUE,digits=NA,na='null')
