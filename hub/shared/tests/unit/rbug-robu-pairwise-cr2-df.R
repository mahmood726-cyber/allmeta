# Reference for the Pairwise Pro "CR2 Robust Inference" card: clubSandwich coef_test(CR2, Satterthwaite)
# on metafor rma.uni fits. Run with robumeta-register loader (clubSandwich 0.7.1, metafor).
# Prints one line per case: name, model, tau2, estimate, CR2 SE, Satterthwaite df, p.
suppressPackageStartupMessages({library(metafor); library(clubSandwich)})
sets <- list(
 bcg=list(y=c(-0.8893,-1.5854,-1.3481,-1.4416,-0.2175,-0.7861,-1.6209,0.012,-0.4694,-1.3713,-0.3394,0.4459,-0.0173),
          v=c(0.3256,0.1946,0.4154,0.02,0.0512,0.0069,0.223,0.004,0.0564,0.073,0.0124,0.5325,0.0714), cl=1:13),
 k5=list(y=c(0.1,0.3,0.35,0.65,0.45), v=c(0.03,0.03,0.05,0.01,0.05), cl=1:5),
 k3=list(y=c(0.2,0.5,-0.1), v=c(0.04,0.01,0.09), cl=1:3),
 clustered=list(y=c(0.1,0.3,0.35,0.65,0.45,0.2,0.5,-0.1,0.33), v=c(0.03,0.03,0.05,0.01,0.05,0.04,0.01,0.09,0.02), cl=c(1,1,2,2,2,3,4,4,5)))
for (n in names(sets)) { d <- data.frame(y=sets[[n]]$y, v=sets[[n]]$v, cl=sets[[n]]$cl)
  for (meth in c("FE","REML")) { if (n == "clustered" && meth == "REML") next
    m <- rma(y, v, data=d, method=meth, control=list(stepadj=0.5, maxiter=1000, threshold=1e-12)); ct <- coef_test(m, vcov="CR2", cluster=d$cl)
    cat(sprintf("%s %s %.15g %.15g %.15g %.15g %.15g\n", n, meth, m$tau2, coef(m), ct$SE, ct$df_Satt, ct$p_Satt)) } }
