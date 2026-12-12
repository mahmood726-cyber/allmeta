# B3/B18: 3PSM selection direction reference (alternative = "less").
# Run from limit-ma:  Rscript validate/b3-3psm-direction.R
# Writes tests/fixtures/3psm-direction-less.json.
#
# Oracle: metafor::selmodel(rma(y, vi=s^2, method="ML"), type="stepfun",
#   steps=0.025, alternative="less"), default controls -- the same call as
#   generate-plus.R except for `alternative`. The empty-interval refusal uses
#   the one-sided p-value for that direction, p = pnorm(y/s).
# Second reference: weightr::weightfunct(-y, s^2, steps=c(0.025,1)), whose
#   p-values are fixed to the "greater" direction, applied to the mirrored
#   effects; mu is negated back. This is the identity selection-for-negative on
#   y == selection-for-positive on -y.
#
# Datasets: every configuration of the existing 169-configuration plus corpus
# (real metadat data; dat.bcg::001, dat.colditz1994::001 and dat.yusuf1985::001
# are negative-benefit log ratios), plus the mirror image (y -> -y) of every
# configuration whose pinned "greater" 3PSM is ok.
.libPaths(c('../re/Rlib_dta', Sys.getenv('R_LIBS'), .libPaths()))
versions <- vapply(c('metafor','weightr','jsonlite'), function(p) as.character(packageVersion(p)), '')
print(versions)
stopifnot(versions[['metafor']]=='5.2.1', versions[['weightr']]=='2.0.2')
suppressPackageStartupMessages(library(weightr))
library(jsonlite)
corpus <- fromJSON('validate/plus/corpus.json', simplifyVector=FALSE)
ref <- fromJSON('validate/plus/reference.json', simplifyVector=FALSE)
stopifnot(length(corpus)==169)
refuse <- function(reason) list(status='refused', reason=reason)
fitLess <- function(y, s) {
  p <- pnorm(y/s)
  if(!any(p<.025)||!any(p>=.025)) return(refuse('empty-interval'))
  f <- tryCatch(metafor::selmodel(metafor::rma(y,vi=s^2,method='ML'),type='stepfun',steps=.025,alternative='less'),error=function(e)e)
  if(inherits(f,'error')) return(refuse(conditionMessage(f)))
  stopifnot(identical(f$alternative,'less'))
  list(status='ok', values=list(mu=as.numeric(f$beta[1]),tau2=f$tau2,delta=f$delta[2],se=f$se[1],
    ciLo=f$ci.lb[1],ciHi=f$ci.ub[1],logLik=as.numeric(logLik(f)),LRT=f$LRT,LRTdf=f$LRTdf,LRTp=f$LRTp))
}
weightrLess <- function(y, s) {
  w <- tryCatch(weightfunct(-y, s^2, steps=c(0.025,1)), error=function(e)e)
  if(inherits(w,'error')) return(NULL)
  # adj_est = (tau2, mu, delta2); objective values omit a constant, so only the LRT is comparable.
  o <- as.numeric(w$adj_est); se <- as.numeric(w$adj_se)
  list(mu=-o[2], tau2=o[1], delta=o[3], se=se[2],
    LRT=2*(w$output_unadj$value - w$output_adj$value), convergence=w$output_adj$convergence)
}
out <- list(); n <- 0
for(i in seq_along(corpus)) {
  c <- corpus[[i]]; y <- unlist(c$te); s <- unlist(c$se)
  cases <- list(list(id=c$id, mirror=FALSE, te=y))
  if(ref[[i]]$methods$selection$status=='ok') cases[[2]] <- list(id=c$id, mirror=TRUE, te=-y)
  for(cs in cases) {
    r <- fitLess(cs$te, s)
    w <- if(r$status=='ok') weightrLess(cs$te, s) else NULL
    n <- n+1
    out[[n]] <- list(id=cs$id, mirror=cs$mirror, te=as.list(cs$te), se=as.list(s), selection=r, weightr=w,
      greaterSelection=if(cs$mirror) ref[[i]]$methods$selection else NULL)
  }
}
st <- vapply(out, function(x) x$selection$status, '')
cat('cases', length(out), '; ok', sum(st=='ok'), '; refused', sum(st!='ok'), '\n')
print(table(vapply(out[st!='ok'], function(x) x$selection$reason, '')))
dir.create('tests/fixtures', showWarnings=FALSE)
write_json(list(schema='limit-ma-3psm-direction-v1', alternative='less', steps=0.025,
  versions=as.list(versions), host_note='metafor selmodel(type="stepfun", steps=0.025, alternative="less") on rma(method="ML"); weightr on mirrored effects',
  cases=out), 'tests/fixtures/3psm-direction-less.json', auto_unbox=TRUE, digits=NA, pretty=FALSE, null='null', na='null')
for(id in c('dat.bcg::001','dat.colditz1994::001','dat.yusuf1985::001')) {
  x <- out[[which(vapply(out, function(o) o$id==id && !o$mirror, NA))]]
  cat(id, ':', x$selection$status, '\n'); if(x$selection$status=='ok') print(unlist(x$selection$values))
  if(!is.null(x$weightr)) print(unlist(x$weightr))
}
cat('3PSM DIRECTION ORACLE COMPLETE\n')
