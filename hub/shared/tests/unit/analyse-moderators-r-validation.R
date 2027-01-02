# Frozen references from real metafor, not JavaScript. Run from any directory:
# Rscript --vanilla analyse-moderators-r-validation.R output.json
# BCG: metadat::dat.bcg, RR and absolute latitude; groups <30 / >=30 degrees.
# Hackshaw: metadat::dat.hackshaw1998, supplied log OR/variance, publication year/design.
# Edge cases are explicitly altered/subset versions of those source data.
# Q-between convention: separate REML fits, inverse *normal-theory* variance
# weighted dispersion of group means, chi-square(groups-1). Not a common-tau2
# categorical moderator omnibus test. Singleton groups are refused by the UI.
suppressPackageStartupMessages(library(metafor))
suppressPackageStartupMessages(library(jsonlite))
ctl <- list(threshold=1e-10, maxiter=10000)
fit <- function(y,v,x) {
  keep <- is.finite(x); y <- y[keep]; v <- v[keep]; x <- x[keep]
  if (length(y)<3) return(list(ok=FALSE, reason="at least 3"))
  if (length(unique(x))<2) return(list(ok=FALSE, reason="constant"))
  if (qr(cbind(1,x))$rank<2) return(list(ok=FALSE, reason="collinear"))
  r <- rma(y,v,mods=~x,method="REML",test="knha",control=ctl)
  r0 <- rma(y,v,method="REML",control=ctl)
  list(ok=TRUE,k=r$k,slope=unname(coef(r)[2]),se=r$se[2],t=r$zval[2],p=r$pval[2],
       ciLo=r$ci.lb[2],ciHi=r$ci.ub[2],intercept=unname(coef(r)[1]),seIntercept=r$se[1],
       tau2=r$tau2,tau2None=r0$tau2,R2=r$R2,QE=r$QE,QEp=r$QEp,QM=r$QM,df=r$k-2)
}
subgroups <- function(y,v,g) {
  keep <- !is.na(g) & nzchar(g); y <- y[keep]; v <- v[keep]; g <- g[keep]
  if(length(y)<3 || length(unique(g))<2 || any(table(g)<2)) return(list(ok=FALSE))
  groups <- lapply(unique(g),function(n) {
    i <- g==n; r <- rma(y[i],v[i],method="REML",test="knha",control=ctl)
    z <- rma(y[i],v[i],method="REML",test="z",control=ctl)
    list(name=n,k=sum(i),mu=unname(coef(r)[1]),ciLo=r$ci.lb,ciHi=r$ci.ub,
         tau2=r$tau2,I2=r$I2,seZ=z$se)
  })
  b <- vapply(groups,function(a)a$mu,0.0); w <- 1/vapply(groups,function(a)a$seZ,0.0)^2
  q <- sum(w*(b-sum(w*b)/sum(w))^2); df <- length(groups)-1
  list(ok=TRUE,groups=groups,Qb=q,df=df,p=pchisq(q,df,lower.tail=FALSE))
}
case <- function(id,d,x,g,source) list(id=id,source=source,yi=as.numeric(d$yi),vi=as.numeric(d$vi),
  x=x,group=g,reg=fit(d$yi,d$vi,x),sub=subgroups(d$yi,d$vi,g))
b <- escalc(measure="RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg)
h <- dat.hackshaw1998
cases <- list(case("bcg",b,b$ablat,ifelse(b$ablat<30,"low","high"),"metadat::dat.bcg"),
  case("hackshaw",h,h$year,h$design,"metadat::dat.hackshaw1998"),
  case("missing",b,replace(b$ablat,c(2,5),NA),replace(b$alloc,c(2,5),NA),"dat.bcg; rows 2,5 moderator missing"),
  case("three",h[1:3,],h$year[1:3],c("one","two","two"),"dat.hackshaw1998 rows 1:3; artificial singleton grouping"),
  case("two",h[1:2,],h$year[1:2],c("one","two"),"dat.hackshaw1998 rows 1:2"),
  case("constant",b,rep(1,nrow(b)),rep("one",nrow(b)),"dat.bcg; constant artificial moderator"),
  case("collinear",b,1e12+b$ablat,b$alloc,"dat.bcg; latitude shifted by 1e12, numerically rank deficient"),
  case("singleton",b,b$ablat,c("single",rep("other",nrow(b)-1)),"dat.bcg; artificial singleton grouping"))
# Synthetic numerical regression fixture, not study evidence. Subtracting a
# known affine trend leaves residual REML unchanged and avoids cancellation in
# metafor on the raw million-unit outcomes.
trend_x <- 1:5
trend_y <- c(1000000.2,1999999.7,3000000.4,3999999.6,5000000.1)
trend_v <- rep(.01,5)
trend_fit <- rma(trend_y-1e6*trend_x,trend_v,mods=~trend_x,method="REML",control=ctl)
out <- list(reference=list(R=R.version.string,metafor=as.character(packageVersion("metafor")),
  metadat=as.character(packageVersion("metadat")),convention="Separate REML tau2; normal-theory inverse-variance Q-between; KH group intervals"),
  bcgRows=unname(as.matrix(cbind(b$tpos,b$tpos+b$tneg,b$cpos,b$cpos+b$cneg,b$ablat))),cases=cases,
  largeTrend=list(source="Synthetic numerical fixture; metafor on yi - 1e6*x (REML affine invariance)",
    x=trend_x,yi=trend_y,vi=trend_v,tau2=trend_fit$tau2))
writeLines(toJSON(out,auto_unbox=TRUE,digits=16,na="null",pretty=TRUE),commandArgs(TRUE)[1],useBytes=TRUE)
