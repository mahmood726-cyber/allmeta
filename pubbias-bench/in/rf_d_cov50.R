# rf lane: 3PSM coverage simulation (selmodel type="stepfun", steps=.025), metafor 5.2-1 on pc2
library(metafor)
K <- 50; R <- 1000
cat("metafor", as.character(packageVersion("metafor")), " k =", K, " reps =", R, "\n")
gen <- function(k, mu, tau2, d) { y <- v <- numeric(0); while (length(y) < k) { n <- 2*k; vi <- runif(n, .01, .2); yi <- rnorm(n, mu, sqrt(vi+tau2)); keep <- yi/sqrt(vi) > qnorm(.975) | runif(n) < d; y <- c(y, yi[keep]); v <- c(v, vi[keep]) }; list(yi=y[1:k], vi=v[1:k]) }
scen <- list(c(mu=.2, tau2=.03, d=.3), c(mu=0, tau2=.03, d=.3), c(mu=.2, tau2=0, d=.3), c(mu=.2, tau2=.03, d=1))
set.seed(20261224 + K)
for (sc in scen) { t0 <- proc.time()[3]
  out <- matrix(NA, R, 12); colnames(out) <- c("b","se","lb","ub","tau2","tlb","tub","delta","dlb","dub","err","warnb")
  for (i in 1:R) { dd <- gen(K, sc["mu"], sc["tau2"], sc["d"]); wb <- 0
    s <- withCallingHandlers(tryCatch(selmodel(rma(dd$yi, dd$vi, method="ML"), type="stepfun", steps=.025), error=function(e) NULL), warning=function(w) { if (grepl("bound|Hessian", conditionMessage(w))) wb <<- 1; invokeRestart("muffleWarning") })
    if (is.null(s)) { out[i,"err"] <- 1; next }
    out[i,] <- c(s$beta[1], s$se[1], s$ci.lb[1], s$ci.ub[1], s$tau2, s$ci.lb.tau2, s$ci.ub.tau2, s$delta[2], s$ci.lb.delta[2], s$ci.ub.delta[2], 0, wb) }
  ok <- which(out[,"err"]==0); nase <- sum(is.na(out[ok,"se"])); okb <- ok[!is.na(out[ok,"se"])]
  covb <- mean(out[okb,"lb"] <= sc["mu"] & out[okb,"ub"] >= sc["mu"]); covb_all <- sum(out[okb,"lb"] <= sc["mu"] & out[okb,"ub"] >= sc["mu"])/R
  okd <- ok[!is.na(out[ok,"dlb"])]; covd <- mean(out[okd,"dlb"] <= sc["d"] & out[okd,"dub"] >= sc["d"])
  okt <- ok[!is.na(out[ok,"tub"])]; covt <- mean(out[okt,"tlb"] <= sc["tau2"] & out[okt,"tub"] >= sc["tau2"])
  cat(sprintf("mu=%.2f tau2=%.2f delta=%.2f k=%d: errors %d, SE(b) NA %d, bound/Hessian warnings %d | Wald 95%% CI coverage for mu: %.3f (MC se %.3f; counting NA-SE fits as misses: %.3f) | mean b %.4f median b %.4f, sd(b) %.4f, mean se %.4f | delta Wald CI cov %.3f (n=%d) median delta %.3f | tau2 Wald CI cov %.3f (n=%d) | %.0fs\n",
     sc["mu"], sc["tau2"], sc["d"], K, sum(out[,"err"]==1, na.rm=TRUE), nase, sum(out[ok,"warnb"]), covb, sqrt(covb*(1-covb)/length(okb)), covb_all, mean(out[ok,"b"]), median(out[ok,"b"]), sd(out[ok,"b"]), mean(out[okb,"se"]), covd, length(okd), median(out[ok,"delta"]), covt, length(okt), proc.time()[3]-t0)) }
cat("DONE\n")
