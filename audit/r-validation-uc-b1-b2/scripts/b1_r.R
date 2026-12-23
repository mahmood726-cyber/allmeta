suppressMessages({library(metafor);library(metadat);library(meta)})
options(digits=10)
cat("R", R.version.string, "metafor", as.character(packageVersion("metafor")), "metadat", as.character(packageVersion("metadat")), "meta", as.character(packageVersion("meta")), "\n")
d <- dat.bcg
d$year <- d$year
dd <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=d)
cat("\n== INPUT yi/se check vs page corpus (first 3)\n"); print(head(cbind(dd$yi, sqrt(dd$vi)),3), digits=17)
# influence REML
cat("\n== influence REML\n"); r <- rma(yi,vi,data=dd,method="REML")
cat(sprintf("mu %.7f se %.7f ci %.7f %.7f tau2 %.7f Q %.4f I2 %.4f H2 %.3f\n", r$b, r$se, r$ci.lb, r$ci.ub, r$tau2, r$QE, r$I2, r$H2))
pr <- predict(r, digits=4); pk <- rma(yi,vi,data=dd,method="REML",test="knha"); pp<-predict(pk)
cat(sprintf("PI(z) %.4f %.4f ; PI(knha t_k-1) %.4f %.4f\n", predict(r)$pi.lb, predict(r)$pi.ub, pp$pi.lb, pp$pi.ub))
inf <- influence(r); print(round(cbind(cook=inf$inf$cook.d, dffits=inf$inf$dffits),3)); print(which(inf$is.infl))
# GOSH FE
cat("\n== GOSH FE all subsets\n")
rf <- rma(yi,vi,data=dd,method="FE")
k<-13; est<-numeric(0); i2<-numeric(0)
for(m in 1:(2^k-1)){ idx<-which(bitwAnd(m,2^(0:(k-1)))>0); if(length(idx)<1) next
  y<-dd$yi[idx]; v<-dd$vi[idx]; w<-1/v; mu<-sum(w*y)/sum(w); Q<-sum(w*(y-mu)^2); df<-length(idx)-1
  est<-c(est,mu); i2<-c(i2, if(df>0) max(0,100*(Q-df)/Q) else NA)}
cat(sprintf("n %d median_est %.6f median_I2 %.4f min %.4f max %.4f mean %.4f q1 %.4f q3 %.4f\n", length(est), median(est), median(i2,na.rm=TRUE), min(est), max(est), mean(est), quantile(est,.25,type=7), quantile(est,.75,type=7)))
cat(sprintf("I2 q1 %.4f q3 %.4f max %.4f (type7)\n", quantile(i2,.25,na.rm=TRUE,type=7),quantile(i2,.75,na.rm=TRUE,type=7),max(i2,na.rm=TRUE)))
# cumulative PM by year
cat("\n== cumulative PM by year\n"); o<-dd[order(dd$year),]; cp<-cumul(rma(yi,vi,data=o,method="PM",slab=paste(author,year)),order=order(o$year)) 
rpm <- rma(yi,vi,data=dd,method="PM"); cat(sprintf("PM full: mu %.7f ci %.7f %.7f tau2 %.7f\n", rpm$b,rpm$ci.lb,rpm$ci.ub,rpm$tau2))
cat("\n== subgroup alloc (PM per group, FE across)\n")
sg<-sapply(split(dd,dd$alloc),function(g){m<-rma(yi,vi,data=g,method="PM");c(k=nrow(g),b=m$b,lb=m$ci.lb,ub=m$ci.ub,tau2=m$tau2,v=m$se^2)}); print(t(sg),digits=7)
b<-sg["b",];v<-sg["v",];w<-1/v;mu<-sum(w*b)/sum(w);Qb<-sum(w*(b-mu)^2);cat(sprintf("Qbw %.7f df 2 p %.7f\n",Qb,pchisq(Qb,2,lower.tail=FALSE)))
# MH/Peto
cat("\n== MH/Peto OR\n")
mh<-rma.mh(ai=tpos,bi=tneg,ci=cpos,di=cneg,data=d,measure="OR"); pt<-rma.peto(ai=tpos,bi=tneg,ci=cpos,di=cneg,data=d)
cat(sprintf("MH OR %.7f [%.7f %.7f] z %.4f QE %.5f I2 %.4f CMH %.5f Tarone %.5f\n", exp(mh$b),exp(mh$ci.lb),exp(mh$ci.ub),mh$zval,mh$QE,mh$I2,mh$CMH,mh$TA))
cat(sprintf("Peto OR %.7f [%.7f %.7f] z %.4f QE %.5f I2 %.4f\n", exp(pt$b),exp(pt$ci.lb),exp(pt$ci.ub),pt$zval,pt$QE,pt$I2))
de<-escalc(measure="OR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=d); rd<-rma(yi,vi,data=de,method="DL"); pd<-predict(rd)
cat(sprintf("DL RE logOR %.7f [%.7f %.7f] tau2 %.7f I2 %.3f Q %.3f ; exp %.4f [%.4f %.4f] PI(z) exp %.4f %.4f\n", rd$b,rd$ci.lb,rd$ci.ub,rd$tau2,rd$I2,rd$QE,exp(rd$b),exp(rd$ci.lb),exp(rd$ci.ub),exp(pd$pi.lb),exp(pd$pi.ub)))
rdk<-rma(yi,vi,data=de,method="DL",test="knha"); pdk<-predict(rdk); cat(sprintf("DL PI knha(t_k-1) exp %.4f %.4f\n",exp(pdk$pi.lb),exp(pdk$pi.ub)))
# rare events
cat("\n== rma.glmm\n")
for(mod in c("UM.FS","UM.RS")){ g<-tryCatch(rma.glmm(measure="OR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=d,model=mod),error=function(e){cat(mod,"ERR",conditionMessage(e),"\n");NULL})
 if(!is.null(g)) cat(sprintf("%s logOR %.7f se %.7f ci %.7f %.7f OR %.4f [%.4f %.4f] tau2 %.7f sigma2? %s logLik %s QE.Wld %s QE.LRT %s\n",mod,g$b,g$se,g$ci.lb,g$ci.ub,exp(g$b),exp(g$ci.lb),exp(g$ci.ub),g$tau2,if(!is.null(g$sigma2))format(g$sigma2) else "NA",format(g$fit.stats$ML[1]),format(g$QE.Wld),format(g$QE.LRT)))
 if(!is.null(g)&&mod=="UM.FS"){pg<-predict(g);cat(sprintf("UM.FS PI(as predict) OR %.4f %.4f\n",exp(pg$pi.lb),exp(pg$pi.ub)))}}
# IV pool + 0.5 CC comparison row
dc<-escalc(measure="OR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=d,add=1/2,to="only0"); r0<-rma(yi,vi,data=dc,method="DL");cat(sprintf("IV+0.5CC DL OR %.4f [%.4f %.4f] tau2 %.4f\n",exp(r0$b),exp(r0$ci.lb),exp(r0$ci.ub),r0$tau2))
r1<-rma(yi,vi,data=dc,method="REML");cat(sprintf("IV+0.5CC REML OR %.4f tau2 %.4f\n",exp(r1$b),r1$tau2))
