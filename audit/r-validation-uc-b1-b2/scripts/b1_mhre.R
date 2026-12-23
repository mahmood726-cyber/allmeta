suppressMessages({library(meta);library(metafor);library(metadat)}); options(digits=10)
d<-dat.bcg
for(mt in c("DL","REML")){mb<-metabin(tpos,tpos+tneg,cpos,cpos+cneg,data=d,sm="OR",method="MH",method.tau=mt,method.random.ci="classic",prediction=TRUE,common=TRUE,random=TRUE)
 cat(sprintf("%s: RE OR %.4f [%.4f %.4f] log %.7f tau2 %.7f I2 %.3f Q %.3f PI(meta, t k-2?) %.4f %.4f\n",mt,exp(mb$TE.random),exp(mb$lower.random),exp(mb$upper.random),mb$TE.random,mb$tau2,100*mb$I2,mb$Q,exp(mb$lower.predict),exp(mb$upper.predict)))
 tt<-qt(.975,12);cat(sprintf("   PI by hand t12 sqrt(tau2+se^2): %.4f %.4f\n",exp(mb$TE.random-tt*sqrt(mb$tau2+mb$seTE.random^2)),exp(mb$TE.random+tt*sqrt(mb$tau2+mb$seTE.random^2))))}
de<-escalc(measure="OR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=d); ee<-rma(yi,vi,data=de,method="EE"); cat(sprintf("IV EE OR %.4f [%.4f %.4f]\n",exp(ee$b),exp(ee$ci.lb),exp(ee$ci.ub)))
rr<-rma(yi,vi,data=de,method="REML"); cat(sprintf("rma REML OR %.4f tau2 %.4f\n",exp(rr$b),rr$tau2))
