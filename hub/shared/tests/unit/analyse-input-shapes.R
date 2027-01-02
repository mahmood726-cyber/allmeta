# Regenerate from repository-owned artificial fixtures, never from review extracts.
# Rscript hub/shared/tests/unit/analyse-input-shapes.R [output.json]
library(metafor)
library(netmeta)
library(jsonlite)
args <- commandArgs(trailingOnly=FALSE)
script <- sub('^--file=', '', args[grepl('^--file=',args)])
here <- dirname(normalizePath(script))
f <- fromJSON(file.path(here,'../fixtures/analyse-input-shapes.json'))
csv <- function(x) read.csv(text=x,check.names=FALSE,na.strings=c('','NA'))
fit <- function(e) {
  m <- rma(yi=e$yi,vi=e$vi,method='REML',test='knha',control=list(threshold=1e-10))
  list(yi=as.numeric(e$yi),vi=as.numeric(e$vi),mu=as.numeric(coef(m)),se=m$se,lo=m$ci.lb,hi=m$ci.ub,tau2=m$tau2,I2=m$I2,Q=m$QE)
}
d <- csv(f$smd)
j <- exp(lgamma((d$n1+d$n2-2)/2)-log(sqrt((d$n1+d$n2-2)/2))-lgamma((d$n1+d$n2-3)/2))
g <- escalc('SMD',di=d$SMD/j,n1i=d$n1,n2i=d$n2,vtype='LS')
cohen <- escalc('SMD',di=d$SMD,n1i=d$n1,n2i=d$n2,vtype='LS')
p <- csv(f$paired)
paired <- escalc('MN',mi=p[['mean difference']],sdi=p$sd,ni=p$n)
r <- subset(csv(f$revman),analysis==1.1)
revman <- escalc('SMD',m1i=mean_e,sd1i=sd_e,n1i=n_e,m2i=mean_c,sd2i=sd_c,n2i=n_c,data=r)
s <- subset(csv(f$filter),Outcome=='pain' & study!='B')
w <- csv(f$wide)
pw <- pairwise(treat=list(treatment1,treatment2,treatment3),event=list(resp1,resp2,resp3),n=list(n1,n2,n3),studlab=study,data=w,sm='OR')
net <- netmeta(pw,reference.group='Alpha',common=TRUE,random=FALSE)
out <- list(reference=list(metafor=as.character(packageVersion('metafor')),meta=as.character(packageVersion('meta')),netmeta=as.character(packageVersion('netmeta')),description=f$description),
  smd_g=fit(g),smd_d=fit(cohen),paired=fit(paired),revman=fit(revman),filter=fit(data.frame(yi=s$yi,vi=s$se^2)),
  network=list(treatments=colnames(net$TE.common),yi=as.numeric(net$TE.common[,'Alpha']),se=as.numeric(net$seTE.common[,'Alpha'])))
# Preparation references: per-row effects only; these dependent rows are not pooled.
u <- csv(f$smcr)
perrow <- function(e) list(yi=as.numeric(e$yi),vi=as.numeric(e$vi))
for (rho in c(.3,.5,.7)) out[[paste0('smcr_',rho)]] <- perrow(escalc('SMCR',m1i=u$Postmean,m2i=u$Premean,sd1i=u$Presd,ni=u$Pren,ri=rho,vtype='LS'))
u <- csv(f$rawarms)
for (measure in c('SMD','MD','ROM')) out[[paste0('arms_',measure)]] <- perrow(escalc(measure,m1i=u$X_mined,sd1i=u$SD_mined,n1i=u$N_mined,m2i=u$XC,sd2i=u$SDC,n2i=u$NC,correct=measure!='ROM'))
u <- subset(csv(f$cells),sex=='combined')
out$cells <- fit(escalc('OR',ai=tpos,bi=tneg,ci=cpos,di=cneg,data=u))
u <- csv(f$widecontinuous)
out$widecontinuous <- perrow(escalc('SMD',m1i=u$x_1,m2i=u$x_2,sd1i=u$SD_1,sd2i=u$SD_2,n1i=u$n,n2i=u$n))

dest <- commandArgs(trailingOnly=TRUE)
write_json(out,if(length(dest)) dest[1] else file.path(here,'analyse-input-shapes.json'),auto_unbox=TRUE,pretty=TRUE,digits=16)
