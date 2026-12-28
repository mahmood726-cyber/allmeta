# Owner-supplied regression input, not clinical research data.
# Offline: Rscript --vanilla nma-pro-v2/tests/fixtures/rr-covariance-cap.R [output.json]
# No output path means JSON on stdout (used by the optional live-R test).
suppressPackageStartupMessages({library(meta); library(netmeta); library(metafor); library(jsonlite)})
arms <- data.frame(
  study = c(rep("S1",3),rep("S2",2),rep("S3",2),rep("S4",2),rep("S5",3)),
  treatment = c("A","B","C","A","B","B","C","A","C","A","B","C"),
  events = c(0,50,40,10,20,25,20,12,22,0,30,22),
  n = c(37,64,61,40,40,50,50,50,50,60,60,60))

# meta::pairwise extends only0 to ALL arms of the affected study. For RR its
# default RR.Cochrane=FALSE adds incr to events and ONCE to n, not twice.
# rma.mv takes supplied y,V: it performs NO automatic continuity correction.
p <- pairwise(treat=treatment, event=events, n=n, studlab=study, data=arms,
              sm="RR", incr=0.5, method.incr="only0", RR.Cochrane=FALSE)
rows <- do.call(rbind,lapply(split(arms,arms$study), function(a) {
  inc <- if(any(a$events==0 | a$events==a$n)) 0.5 else 0
  a$risk <- (a$events+inc)/(a$n+inc)
  a$armV <- 1/(a$events+inc)-1/(a$n+inc)
  ij <- combn(seq_len(nrow(a)),2)
  do.call(rbind,lapply(seq_len(ncol(ij)),function(k) {
    i <- ij[1,k]; j <- ij[2,k]
    data.frame(name=a$study[i],treatment1=a$treatment[i],events1=a$events[i],n1=a$n[i],
               treatment2=a$treatment[j],events2=a$events[j],n2=a$n[j],
               yi=log(a$risk[i]/a$risk[j]),vi=a$armV[i]+a$armV[j])
  }))
}))
key <- function(s,a,b) paste(s,a,b,sep="|")
ord <- match(key(rows$name,rows$treatment1,rows$treatment2),key(p$studlab,p$treat1,p$treat2))
stopifnot(!anyNA(ord), max(abs(rows$yi-p$TE[ord]))<1e-12,
          max(abs(rows$vi-p$seTE[ord]^2))<1e-12)
V <- diag(rows$vi)
sgn <- function(i,t) as.numeric(rows$treatment1[i]==t)-as.numeric(rows$treatment2[i]==t)
for (s in unique(arms$study)) {
  a <- arms[arms$study==s,]; inc <- if(any(a$events==0 | a$events==a$n)) 0.5 else 0
  av <- setNames(1/(a$events+inc)-1/(a$n+inc),a$treatment)
  ix <- which(rows$name==s)
  for(i in ix) for(j in ix) V[i,j] <- sum(vapply(names(av),function(t) sgn(i,t)*sgn(j,t)*av[t],numeric(1)))
}
# Only k-1 independent contrasts: full all-pairs V is intentionally singular.
keep <- unlist(lapply(split(seq_len(nrow(rows)),rows$name),function(ix) {
  ref <- sort(unique(c(rows$treatment1[ix],rows$treatment2[ix])))[1]
  ix[rows$treatment1[ix]==ref | rows$treatment2[ix]==ref]
}),use.names=FALSE)
d <- rows[keep,]; X <- sapply(c("B","C"),function(t) as.numeric(d$treatment1==t)-as.numeric(d$treatment2==t))
d$comparison <- paste(d$treatment1,d$treatment2)
fit <- rma.mv(d$yi,V[keep,keep],mods=X,intercept=FALSE,
              random=~factor(comparison)|name,rho=0.5,method="REML",data=d,
              control=list(optimizer="optim",optmethod="BFGS",reltol=1e-12,maxit=1000))
# A log-variance optimizer approaches but never reaches zero. Explicitly compare
# the boundary likelihood, as the page does, instead of reporting optimizer dust.
rawTau2 <- fit$tau2
boundary <- rma.mv(d$yi,V[keep,keep],mods=X,intercept=FALSE,
                  random=~factor(comparison)|name,rho=0.5,tau2=0,method="REML",data=d)
boundaryGain <- as.numeric(logLik(boundary)-logLik(fit))
if(boundaryGain>=0) fit <- boundary
nm <- netmeta(p,reference.group="A",method.tau="REML",common=TRUE,random=TRUE)
summ <- function(f) list(tau2=unname(f$tau2),Q=unname(f$QE),
  TE=as.list(setNames(as.numeric(coef(f)),c("B","C"))),
  seTE=as.list(setNames(f$se,c("B","C"))),vcov=unname(vcov(f)))
ns <- list(tau2=nm$tau2,Q=nm$Q,df=nm$df.Q,
  TE=as.list(nm$TE.random[c("B","C"),"A"]),seTE=as.list(nm$seTE.random[c("B","C"),"A"]))
stopifnot(abs(fit$tau2)<1e-8, abs(nm$tau2)<1e-8,
          max(abs(coef(fit)-unlist(ns$TE)))<1e-6,abs(fit$QE-nm$Q)<1e-6)
# A separate explicit all-cells/RevMan convention, to prevent calling n+.5 n+1.
pc <- pairwise(treat=treatment,event=events,n=n,studlab=study,data=arms,
               sm="RR",incr=0.5,method.incr="only0",RR.Cochrane=TRUE)
nc <- netmeta(pc,reference.group="A",method.tau="REML")
input <- rows[,c("name","treatment1","events1","n1","treatment2","events2","n2")]
rownames(input) <- NULL
out <- list(source="Owner-supplied five-study covariance-cap regression; synthetic test data",
  versions=list(R=R.version.string,netmeta=as.character(packageVersion("netmeta")),
                meta=as.character(packageVersion("meta")),metafor=as.character(packageVersion("metafor"))),
  correction="only0, study-wide incr=0.5; RR.Cochrane=FALSE: events+incr, n+incr; rma.mv uses explicitly supplied y,V without correcting counts",
  input=input,yi=rows$yi,V=unname(V),keep=keep-1L,
  correlations=list(S1=V[1,2]/sqrt(V[1,1]*V[2,2]),S5=V[7,8]/sqrt(V[7,7]*V[8,8])),
  netmeta=ns,metafor=summ(fit),
  metaforBoundaryCheck=list(optimizer="optim/BFGS",unconstrainedTau2=rawTau2,logLikGainAtZero=boundaryGain),
  allCellsConvention=list(correction="RR.Cochrane=TRUE: events+0.5, non-events+0.5, n+1 in every arm of a zero-cell study",
    tau2=nc$tau2,Q=nc$Q,TE=as.list(nc$TE.random[c("B","C"),"A"])))
txt <- toJSON(out,auto_unbox=TRUE,digits=NA,pretty=TRUE)
args <- commandArgs(trailingOnly=TRUE)
if(length(args)) writeLines(txt,args[1],useBytes=TRUE) else cat(txt,"\n")
