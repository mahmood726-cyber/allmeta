# Reference for meta-bench-E-inputs-median-n1.test.mjs (register rows 62, 65). webR: meta 8.3-0, metafor 4.8-0, R 4.5.1. Prints one JSON line (strip the JSON prefix).
suppressMessages({library(metafor);library(meta)})
set.seed(62)
K<-120
n<-sample(c(1,2,3,4,5,6,8,10,15,25,50,51,100,400,1000),K,TRUE)
case<-sample(1:3,K,TRUE)
x<-t(sapply(1:K,function(i)sort(round(rnorm(5,10,3),1))))
mn<-ifelse(case%in%c(1,3),x[,1],NA); q1<-ifelse(case%in%c(2,3),x[,2],NA); md<-x[,3]; q3<-ifelse(case%in%c(2,3),x[,4],NA); mx<-ifelse(case%in%c(1,3),x[,5],NA)
all<-conv.fivenum(min=mn,q1=q1,median=md,q3=q3,max=mx,n=n,test=FALSE)
alone<-t(sapply(1:K,function(i){if(n[i]<5) return(c(NA,NA)); r<-conv.fivenum(min=mn[i],q1=q1[i],median=md[i],q3=q3[i],max=mx[i],n=n[i],test=FALSE); c(r$mean,r$sd)}))
# meta's own route on the clean subset (n >= 2), one study at a time, IQR case only -> independent of any table shift
metaSD<-sapply(1:K,function(i){ if(case[i]!=2||n[i]<2) return(NA); suppressWarnings(metamean(n[i],NA_real_,NA_real_,median=md[i],q1=q1[i],q3=q3[i])$sd)})
metaAll<-{k<-which(case==2); o<-rep(NA_real_,K); o[k]<-suppressWarnings(metamean(n[k],rep(NA_real_,length(k)),rep(NA_real_,length(k)),median=md[k],q1=q1[k],q3=q3[k])$sd); o}
f<-function(v)paste0("[",paste(ifelse(is.na(v),"null",formatC(v,digits=17,format="g")),collapse=","),"]")
cat("JSON{\"meta\":\"",as.character(packageVersion("meta")),"\",\"metafor\":\"",as.character(packageVersion("metafor")),"\",\"n\":",f(n),",\"case\":",f(case),",\"min\":",f(mn),",\"q1\":",f(q1),",\"median\":",f(md),",\"q3\":",f(q3),",\"max\":",f(mx),
 ",\"mean_all\":",f(all$mean),",\"sd_all\":",f(all$sd),",\"mean_alone\":",f(alone[,1]),",\"sd_alone\":",f(alone[,2]),",\"meta_sd_alone\":",f(metaSD),",\"meta_sd_all\":",f(metaAll),"}\n",sep="")
