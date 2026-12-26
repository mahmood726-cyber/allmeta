# B5 validation in real R: IPDfromKM + survival + survRM2 on IPDfromKM::Radiationdata, vs the page engine's
# pseudo-IPD (shared/km-guyot-v1.js run in node, km_page_engine.cjs) and vs the numbers recorded in B5.md.
# Plus rmst-ma six-trial example vs metafor.
suppressMessages({library(IPDfromKM); library(survival); library(survRM2); library(metafor)})
cat(R.version.string, "| IPDfromKM", as.character(packageVersion("IPDfromKM")), "| survival", as.character(packageVersion("survival")),
    "| survRM2", as.character(packageVersion("survRM2")), "| metafor", as.character(packageVersion("metafor")), "\n")
res <- data.frame(claim=character(), pkg=character(), page=numeric(), R=numeric(), tol=numeric(), stringsAsFactors=FALSE)
cmp <- function(claim, pkg, page, r, tol) res[nrow(res)+1, ] <<- list(claim, pkg, page, as.numeric(r), tol)

rd <- Radiationdata
p1 <- preprocess(dat=rd$radio,     trisk=rd$trisk[1:6], nrisk=rd$nrisk.radio[1:6],     maxy=100)
p2 <- preprocess(dat=rd$radioplus, trisk=rd$trisk[1:6], nrisk=rd$nrisk.radioplus[1:6], maxy=100)
i1 <- getIPD(p1, armID=1)$IPD; i2 <- getIPD(p2, armID=2)$IPD
cat("R reconstructed N:", nrow(i1), nrow(i2), " events:", sum(i1$status), sum(i2$status), "\n")
g1 <- read.csv("ipd_arm1_page.csv"); g2 <- read.csv("ipd_arm2_page.csv")
# page engine pseudo-IPD vs R pseudo-IPD, row by row after sorting by time then status
srt <- function(x) x[order(x$time, -x$status), c("time","status")]
for (nm in c(1,2)) { a <- srt(if (nm==1) i1 else i2); b <- srt(if (nm==1) g1 else g2)
  cat(sprintf("arm %d: rows R %d page %d; max |time diff| %.3g; status mismatches %d\n", nm, nrow(a), nrow(b),
      max(abs(a$time-b$time)), sum(a$status!=b$status)))
  cmp(paste("arm",nm,"max |time diff| page vs IPDfromKM"),"IPDfromKM",0,max(abs(a$time-b$time)),1e-9) }
cmp("arm1 N","IPDfromKM",213,nrow(i1),0); cmp("arm1 events","IPDfromKM",134,sum(i1$status),0)
cmp("arm2 N","IPDfromKM",211,nrow(i2),0); cmp("arm2 events","IPDfromKM",110,sum(i2$status),0)
# medians and CIs (survfit); page: arm1 14.8 (11.7, 23.1); arm2 25.4 (15.6, NR)
s1 <- summary(survfit(Surv(time,status)~1, data=i1))$table; s2 <- summary(survfit(Surv(time,status)~1, data=i2))$table
print(s1); print(s2)
cmp("arm1 median","survival::survfit",14.8,s1["median"],0.05); cmp("arm1 median lcl","survival::survfit",11.7,s1["0.95LCL"],0.05)
cmp("arm1 median ucl","survival::survfit",23.1,s1["0.95UCL"],0.05)
cmp("arm2 median","survival::survfit",25.4,s2["median"],0.05); cmp("arm2 median lcl","survival::survfit",15.6,s2["0.95LCL"],0.05)
cat("arm2 median UCL in R:", s2["0.95UCL"], "(page: not reached)\n")
res[nrow(res)+1,] <- list("arm2 median ucl not reached (NA=1)","survival::survfit",1,as.numeric(is.na(s2["0.95UCL"])),0)
# also on the page's pseudo-IPD
t1 <- summary(survfit(Surv(time,status)~1, data=g1))$table; t2 <- summary(survfit(Surv(time,status)~1, data=g2))$table
cmp("arm1 median (survfit on page IPD)","survival::survfit",14.8,t1["median"],0.05); cmp("arm2 median (survfit on page IPD)","survival::survfit",25.4,t2["median"],0.05)
cmp("arm1 median lcl (page IPD)","survival::survfit",11.7,t1["0.95LCL"],0.05); cmp("arm1 median ucl (page IPD)","survival::survfit",23.1,t1["0.95UCL"],0.05)
cmp("arm2 median lcl (page IPD)","survival::survfit",15.6,t2["0.95LCL"],0.05)
# hazard ratio, two arm (arm2 vs arm1), on R's own IPD and on page IPD
mk <- function(a,b) rbind(data.frame(time=a$time,status=a$status,arm=0), data.frame(time=b$time,status=b$status,arm=1))
for (src in c("R IPD","page IPD")) {
  dat <- if (src=="R IPD") mk(i1,i2) else mk(g1,g2)
  cx <- coxph(Surv(time,status)~arm, data=dat); sc <- summary(cx); sd <- survdiff(Surv(time,status)~arm, data=dat)
  ci <- exp(confint(cx)); tag <- paste0(" (", src, ")")
  cmp(paste0("HR",tag),"survival::coxph",0.717,exp(coef(cx)),5e-4); cmp(paste0("HR lcl",tag),"coxph",0.557,ci[1],5e-4); cmp(paste0("HR ucl",tag),"coxph",0.923,ci[2],5e-4)
  cmp(paste0("log HR",tag),"coxph",-0.333,coef(cx),5e-4); cmp(paste0("SE log HR",tag),"coxph",0.129,sqrt(vcov(cx)[1,1]),5e-4)
  cmp(paste0("Wald p",tag),"coxph",0.0097,sc$coefficients[1,5],5e-5); cmp(paste0("score p",tag),"coxph",0.0094,sc$sctest["pvalue"],5e-5)
  cmp(paste0("logrank chisq",tag),"survival::survdiff",6.748,sd$chisq,5e-4); cmp(paste0("logrank p",tag),"survdiff",0.0094,1-pchisq(sd$chisq,1),5e-5)
  cmp(paste0("observed arm1",tag),"survdiff",134,sd$obs[1],0); cmp(paste0("observed arm2",tag),"survdiff",110,sd$obs[2],0)
  cmp(paste0("expected arm1",tag),"survdiff",113.8,sd$exp[1],0.05); cmp(paste0("expected arm2",tag),"survdiff",130.2,sd$exp[2],0.05)
}
# RMST: page-side numbers were computed by a bridge script (B5.md Extended Data) on the page CSVs.
page_rm <- list(`24`=c(d=1.899,se=0.839), `36`=c(d=3.298,se=1.369), `40`=c(d=3.822,se=1.548))
for (tau in c(24,36,40)) {
  for (src in c("page IPD","R IPD")) {
    dat <- if (src=="page IPD") mk(g1,g2) else mk(i1,i2)
    r <- rmst2(dat$time, dat$status, dat$arm, tau=tau); diff <- r$unadjusted.result[1,]
    cat(sprintf("tau %d (%s): arm0 RMST %.4f SE %.4f | arm1 RMST %.4f SE %.4f | diff %.4f SE %.4f p %.4f\n", tau, src,
      r$RMST.arm0$result["RMST","Est."], r$RMST.arm0$result["RMST","se"], r$RMST.arm1$result["RMST","Est."], r$RMST.arm1$result["RMST","se"], diff[1], (diff[3]-diff[1])/qnorm(.975), diff[4]))
    if (src=="page IPD") {
      cmp(sprintf("RMST diff tau=%d",tau),"survRM2::rmst2",page_rm[[as.character(tau)]]["d"],diff[1],5e-4)
      cmp(sprintf("RMST diff SE tau=%d",tau),"survRM2::rmst2",page_rm[[as.character(tau)]]["se"],(diff[3]-diff[1])/qnorm(.975),5e-4)
      if (tau==40) { cmp("arm1 RMST tau=40","survRM2::rmst2",20.539,r$RMST.arm0$result["RMST","Est."],5e-4); cmp("arm1 RMST SE tau=40","rmst2",1.096,r$RMST.arm0$result["RMST","se"],5e-4)
                     cmp("arm2 RMST tau=40","rmst2",24.361,r$RMST.arm1$result["RMST","Est."],5e-4); cmp("arm2 RMST SE tau=40","rmst2",1.094,r$RMST.arm1$result["RMST","se"],5e-4) }
    } }
}
# rmst-ma six-trial example (page values at full precision from B5.md; REML from rmst-ma-parity.spec comment)
y <- c(1.2,0.8,2.1,0.5,1.5,1.0); se <- c(0.40,0.50,0.60,0.45,1.5/ (1.5/0.55),0.30); se[5] <- 0.55; vi <- se^2
for (m in c("REML","FE","DL","PM")) {
  r <- rma(y, vi, method=m); k <- length(y)
  pi <- coef(r) + c(-1,1)*qt(.975,k-2)*sqrt(r$tau2 + r$se^2)   # page PI df is set below; both t_{k-1}, t_{k-2} printed
  pi1 <- coef(r) + c(-1,1)*qt(.975,k-1)*sqrt(r$tau2 + r$se^2)
  cat(sprintf("%s: est %.6f SE %.6f CI %.6f %.6f tau2 %.6f I2 %.2f | PI t_{k-1} %.4f %.4f | PI t_{k-2} %.4f %.4f\n", m, coef(r), r$se, r$ci.lb, r$ci.ub, r$tau2, r$I2, pi1[1], pi1[2], pi[1], pi[2]))
  pg <- list(REML=c(1.083,0.739,1.427,0.0000,0.631,1.535), FE=c(1.083,0.739,1.427,NA,NA,NA), DL=c(1.091,0.720,1.462,0.0238,0.464,1.719), PM=c(1.094,0.714,1.474,0.0330,0.411,1.777))[[m]]
  cmp(paste("rmst-ma",m,"pooled"),"metafor::rma",pg[1],coef(r),5e-4); cmp(paste("rmst-ma",m,"CI lb"),"metafor",pg[2],r$ci.lb,5e-4); cmp(paste("rmst-ma",m,"CI ub"),"metafor",pg[3],r$ci.ub,5e-4)
  if (!is.na(pg[4])) cmp(paste("rmst-ma",m,"tau2"),"metafor",pg[4],r$tau2,5e-5)
  if (!is.na(pg[5])) { cmp(paste("rmst-ma",m,"PI lb (t_{k-1})"),"manual t_{k-1}",pg[5],pi1[1],5e-4); cmp(paste("rmst-ma",m,"PI ub (t_{k-1})"),"manual t_{k-1}",pg[6],pi1[2],5e-4) }
  if (m=="FE") cmp("rmst-ma FE I2 (%)","metafor",10.9,rma(y,vi,method="REML")$I2*0+ {q<-sum((y-coef(r))^2/vi); max(0,(q-(k-1))/q*100)},5e-2)
  if (m=="PM") cmp("rmst-ma PM I2 (%)","metafor",14.4,r$I2,5e-2)
}
rr <- rma(y, vi, method="REML", control=list(threshold=1e-12))
cmp("rmst-ma REML pooled (full precision)","metafor",1.0830471800,coef(rr),1e-5); cmp("rmst-ma REML SE (full)","metafor",0.1757283474,rr$se,1e-5)
cmp("rmst-ma REML stored-comment pooled","metafor",1.08304945,coef(rr),1e-5)
res$diff <- abs(res$page-res$R); res$agree <- res$diff <= res$tol + 1e-12
print(res, digits=8, row.names=FALSE); cat("\nAGREE", sum(res$agree), "of", nrow(res), "\n")
write.csv(res, "b5_validate_table.csv", row.names=FALSE)
