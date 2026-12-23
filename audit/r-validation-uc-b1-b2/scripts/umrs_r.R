suppressMessages({library(metafor);library(metadat);library(lme4)}); options(digits=15)
for(TP in c(1e-12,1e-11,1e-10,1e-9)){ g<-tryCatch(rma.glmm(measure="OR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg,model="UM.RS",control=list(glmerCtrl=list(optimizer="bobyqa",tolPwrss=TP,optCtrl=list(rhoend=1e-10,maxfun=1e5)))),error=function(e)NULL)
 if(!is.null(g)){cat("tolPwrss",TP,"\n");cat("beta",g$b,"se",g$se,"ci",g$ci.lb,g$ci.ub,"tau2",g$tau2,"sigma2",g$sigma2,"QE.Wld",g$QE.Wld,"QE.LRT",g$QE.LRT,"logLik",g$fit.stats$ML[1],"AIC",g$fit.stats$ML[3],"I2",g$I2,"H2",g$H2,"\n");break}}
