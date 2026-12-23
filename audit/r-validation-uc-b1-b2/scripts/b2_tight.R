suppressMessages({library(metafor);library(metadat);library(clubSandwich)}); options(digits=15)
d<-dat.assink2016;d$es_id<-1:100
res<-rma.mv(yi,vi,random=~1|study/es_id,data=d,method="REML")
# polish from default optimum with tight BFGS on the same objective, starting values from default fit
r2<-tryCatch(rma.mv(yi,vi,random=~1|study/es_id,data=d,method="REML",sigma2=NULL,control=list(optimizer="optim",optmethod="BFGS",reltol=1e-14,sigma2.init=res$sigma2)),error=function(e){cat("ERR",conditionMessage(e),"\n");NULL})
if(!is.null(r2)){cat("mu",r2$b,"se",r2$se,"s2",r2$sigma2,"logLik",as.numeric(logLik(r2)),"\n")
ct<-coef_test(r2,vcov="CR2",cluster=d$study,test="Satterthwaite");cat("CR2 se",ct$SE,"df",ct$df_Satt,"t",ct$tstat,"p",ct$p_Satt,"\n");ci<-conf_int(r2,vcov="CR2",cluster=d$study,test="Satterthwaite");cat("CI",ci$CI_L,ci$CI_U,"\n")}
