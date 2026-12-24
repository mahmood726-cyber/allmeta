PRELUDE <- "# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists(\"/host/rh/load_cs.R\")) { source(\"/host/rh/load_cs.R\")
} else { suppressPackageStartupMessages({library(metafor); library(clubSandwich); library(robumeta); library(nlme)}); data(corrdat, package=\"robumeta\"); data(hierdat, package=\"robumeta\") }
options(width=220, digits=7)
sg <- function(x) format(signif(as.numeric(x),6))
"
if (file.exists("/host/scratch/rscripts/_prelude.R")) source("/host/scratch/rscripts/_prelude.R") else eval(parse(text=PRELUDE))
# Unit invariance of clubSandwich for meta-analytic working models. Variance components are FIXED at
# s^2 times the scale-1 estimate so that the model fit itself is exactly equivariant; any change in
# SE/s, df or p is then clubSandwich's.
dat <- metadat::dat.konstantopoulos2011
dat$x <- as.numeric(scale(dat$year))
cat("== rma.uni (random effects, tau2 fixed), cluster = district, moderator x ==\n")
f1 <- rma(yi, vi, mods=~x, data=dat); t2 <- f1$tau2
f2 <- rma.mv(yi, vi, mods=~x, random=~1|district/school, data=dat); s2 <- f2$sigma2
scales <- c(1,1e-1,1e-2,3e-3,1e-3,1e-4,1e-6,10,1e3,1e5,1e6,1e7,1e8)
res <- NULL
for (s in scales) for (ty in c("CR0","CR1","CR2","CR3")) {
  d <- dat; d$yi <- d$yi*s; d$vi <- d$vi*s^2
  a <- tryCatch({ f <- rma(yi, vi, mods=~x, data=d, tau2=t2*s^2)
    ct <- coef_test(f, vcov=ty, cluster=d$district, test=c("Satterthwaite","saddlepoint"))
    w <- Wald_test(f, constraints=constrain_zero(1:2), vcov=ty, cluster=d$district, test=c("HTZ","EDF","EDT"))
    c(ct$SE/s, ct$df_Satt, ct$p_saddle, w$Fstat, w$df_denom) }, error=function(e) rep(NA,12))
  b <- tryCatch({ f <- rma.mv(yi, vi, mods=~x, random=~1|district/school, data=d, sigma2=s2*s^2)
    ct <- coef_test(f, vcov=ty, test=c("Satterthwaite","saddlepoint"))
    w <- Wald_test(f, constraints=constrain_zero(1:2), vcov=ty, test=c("HTZ","EDF","EDT"))
    c(ct$SE/s, ct$df_Satt, ct$p_saddle, w$Fstat, w$df_denom) }, error=function(e) rep(NA,12))
  res <- rbind(res, data.frame(model=c("rma.uni","rma.mv"), s=s, type=ty, rbind(a,b)))
}
names(res)[4:15] <- c("SE0/s","SE1/s","df0","df1","psad0","psad1","F_HTZ","F_EDF","F_EDT","dfd_HTZ","dfd_EDF","dfd_EDT")
res[4:15] <- lapply(res[4:15], function(z) signif(z,6))
print(res[order(res$model,res$type,res$s),], row.names=FALSE)
