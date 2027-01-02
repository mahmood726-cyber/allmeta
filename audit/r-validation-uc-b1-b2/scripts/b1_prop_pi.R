suppressMessages({library(metafor);library(metadat)}); options(digits=10)
dp<-escalc(measure="PLO",xi=tpos,ni=tpos+tneg,data=dat.bcg); rp<-rma(yi,vi,data=dp,method="PM",control=list(tol=1e-12,maxiter=1000))
tt<-qt(.975,12); s<-sqrt(rp$tau2+rp$se^2); cat(sprintf("PI by hand (model SE, t_{k-1}) %.10f %.10f\n",plogis(rp$b-tt*s),plogis(rp$b+tt*s)))
cat(sprintf("I2 metafor %.4f ; Q-based 100*(Q-df)/Q %.4f\n",rp$I2,100*(rp$QE-12)/rp$QE))
