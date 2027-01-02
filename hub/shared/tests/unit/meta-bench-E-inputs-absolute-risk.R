# Reference for meta-bench-E-inputs-absolute-risk.test.mjs (register rows 43, 44, 45, 114). webR: meta 8.3-0, R 4.5.1. Prints one JSON line (strip the JSON prefix).
suppressMessages(library(meta))
# independent route: Cochrane Handbook 15.4.4 formulas by hand in R + meta::nnt for the NNT (p.e = p.c - 1/NNT)
set.seed(43); n<-60
type<-sample(c("RR","OR","HR","RD"),n,TRUE); pc<-round(runif(n,0.01,0.9),3)
est<-ifelse(type=="RD",round(runif(n,-0.2,0.2),3),round(exp(rnorm(n,0,0.6)),3))
lo<-ifelse(type=="RD",est-round(runif(n,0.01,0.1),3),round(est*exp(-runif(n,0.1,0.6)),3)); hi<-ifelse(type=="RD",est+round(runif(n,0.01,0.1),3),round(est*exp(runif(n,0.1,0.6)),3))
pe<-function(t,e,p) switch(t,RR=p*e,OR=e*p/(1-p+e*p),HR=1-(1-p)^e,RD=p+e)
out<-t(sapply(1:n,function(i){v<-sapply(c(est[i],lo[i],hi[i]),function(e)pe(type[i],e,pc[i])); 
  # meta::nnt cross-check of the point value for RR and OR (meta has no HR): p.e = p.c - 1/NNT
  chk<-NA; if(type[i]%in%c("RR","OR")&&est[i]!=1){nn<-nnt(est[i],p.c=pc[i],sm=type[i])$NNT; chk<-pc[i]-1/nn}
  c(v,chk)}))
f<-function(v)paste0("[",paste(ifelse(is.na(v),"null",formatC(v,digits=15,format="g")),collapse=","),"]")
cat("max |hand - meta::nnt| for RR/OR:",max(abs(out[,1]-out[,4]),na.rm=TRUE),"\n")
cat("JSON{\"meta\":\"",as.character(packageVersion("meta")),"\",\"type\":[",paste0("\"",type,"\"",collapse=","),"],\"pc\":",f(pc),",\"est\":",f(est),",\"lo\":",f(lo),",\"hi\":",f(hi),",\"pe\":",f(out[,1]),",\"pe_lo\":",f(out[,2]),",\"pe_hi\":",f(out[,3]),",\"pe_meta_nnt\":",f(out[,4]),
 ",\"row43_print\":\"",gsub("\n","|",paste(capture.output(print(nnt(.5,p.c=.2,sm="RR"))),collapse="\n")),"\",\"row114_nnt\":",nnt(3,p.c=.5,sm="RR")$NNT,"}\n",sep="")
