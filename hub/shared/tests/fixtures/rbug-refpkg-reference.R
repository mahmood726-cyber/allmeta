# Reference values for hub/shared/tests/unit/rbug-refpkg-pins.test.mjs. Run here with Rscript (or webR).
library(metafor); suppressMessages(library(meta))
data(epi.epidural, package = "epiR"); d <- epi.epidural   # or load() the .RData file of the CRAN source
J<-function(x)paste0("[",paste(formatC(x,digits=17,format="g"),collapse=","),"]")
dl<-function(me,ai,n1,ci,n2){x<-escalc(me,ai=ai,n1i=n1,ci=ci,n2i=n2);m<-rma(yi,vi,data=x,method="DL");i<-metagen(x$yi,sqrt(x$vi),method.tau="DL");sprintf('{"measure":"%s","ai":%s,"n1":%s,"ci":%s,"n2":%s,"yi":%s,"vi":%s,"mu":%s,"lo":%s,"hi":%s,"Q":%s,"tau2":%s,"I2ci":%s}',me,J(ai),J(n1),J(ci),J(n2),J(x$yi),J(x$vi),J(m$beta),J(m$ci.lb),J(m$ci.ub),J(m$QE),J(m$tau2),J(c(i$lower.I2,i$upper.I2)))}
b<-metadat::dat.bcg
out<-c(dl("OR",d$ev.trt,d$n.trt,d$ev.ctrl,d$n.ctrl),dl("RR",c(80,10,150,30),c(100,100,200,400),c(60,30,190,20),c(100,100,200,40)),dl("OR",b$tpos,b$tpos+b$tneg,b$cpos,b$cpos+b$cneg),dl("RR",b$tpos,b$tpos+b$tneg,b$cpos,b$cpos+b$cneg))
D<-cbind(c(5,3,8,2),c(9,8,12,7),c(100,80,150,60),c(100,85,150,62)); m<-rma.mh(measure="IRR",x1i=D[,2],t1i=D[,4],x2i=D[,1],t2i=D[,3])
cat(sprintf('{"r":"%s","metafor":"%s","meta":"%s","dl":[%s],"irr":{"x1":%s,"t1":%s,"x2":%s,"t2":%s,"mu":%s,"lo":%s,"hi":%s}}',R.version.string,packageVersion("metafor"),packageVersion("meta"),paste(out,collapse=","),J(D[,2]),J(D[,4]),J(D[,1]),J(D[,3]),J(m$beta),J(m$ci.lb),J(m$ci.ub)),file="rbug-refpkg-reference.json")
