# Run after rbug-pr2093-displays.mjs; optional first argument is its JSON output path.
library(jsonlite)
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(netmeta))
args <- commandArgs(trailingOnly=TRUE)
d <- fromJSON(if(length(args)) args[1] else '.repair-r-displays.json', simplifyVector=FALSE)
near <- function(x,y,tol=1e-8) stopifnot(is.finite(x),is.finite(y),abs(x-y)<=tol*max(1,abs(y)))
lse <- function(x) { m<-max(x); m+log(sum(exp(x-m))) }
for (a in d$sets) {
  bic <- vapply(a$models, function(m)m$bic, 0)
  include <- vapply(a$models, function(m)m$hasEffect, FALSE)
  # Equal prior model weights: posterior inclusion odds divided by prior inclusion odds.
  bf <- exp(lse(-bic[include]/2)-log(sum(include))-lse(-bic[!include]/2)+log(sum(!include)))
  near(a$bf10,bf)
  # Check an independently calculated component of the BIC evidence.
  y<-unlist(a$y); v<-unlist(a$v); mu<-sum(y/v)/sum(1/v)
  fe <- -2*sum(dnorm(y,mu,sqrt(v),log=TRUE))+log(length(y))
  stopifnot(any(abs(bic-fe)<1e-7))
  # The actual page renderer rounds ordinary BF10 to two decimal places.
  stopifnot(a$displayedBF == if(bf > 100) '>100' else sprintf('%.2f',bf))
  if (grepl('repository|eight',a$name)) cat(a$name,': BF10 =',format(bf,digits=10),'display',sprintf('%.2f',bf),'\n')
}
cat('BIC inclusion factors and rendered numbers agree for',length(d$sets),'engine/data combinations, including 27 simulations. metaBMA is not installed; this checks its inclusion-odds definition in base R, not a full meta_bma fit.\n')
z<-abs(unlist(d$z)); sig<-z[z>qnorm(.975)]
power<-mean(pnorm(sig-qnorm(.975))+pnorm(-qnorm(.975)-sig))
near(d$zr$meanObservedPower,power); near(d$zr$observedDiscoveryRate,length(sig)/length(z))
cat('Mean observed power =',power,'; observed discovery rate =',length(sig)/length(z),'\n')
rows<-do.call(rbind,lapply(d$rows,unlist))
es<-escalc(measure='RR',ai=rows[,1],n1i=rows[,2],ci=rows[,3],n2i=rows[,4])
for(i in seq_len(nrow(es))) {near(d$es[[i]]$yi,es$yi[i]);near(d$es[[i]]$vi,es$vi[i])}
r<-rma(yi,vi,data=es,method='DL');near(d$pool$theta,as.numeric(coef(r)));near(d$pool$se,r$se)
cat('All-events log RR =',es$yi[2],'; pooled log RR =',as.numeric(coef(r)),'; SE =',r$se,'\n')
for(a in d$networks) {
  dat<-do.call(rbind,lapply(a$data,as.data.frame))
  pw<-pairwise(treat=treatment,event=events,n=n,studlab=study,data=dat,sm='OR')
  fit<-netmeta(pw,common=TRUE,random=FALSE,reference.group='A')
  for(direction in c('higher','lower')) {
    scores <- netrank(fit,small.values=if(direction=='lower') 'good' else 'bad')$Pscore.common
    for(row in a[[direction]]) near(row$pScore,100*scores[row$treatment],tol=1e-7)
  }
  near(a$consistency$globalTest$Q,fit$Q.inconsistency)
  near(a$consistency$globalTest$pValue,fit$pval.Q.inconsistency)
  cat(if(a$multi)'Multi-arm' else 'Two-arm','design Q =',fit$Q.inconsistency,'; p =',fit$pval.Q.inconsistency,'\n')
}
for(a in d$absolute) {
  p<-a$baselineRisk;e<-a$estimate
  risk<-switch(a$measure,RR=p*e,OR=p*e/(1-p+p*e),HR=1-(1-p)^e,RD=p+e)
  expected<-paste(abs(round(1000*(risk-p))),if(risk<p)'fewer' else 'more','per 1000')
  stopifnot(a$text==expected);cat(a$measure,':',expected,'\n')
}
cat('Both HTA ranking directions agree with netmeta::netrank P-scores.\n')
cat(R.version.string,'; metafor',as.character(packageVersion('metafor')),'; netmeta',as.character(packageVersion('netmeta')),'\n')
