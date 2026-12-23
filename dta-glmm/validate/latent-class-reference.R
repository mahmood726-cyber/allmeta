# Reference for latent.js: CopulaREMADA 1.8.1 imperfectREMADA.norm / .beta and imperfect.REMADA.loglik.* on the package's Pap data (first n = 20, 40, 59 studies, select.random 1..5, both margins).
# statmod::gauss.quad.prob is redefined below in base R (statmod is not available in webR). Collect the FIT|/PT| lines into latent-class-reference.json.
suppressWarnings({library(metafor)})
gauss.quad.prob<-function(n,dist="uniform"){ i<-seq_len(n-1); b<-i/sqrt(4*i^2-1); J<-matrix(0,n,n); J[cbind(i,i+1)]<-b; J[cbind(i+1,i)]<-b
  e<-eigen(J,symmetric=TRUE); o<-order(e$values); list(nodes=(e$values[o]+1)/2, weights=e$vectors[1,o]^2) }
source("/cr/R_imperfect.REMADA.R")
gl<-gauss.quad.prob(30,"uniform"); gl$n<-gl$nodes; gl$w<-gl$weights
ld<-function(f){e<-new.env();nm<-load(paste0("/cr/data_",f,".rda"),envir=e);get(nm[1],e)}
fm<-function(v) paste(sprintf("%.17g",v),collapse=",")
Pap<-ld("Pap")
runlc<-function(n,margin,sel){
 d<-Pap[1:n,]
 est<-tryCatch(if(margin=="norm") imperfectREMADA.norm(d$y11,d$y10,d$y01,d$y00,gl,sel,c(rep(.6,5),.5)) else imperfectREMADA.beta(d$y11,d$y10,d$y01,d$y00,gl,sel,c(rep(.6,5),.1)),error=function(e) NULL)
 if(is.null(est)){cat("FIT|",n,"|",margin,"|",sel,"|ERROR\n",sep="");return(invisible())}
 cat("FIT|",n,"|",margin,"|",sel,"|",fm(est$LogLikelihood),"|",fm(est$Estimates),"|",fm(est$SE),"\n",sep="")
}
runpt<-function(n,margin,sel,pars){
 d<-Pap[1:n,]
 for(pr in pars){ v<-if(margin=="norm") imperfect.REMADA.loglik.norm(pr,d$y11,d$y10,d$y01,d$y00,gl,sel) else imperfect.REMADA.loglik.beta(pr,d$y11,d$y10,d$y01,d$y00,gl,sel)
  cat("PT|",n,"|",margin,"|",sel,"|",fm(pr),"|",fm(v),"\n",sep="")}
}
for(n in c(20,40,59)) for(m in c("norm","beta")) for(sel in 1:5){
  runpt(n,m,sel,list(c(0.4,0.9,1.2,-0.3,0.5,if(m=="norm") -0.2 else -1.5),c(-0.5,1.5,2.0,1.0,2.5,if(m=="norm") 0.3 else -0.5)))
  runlc(n,m,sel) }

# --- stable (log-sum-exp) check of the page's all-studies likelihood at its optimum (n = 59, norm, select.random 1) ---
lse_ll<-function(param,d,sel){ p<-expit(param[1:5]); si<-exp(param[6]); mu<-logit(p[sel]); x<-qnorm(gl$n,mu,si); x<-1/(1+exp(-x))
 tot<-0; for(i in 1:nrow(d)){ lt<-sapply(seq_along(x),function(j){ l<-p; l[sel]<-x[j]
  p11<-l[1]*l[2]*l[3]+(1-l[1])*(1-l[4])*(1-l[5]); p10<-l[1]*l[2]*(1-l[3])+(1-l[1])*(1-l[4])*l[5]; p01<-l[1]*(1-l[2])*l[3]+(1-l[1])*l[4]*(1-l[5]); p00<-l[1]*(1-l[2])*(1-l[3])+(1-l[1])*l[4]*l[5]
  log(gl$w[j])+d$y11[i]*log(p11)+d$y10[i]*log(p10)+d$y01[i]*log(p01)+d$y00[i]*log(p00)}); m<-max(lt); tot<-tot+m+log(sum(exp(lt-m)))}
 tot }
par<-c(0.5032653455592851,1.099357013225082,1.7829960119549693,1.3587335027788572,2.1848928669745504,0.7543249523281989)
cat("LSE|",sprintf("%.15g",lse_ll(par,Pap,1)),"\n",sep="")
cat("RLL|",sprintf("%.15g",-imperfect.REMADA.loglik.norm(par,Pap$y11,Pap$y10,Pap$y01,Pap$y00,gl,1)),"\n",sep="")
