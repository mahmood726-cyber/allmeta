suppressMessages({library(metafor); library(meta)}); options(digits=15)
sets <- list()
sets$bcg <- escalc(measure="RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg)
sets$hackshaw <- {d<-dat.hackshaw1998; data.frame(yi=d$yi,vi=d$vi)}
d <- dat.normand1999; sets$normand <- escalc(measure="SMD",m1i=m1i,sd1i=sd1i,n1i=n1i,m2i=m2i,sd2i=sd2i,n2i=n2i,data=d)
sets$raudenbush <- data.frame(yi=dat.raudenbush1985$yi, vi=dat.raudenbush1985$vi)
sets$bangert <- data.frame(yi=dat.bangertdrowns2004$yi, vi=dat.bangertdrowns2004$vi)
sets$bcg5 <- sets$bcg[1:5,]; sets$bcg3 <- sets$bcg[1:3,]; sets$rau8 <- sets$raudenbush[1:8,]
cat("{\n")
first <- TRUE
for (nm in names(sets)) {
  s <- sets[[nm]]; s <- s[!is.na(s$yi)&!is.na(s$vi),]; k <- nrow(s)
  for (m in c("DL","REML")) {
    r <- rma(yi,vi,data=s,method=m)
    ptt <- predict(rma(yi,vi,data=s,method=m,test="t"))
    g <- function(mp,hk=FALSE) { if (hk) metagen(yi,sqrt(vi),data=s,sm="SMD",method.tau=m,prediction=TRUE,common=FALSE,method.random.ci="HK",method.predict=mp) else metagen(yi,sqrt(vi),data=s,sm="SMD",method.tau=m,prediction=TRUE,common=FALSE,method.predict=mp) }
    hts <- g("HTS"); v <- g("V")
    hk <- if (m=="DL") g("HK-PR",TRUE) else NULL
    f <- function(x) sprintf("%.15g",x)
    cat(ifelse(first,"","},\n"), sprintf('"%s_%s": {"k":%d,"yi":[%s],"vi":[%s],"beta":%s,"se":%s,"tau2":%s,"metaforT":[%s,%s],"htsDf":%d,"hts":[%s,%s],"vDf":%d,"v":[%s,%s]',
      nm,m,k,paste(sprintf("%.17g",s$yi),collapse=","),paste(sprintf("%.17g",s$vi),collapse=","),f(r$beta[1]),f(r$se),f(r$tau2),f(ptt$pi.lb),f(ptt$pi.ub),
      as.integer(hts$df.predict),f(hts$lower.predict),f(hts$upper.predict),as.integer(v$df.predict),f(v$lower.predict),f(v$upper.predict)),sep="")
    if (!is.null(hk)) cat(sprintf(',"hkprDf":%d,"hkpr":[%s,%s]',as.integer(hk$df.predict),f(hk$lower.predict),f(hk$upper.predict)),sep="")
    first <- FALSE
  }
}
cat("}\n}\n")
