# B4 transportability page vs metafor package path: rma(method="PM", mods=~x) + predict(newmods) (Knapp-Hartung when its scale factor >= 1, else t, k-2 df)
suppressMessages({library(metafor); library(jsonlite)})
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
pg <- fromJSON("transportability_page.json"); r <- pg$r
m <- as.data.frame(pg$rows); names(m) <- c("yi","sei","x")
S <- max(abs(m$yi), m$sei)   # PM iteration is scale-sensitive; run unit-free then scale back (as the page's own R check does)
f0 <- rma(yi/S, sei=sei/S, mods=~x, data=m, method="PM", test="knha", control=list(tol=1e-12, maxiter=1000))
s2w <- f0$s2w; cat("metafor s2w =", s2w, " (>= 1: knha; < 1: floor -> t)\n")
f <- rma(yi/S, sei=sei/S, mods=~x, data=m, method="PM", test=if (s2w >= 1) "knha" else "t", control=list(tol=1e-12, maxiter=1000))
tau2 <- f$tau2*S^2
w <- 1/(m$sei^2+tau2); xbar <- sum(w*m$x)/sum(w)
pt_ <- function(x) { p <- predict(f, newmods=x); c(est=p$pred*S, se=p$se*S, lo=p$ci.lb*S, hi=p$ci.ub*S) }
tr <- pt_(31); at <- pt_(xbar)
sl <- c(est=coef(f)[2]*S/S, se=f$se[2]*S/S, p=f$pval[2])  # slope per unit x: yi/S scaled by S, so slope*S
res <- data.frame(quantity=c("transported effect","transported SE","transported CI lower","transported CI upper",
  "trials' mean modifier","effect at mean","effect at mean CI lower","effect at mean CI upper","slope","slope SE","slope p","tau2"),
  page=c(r$transported$est,r$transported$se,r$transported$ciLo,r$transported$ciHi,r$trialMean,r$atTrialMean$est,r$atTrialMean$ciLo,r$atTrialMean$ciHi,
         r$slope$est,r$slope$se,r$slope$p,r$tau2),
  R=c(tr[["est"]],tr[["se"]],tr[["lo"]],tr[["hi"]],xbar,at[["est"]],at[["lo"]],at[["hi"]],unname(coef(f)[2])*S,unname(f$se[2])*S,f$pval[2],tau2))
res$absdiff <- abs(res$page-res$R); res$ok <- res$absdiff <= 1e-8*pmax(1,abs(res$R))
print(res, digits=12, row.names=FALSE); cat(sprintf("AGREE %d/%d (tolerance 1e-8 relative to max(1,|R|))\n", sum(res$ok), nrow(res)))
