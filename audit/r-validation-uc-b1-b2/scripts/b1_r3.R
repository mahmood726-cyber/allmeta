suppressMessages({library(metafor);library(metadat);library(meta)}); options(digits=10)
dd<-escalc(measure="RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg)
cat("== more tau2 estimators (metafor, default control)\n")
for(me in c("HSk","PMM","DLIT","SJIT","GENQ","GENQM","PM")){ r<-tryCatch(rma(yi,vi,data=dd,method=me,control=list(maxiter=1000,tol=1e-10)),error=function(e)conditionMessage(e)); cat(me, if(is.character(r)) r else sprintf("%.5f",r$tau2),"\n")}
cat("== tau2 CI methods, REML tau (meta::metagen, sm RR via TE/seTE)\n")
for(m in c("QP","BJ","J")){ x<-metagen(dd$yi,sqrt(dd$vi),method.tau="REML",method.tau.ci=m); cat(m,sprintf("%.7f %.7f\n",x$lower.tau2,x$upper.tau2))}
x<-metagen(dd$yi,sqrt(dd$vi),method.tau="REML",method.tau.ci="PL"); cat("PL-REML",sprintf("%.7f %.7f\n",x$lower.tau2,x$upper.tau2))
x<-metagen(dd$yi,sqrt(dd$vi),method.tau="ML",method.tau.ci="PL"); cat("PL-ML tau2",x$tau2,sprintf("%.7f %.7f\n",x$lower.tau2,x$upper.tau2))
cat("== I2 variants: PM model I2 and Q-based\n"); r<-rma(yi,vi,data=dd,method="PM",control=list(tol=1e-12)); cat("model-based I2",r$I2,"H2",r$H2,"Q-based",100*(r$QE-12)/r$QE,"\n")
pm<-rma(yi,vi,data=dd,method="PM",control=list(tol=1e-12),test="knha"); cat(sprintf("PM+knha CI %.4f %.4f ; modified HK (adhoc)? ",pm$ci.lb,pm$ci.ub)); pa<-rma(yi,vi,data=dd,method="PM",control=list(tol=1e-12),test="adhoc"); cat(sprintf("%.4f %.4f\n",pa$ci.lb,pa$ci.ub)); pp<-predict(pm); cat(sprintf("PI t_{k-1} %.4f %.4f\n",pp$pi.lb,pp$pi.ub))
cat("== forest page FE and RE(PM,HKSJ)\n"); fe<-rma(yi,vi,data=dd,method="FE"); cat(sprintf("FE %.4f [%.4f %.4f]\n",fe$b,fe$ci.lb,fe$ci.ub))
cat("== influence fixed-effect radial: |std resid|>2 count\n"); rs<-rstandard(fe)$z; print(round(rs,3)); cat("n |z|>2:",sum(abs(rs)>2),"\n")
rf<-rma(yi,vi,data=dd,method="FE"); ra<-radial(rf,plot=FALSE); 
cat("== UM.FS predict PI t(k-1)\n"); g<-rma.glmm(measure="OR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg,model="UM.FS"); pr<-predict(g); 
tt<-qt(.975,12); cat(sprintf("PI manual t12: %.4f %.4f ; z: %.4f %.4f\n",exp(g$b-tt*sqrt(g$tau2+g$se^2)),exp(g$b+tt*sqrt(g$tau2+g$se^2)),exp(pr$pi.lb),exp(pr$pi.ub)))
cat("UM.FS CI as printed (z):",sprintf("%.4f %.4f\n",g$ci.lb,g$ci.ub))
cat("== UM.RS tight control\n"); g2<-tryCatch(rma.glmm(measure="OR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg,model="UM.RS",control=list(optCtrl=list(maxfun=1e5),tolPwrss=1e-12)),error=function(e)conditionMessage(e)); if(is.character(g2))print(g2) else cat(sprintf("beta %.9f se %.9f tau2 %.9f sigma2 %.9f QE.Wld %.4f QE.LRT %.5f logLik %.7f\n",g2$b,g2$se,g2$tau2,g2$sigma2,g2$QE.Wld,g2$QE.LRT,g2$fit.stats$ML[1]))
