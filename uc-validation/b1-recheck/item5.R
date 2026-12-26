source("common.R")
library(metadat)
cat("R", as.character(getRversion()), "metafor", as.character(packageVersion("metafor")), "\n")
cat("\n=== ITEM 5: proportions, vaccinated arm, logit, PM ===\n")
d <- escalc(measure="PLO", xi=ai, ni=n1i)   # events/total in vaccinated arm (page's tpos / tpos+tneg)
ctl <- list(tol=1e-12, maxiter=10000)
for (me in c("PM")) {
 for (tst in c("z","knha")) {
  r <- rma(d$yi, d$vi, method=me, test=tst, control=ctl)
  mu <- as.numeric(r$b); se <- r$se; t2 <- r$tau2
  cat(sprintf("\n-- %s test=%s: mu %.8f se %.8f tau2 %.8f QE %.6f I2(model) %.5f\n", me, tst, mu, se, t2, r$QE, r$I2))
  cat("pooled p  ", sprintf("%.6f", plogis(mu)), "  CI(", tst, "):", sprintf("%.6f %.6f", plogis(r$ci.lb), plogis(r$ci.ub)), "\n")
  s <- sqrt(t2+se^2)
  for (nm in c("normal","t(k-1)","t(k-2)")) { q <- switch(nm, normal=qnorm(.975), "t(k-1)"=qt(.975,r$k-1), "t(k-2)"=qt(.975,r$k-2)); cat(sprintf("PI %-7s q=%.5f  %.6f to %.6f  (%.3f%% to %.3f%%)\n", nm, q, plogis(mu-q*s), plogis(mu+q*s), 100*plogis(mu-q*s), 100*plogis(mu+q*s))) }
 }
}
r <- rma(d$yi, d$vi, method="PM", control=ctl)
cat("\nQ-based I2 = ", 100*(r$QE-(r$k-1))/r$QE, "\n")
cat("metafor predict() default:\n"); print(predict(r, transf=plogis))
r2 <- rma(d$yi, d$vi, method="PM", test="knha", control=ctl); cat("predict with knha:\n"); print(predict(r2, transf=plogis))
cat("\nPAGE JSON export: pooled 0.007467982177531846 CI 0.0038376073991586456 0.014482759544355742 PI 0.0005028565634437737 0.10114503114962828 mu -4.889634432646667 SE 0.3415505399256094 tau2 1.4247475853019607\n")
# which q reproduces page PI?
mu0 <- -4.889634432646667; se0 <- 0.3415505399256094; t20 <- 1.4247475853019607
qs <- (qlogis(0.10114503114962828)-mu0)/sqrt(t20+se0^2); cat("implied PI quantile from page upper bound:", qs, " qt(.975,11)=", qt(.975,11), " qt(.975,12)=", qt(.975,12), " qt(.975,10)=", qt(.975,10), "\n")
qs2 <- (mu0-qlogis(0.0005028565634437737))/sqrt(t20+se0^2); cat("implied from lower bound:", qs2, "\n")
for (k in 8:14) cat("df", k, "qt", qt(.975,k), "\n")
