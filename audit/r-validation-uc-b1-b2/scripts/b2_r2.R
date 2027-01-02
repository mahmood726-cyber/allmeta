suppressMessages({library(metafor);library(metadat);library(robumeta);library(clubSandwich)}); options(digits=17)
d<-dat.assink2016; out<-list()
f<-robu(yi~1,data=d,studynum=study,var.eff.size=vi,modelweights="CORR",rho=0.8,small=TRUE)
rt<-f$reg_table; out$assink_CORR<-c(b=rt$b.r,se=rt$SE,t=rt$t,df=rt$dfs,lo=rt$CI.L,hi=rt$CI.U,p=rt$prob,tau2=f$mod_info$tau.sq)
fh<-robu(yi~1,data=d,studynum=study,var.eff.size=vi,modelweights="HIER",small=TRUE); rt<-fh$reg_table
out$assink_HIER<-c(b=rt$b.r,se=rt$SE,t=rt$t,df=rt$dfs,lo=rt$CI.L,hi=rt$CI.U,p=rt$prob,tau2=fh$mod_info$tau.sq,omega2=fh$mod_info$omega.sq)
data(hierdat); h<-hierdat
fh2<-robu(effectsize~1,data=h,studynum=studyid,var.eff.size=var,modelweights="HIER",small=TRUE); rt<-fh2$reg_table
out$hierdat_HIER<-c(b=rt$b.r,se=rt$SE,t=rt$t,df=rt$dfs,lo=rt$CI.L,hi=rt$CI.U,p=rt$prob,tau2=fh2$mod_info$tau.sq,omega2=fh2$mod_info$omega.sq)
write.csv(h[,c("studyid","effectsize","var")],"hierdat.csv",row.names=FALSE)
# rho sensitivity
for(r in seq(0,1,.2)){g<-robu(yi~1,data=d,studynum=study,var.eff.size=vi,modelweights="CORR",rho=r,small=TRUE);out[[paste0("rho",r)]]<-c(b=g$reg_table$b.r,se=g$reg_table$SE,df=g$reg_table$dfs,tau2=g$mod_info$tau.sq)}
cat(jsonlite::toJSON(out,digits=17,auto_unbox=FALSE),file="b2_robu_R.json")
