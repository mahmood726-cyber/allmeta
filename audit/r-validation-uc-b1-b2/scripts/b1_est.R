suppressMessages({library(metafor);library(metadat)}); options(digits=7)
dd<-escalc(measure="RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg); se<-sqrt(dd$vi)
for(me in c("HSk","PMM","DLIT","SJIT")){r<-rma(yi,vi,data=dd,method=me,control=list(maxiter=1000)); cat(sprintf("%s tau2 %.5f se.tau2 %.5f I2 %.2f H2 %.3f est %.5f ci %.5f %.5f\n",me,r$tau2,r$se.tau2,r$I2,r$H2,r$b,r$ci.lb,r$ci.ub))}
for(me in c("GENQ","GENQM")){r<-rma(yi,vi,data=dd,method=me,weights=1/se); cat(sprintf("%s(1/SE) tau2 %.5f se.tau2 %.5f I2 %.2f H2 %.3f est %.5f ci %.5f %.5f\n",me,r$tau2,r$se.tau2,r$I2,r$H2,r$b,r$ci.lb,r$ci.ub))}
for(me in c("DLIT","SJIT")){r<-rma(yi,vi,data=dd,method=me); cat(me,"default control tau2",r$tau2,"\n")}
