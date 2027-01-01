## pc2 RBesT reference (gMAP via Stan). Writes rbest_ref.json. Usage: Rscript rbest_ref.R
suppressMessages({library(RBesT);library(jsonlite);library(posterior)})
stopifnot(as.character(packageVersion("RBesT"))=="1.12.2")
options(RBesT.MC.chains=4,RBesT.MC.warmup=2000,RBesT.MC.iter=22000,RBesT.MC.thin=1)
qs <- c(.025,.5,.975)
one <- function(name, fit, resp, family, sigma=NULL){
  X <- posterior::as_draws_matrix(fit)
  d <- as.numeric(X[,"theta_resp_pred"]); tau <- as.numeric(X[,"tau[1]"]); beta <- as.numeric(X[,"beta[1]"])
  mapmix <- automixfit(fit); if(family=="gaussian") sigma(mapmix) <- 88
  rob <- robustify(mapmix, weight=.2, mean= if(family=="binomial") .5 else unname(summary(mapmix)["mean"]))
  list(name=name, family=family,
       pred=list(mean=mean(d), sd=sd(d), q=as.numeric(quantile(d,qs)), mcse_mean=mcse_mean(d), mcse_sd=mcse_sd(d), mcse_q=sapply(qs,function(p)mcse_quantile(d,p))),
       tau=list(mean=mean(tau), median=median(tau)), beta=list(mean=mean(beta), sd=sd(beta)),
       map_mix={m<-as.matrix(mapmix); setNames(lapply(seq_len(nrow(m)),function(i)as.numeric(m[i,])),rownames(m))},
       ess=lapply(list(moment_map=ess(mapmix,"moment"), morita_map=ess(mapmix,"morita"), elir_map=tryCatch(ess(mapmix,"elir"),error=function(e)NA),
                moment_rob=ess(rob,"moment"), morita_rob=ess(rob,"morita"), elir_rob=tryCatch(ess(rob,"elir"),error=function(e)NA)),as.numeric))
}
out <- list(); sg <- 88
set.seed(36)
out$AS <- one("AS", gMAP(cbind(r,n-r)~1|study, data=AS, family=binomial, tau.dist="HalfNormal", tau.prior=1, beta.prior=2), "r","binomial")
out$colitis <- one("colitis", gMAP(cbind(r,n-r)~1|study, data=colitis, family=binomial, tau.dist="HalfNormal", tau.prior=1, beta.prior=2),"r","binomial")
out$transplant <- one("transplant", gMAP(cbind(r,n-r)~1|study, data=transplant, family=binomial, tau.dist="HalfNormal", tau.prior=1, beta.prior=2),"r","binomial")
out$crohn <- one("crohn", {cr<-crohn; cr$y.se<-sg/sqrt(cr$n); gMAP(cbind(y,y.se)~1|study, data=cr, family=gaussian, weights=cr$n, tau.dist="HalfNormal", tau.prior=cbind(0,sg/2), beta.prior=cbind(0,sg))},"y","gaussian")
out$meta <- list(R=R.version.string, RBesT=as.character(packageVersion("RBesT")), rstan=as.character(packageVersion("rstan")))
write_json(out,"rbest_ref.json",digits=15,auto_unbox=TRUE,na="string")
cat("done\n")
