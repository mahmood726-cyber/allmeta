# Reference for copula.js: CopulaREMADA 1.8.1 (CRAN). Run: Rscript copula-reference.R > out.txt, then collect the FIT|/PT| lines into copula-reference.json.
# statmod::gauss.quad.prob and matlab::meshgrid are redefined below in base R (statmod and matlab are not available in webR).
# Source files: CopulaREMADA.R, qcondcop.R, tau2par.R from the package; data sets from its data/ folder (paths /cr/R_*.R, /cr/data_*.rda in the webR run).
suppressWarnings({library(metafor)})
gauss.quad.prob<-function(n,dist="uniform"){ i<-seq_len(n-1); b<-i/sqrt(4*i^2-1); J<-matrix(0,n,n); J[cbind(i,i+1)]<-b; J[cbind(i+1,i)]<-b
  e<-eigen(J,symmetric=TRUE); o<-order(e$values); list(nodes=(e$values[o]+1)/2, weights=e$vectors[1,o]^2) }
meshgrid<-function(a,b=a){ list(x=matrix(a,length(b),length(a),byrow=TRUE), y=matrix(b,length(b),length(a))) }
for(f in c("CopulaREMADA","qcondcop","tau2par")) source(paste0("/cr/R_",f,".R"))
gl<-gauss.quad.prob(15,"uniform"); gl$n<-gl$nodes; gl$w<-gl$weights
mgrid<-meshgrid(gl$n,gl$n)
ld<-function(f){e<-new.env();nm<-load(paste0("/cr/data_",f,".rda"),envir=e);get(nm[1],e)}
fm<-function(v) paste(sprintf("%.17g",v),collapse=",")
fam<-list(bvn=list(qcondbvn,tau2par.bvn),cln=list(qcondcln,tau2par.cln),cln90=list(qcondcln90,tau2par.cln90),cln180=list(qcondcln180,tau2par.cln180),cln270=list(qcondcln270,tau2par.cln270),frk=list(qcondfrk,tau2par.frk))
runfit<-function(dn,margin,fn){
 d<-ld(dn); q<-fam[[fn]][[1]]; t2<-fam[[fn]][[2]]
 t0<-proc.time()[3]
 est<-tryCatch(if(margin=="beta") CopulaREMADA.beta(d$TP,d$FN,d$FP,d$TN,gl,mgrid,q,t2) else CopulaREMADA.norm(d$TP,d$FN,d$FP,d$TN,gl,mgrid,q,t2),error=function(e) NULL)
 if(is.null(est)){cat("FIT|",dn,"|",margin,"|",fn,"|ERROR\n",sep="");return(invisible())}
 cat("FIT|",dn,"|",margin,"|",fn,"|",fm(est$estimate),"|",fm(est$minimum),"|",fm(est$hessian),"|",est$code,"|",est$iterations,"\n",sep="")
}
runpts<-function(dn,margin,fn,pts){
 d<-ld(dn); q<-fam[[fn]][[1]]; t2<-fam[[fn]][[2]]
 for(pt in pts){ v<-if(margin=="beta") loglik.beta(pt,d$TP,d$FN,d$FP,d$TN,gl,mgrid,q,t2) else loglik.norm(pt,d$TP,d$FN,d$FP,d$TN,gl,mgrid,q,t2)
  cat("PT|",dn,"|",margin,"|",fn,"|",fm(pt),"|",fm(v),"\n",sep="") }
}
for(d in c("LAG","MRI","CT","OGT","betaDG","telomerase","MK2016","coronary")) for(m in c("beta","norm")) for(fn in names(fam)){
  runpts(d,m,fn,if(m=="beta") list(c(.8,.7,.1,.2,if(fn %in% c("cln","cln180")) .2 else if(fn %in% c("cln90","cln270")) -.2 else -.4),c(.8,.7,.1,.2,if(fn %in% c("cln","cln180")) .6 else if(fn %in% c("cln90","cln270")) -.6 else .3)) else list(c(.8,.7,.9,1.1,if(fn %in% c("cln","cln180")) .2 else if(fn %in% c("cln90","cln270")) -.2 else -.4),c(.8,.7,.9,1.1,if(fn %in% c("cln","cln180")) .6 else if(fn %in% c("cln90","cln270")) -.6 else .3)))
  runfit(d,m,fn) }
