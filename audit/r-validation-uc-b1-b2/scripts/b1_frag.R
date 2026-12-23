suppressMessages({library(metadat);library(fragility)}); d<-dat.bcg
fm<-frag.ma(e0=d$cpos,n0=d$cpos+d$cneg,e1=d$tpos,n1=d$tpos+d$tneg,measure="OR",method="DL")
g0<-fm$g0.mod.iter; g1<-fm$g1.mod.iter; s<-fm$sid.iter
cat("FI",fm$FI,"FQ",fm$FQ,"est",fm$est.ori,"ci",fm$ci.ori,"\n")
for(i in seq_along(s)) cat(i,s[i], if(g1[i]!=0) sprintf("treat %+d",g1[i]) else sprintf("ctrl %+d",g0[i]),"\n")
