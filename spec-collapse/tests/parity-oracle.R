args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args) == 1)
suppressPackageStartupMessages(library(metafor))
versions <- c(metafor=as.character(packageVersion('metafor')), meta=as.character(packageVersion('meta')))
print(versions)
stopifnot(versions[['metafor']] == '5.2.1')
dir.create(args[1], recursive=TRUE, showWarnings=FALSE)
writeLines(paste(names(versions), versions), file.path(args[1], 'versions.txt'))
cases <- list(
  heterogeneous=list(y=c(.1,.3,.5,.2,.9,.4,1.1,.05), se=c(.2,.25,.18,.3,.22,.28,.35,.15)),
  homogeneous=list(y=c(.1,.11,.09,.1), se=c(.2,.3,.15,.25)),
  pair=list(y=c(-.3,.8), se=c(.1,.4)))
for (nm in names(cases)) {
  d <- cases[[nm]]; k <- length(d$y)
  fit <- rma.uni(yi=d$y, sei=d$se, method='DL')
  pdf(file.path(args[1], paste0(nm, '.pdf')))
  forest(fit)
  # forest's individual intervals use yi +/- qnorm(.975)*sei; its return value
  # contains layout metadata rather than the intervals. Record source vectors.
  f <- funnel(fit, yaxis='sei')
  dev.off()
  write.csv(data.frame(y=d$y, se=d$se, lo=d$y-qnorm(.975)*d$se,
    hi=d$y+qnorm(.975)*d$se, funnelX=f$x, funnelY=f$y),
    file.path(args[1], paste0(nm, '-plots.csv')), row.names=FALSE)
  summary <- data.frame(mu=as.numeric(fit$b), se=fit$se, ciLo=fit$ci.lb, ciHi=fit$ci.ub, tau2=fit$tau2, Q=fit$QE, I2=fit$I2)
  write.csv(summary, file.path(args[1], paste0(nm, '-fit.csv')), row.names=FALSE)
  loo <- leave1out(fit)
  write.csv(data.frame(mu=loo$estimate,se=loo$se,ciLo=loo$ci.lb,ciHi=loo$ci.ub,tau2=loo$tau2,Q=loo$Q,I2=loo$I2), file.path(args[1], paste0(nm,'-loo.csv')),row.names=FALSE)
  ord <- rev(seq_len(k))
  cu <- cumul(fit, order=ord)
  write.csv(data.frame(row=order(ord),mu=cu$estimate,se=cu$se,ciLo=cu$ci.lb,ciHi=cu$ci.ub,tau2=cu$tau2,Q=cu$Q,I2=cu$I2),file.path(args[1],paste0(nm,'-cumulative.csv')),row.names=FALSE)
}
# Probe the oracle's refusal contract for the exposed DL/SE model.
probe <- function(y,se) tryCatch({suppressWarnings(rma.uni(yi=y,sei=se,method='DL')); 'accepted'},error=function(e) conditionMessage(e))
writeLines(c(paste('zero SE:',probe(c(.1,.2),c(0,.2))),paste('negative SE:',probe(c(.1,.2),c(-.1,.2))),paste('single study:',probe(.1,.2))),file.path(args[1],'input-probes.txt'))
