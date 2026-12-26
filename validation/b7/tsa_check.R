# Independent R check of tsa/index.html: metafor (DL/FE pooling), closed-form RIS, gsDesign spending-function boundary (exact recursion).
suppressPackageStartupMessages({library(metafor);library(gsDesign);library(rpact);library(jsonlite)})
cat(R.version.string,"| rpact",as.character(packageVersion("rpact")),"| metafor",as.character(packageVersion("metafor")),"| gsDesign",as.character(packageVersion("gsDesign")),"\n")
args <- commandArgs(FALSE); f <- sub("--file=","",args[grep("--file=",args)]); dir <- if(length(f)) dirname(f) else "."
P <- fromJSON(file.path(dir,"tsa_page_output.json"),simplifyVector=FALSE)
# 0. do the page's inputs equal escalc() on metafor::dat.egger2001 (trials 1:14, 0.5 correction only where a zero cell)?
d <- dat.egger2001[1:14,]; cat("dat.egger2001 columns:",names(d),"\n")
e <- escalc(measure="OR",ai=ai,n1i=n1i,ci=ci,n2i=n2i,data=d,add=1/2,to="only0")
pg <- P$DL_all14$studies; pe <- vapply(pg,function(s)s$est,0); ps <- vapply(pg,function(s)s$se,0)
cat(sprintf("input check: max|yi_page - yi_escalc| = %.2e ; max|se_page - sqrt(vi)| = %.2e\n",max(abs(pe-e$yi)),max(abs(ps-sqrt(e$vi)))))
yi <- pe; sei <- ps
chk <- function(nm,page,r,tol) if(is.na(r)) cat(sprintf("%-26s page=%-22.15g R=NA (R could not compute)\n",nm,page)) else cat(sprintf("%-26s page=%-22.15g R=%-22.15g |diff|=%.2e %s\n",nm,page,r,abs(page-r),if(abs(page-r)<=tol)"ok" else "DIFFERS"))
Lr <- function(x) if (is.null(x)) NA_real_ else as.numeric(x)
for (id in names(P)) {
  p <- P[[id]]; i <- p$inputs; n <- i$n; delta <- as.numeric(i$delta); alpha <- as.numeric(i$alpha); power <- as.numeric(i$power)
  y <- yi[1:n]; s <- sei[1:n]
  fit <- rma(y,sei=s,method=if(i$model=="DL")"DL" else "FE"); fe <- rma(y,sei=s,method="FE")
  D2 <- if(i$model=="DL") (fit$se^2-fe$se^2)/fit$se^2 else 0
  ris0 <- (qnorm(1-alpha/2)+qnorm(power))^2/delta^2; ris <- ris0/(1-D2)
  info <- cumsum(1/s^2); tt <- info/ris
  K <- n; cum_side <- ifelse(tt>=1,alpha/2,pnorm(qnorm(1-alpha/2)/sqrt(pmin(tt,1)),lower.tail=FALSE))
  # boundary check by CROSSING PROBABILITY: take the page's boundaries at every look (window.__almTsaCompute) and compute, with
  # gsDesign::gsProbability under H0, the probability of first crossing the upper bound at each look; it must equal the
  # per-side increment of the Lan-DeMets O'Brien-Fleming-type spend a(t)=2-2*Phi(z_{1-alpha/2}/sqrt(t)) (total over both sides).
  ob <- vapply(p$ob$ob,function(v) if(is.null(v)) 40 else as.numeric(v),0)
  gp <- gsProbability(k=K,theta=0,n.I=info,a=-ob,b=ob)
  cumcross <- cumsum(gp$upper$prob[,1]); err <- cumcross-cum_side
  bnd <- ob[K]
  cat(sprintf("\n[%s] max|cum P(cross upper by look j; gsProbability) - spend(t_j)/2| over %d looks = %.2e  (last look: %.6e vs %.6e)\n",id,K,max(abs(err)),cumcross[K],cum_side[K]))
  # and bound is the root: perturb +/-1e-4 and confirm the final-look probability brackets the spend
  gp2 <- gsProbability(k=K,theta=0,n.I=info,a=-(ob+c(rep(0,K-1),1e-4)),b=ob+c(rep(0,K-1),1e-4))
  gp3 <- gsProbability(k=K,theta=0,n.I=info,a=-(ob-c(rep(0,K-1),1e-4)),b=ob-c(rep(0,K-1),1e-4))
  cat(sprintf("   final-look bound +1e-4 gives cum %.6e, -1e-4 gives %.6e; target %.6e (brackets: %s)\n",sum(gp2$upper$prob[,1]),sum(gp3$upper$prob[,1]),cum_side[K],sum(gp2$upper$prob[,1])<cum_side[K] && sum(gp3$upper$prob[,1])>cum_side[K]))
  cat(sprintf("\n== %s (model %s, k=%d, delta=%.4f, alpha=%s, power=%s) ==\n",id,i$model,n,delta,i$alpha,i$power))
  pp <- p$page
  chk("RIS",pp$ris,ris,1e-8); chk("info",pp$info,info[K],1e-8); chk("info pct",pp$pct,100*info[K]/ris,1e-7)
  chk("cumulative Z",pp$z,as.numeric(fit$zval),1e-9); chk("pooled mu",pp$mu,as.numeric(fit$b),1e-9)
  chk("95% CI lo",pp$lo,fit$ci.lb,1e-9); chk("95% CI hi",pp$hi,fit$ci.ub,1e-9)
  if(i$model=="DL"){chk("tau2 DL",pp$tau2,fit$tau2,1e-9);chk("D2",pp$D2,D2,1e-9)}
  chk("boundary now (page ob vs state)",pp$bnd,bnd,1e-12)
  cat(sprintf("crossed: page=%s R=%s\n",pp$crossed,abs(fit$zval)>bnd))
  chk("TSA-adj CI lo",pp$tlo,as.numeric(fit$b)-bnd*fit$se,1e-6); chk("TSA-adj CI hi",pp$thi,as.numeric(fit$b)+bnd*fit$se,1e-6)
  # per-side (RTSA / ldbounds) convention for comparison
  xs <- tryCatch(gsDesign(k=kk,test.type=2,alpha=alpha/2,beta=0.1,timing=tg,sfu=sfLDOF),error=function(e)NULL)
  if(!is.null(xs)) cat(sprintf("per-side convention (sfLDOF alpha/2 per side, as RTSA/ldbounds): boundary now = %.6f vs total-convention %.6f\n",xs$upper$bound[min(K,kk-1)],bnd))
}
