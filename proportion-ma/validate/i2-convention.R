suppressPackageStartupMessages(library(metafor))
cat(R.version.string, as.character(packageVersion("metafor")), "\n")
xi<-c(16,10,4,43,10,25,13,12,22,4,5,18,58,6); ni<-c(17,12,8,58,10,42,14,12,41,5,6,23,68,10)
es<-escalc(measure="PLO",xi=xi,ni=ni)
for(m in c("DL","PM","REML","ML","EE")){f<-rma(yi,vi,data=es,method=m,test="z")
 cat(sprintf("%s default I2=%.4f Qbased=%.4f tau2=%.4f\n",m,f$I2,max(0,100*(f$QE-(f$k-1))/f$QE),f$tau2))}
