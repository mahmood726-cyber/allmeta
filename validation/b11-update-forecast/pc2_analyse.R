t <- readRDS("refit.rds"); t$z <- t$diff / t$mcse
cat("cells", nrow(t), " reps/cell", unique(t$R), " total refit reps", sum(t$nused), " failed reps", sum(t$nfail), " cells with retries", sum(t$nretry>0), "\n")
cat("max |p_R - p_page|:", max(t$maxdp), "\n  replicates where metafor's significance indicator differs from the page's (own re-pool):", sum(t$nI_disagree), "of", sum(t$nused), "\n")
for (tr in unique(t$truth)) for (e in unique(t$est[t$truth==tr])) { s <- t[t$truth==tr & t$est==e,]
  cat(sprintf("%-9s %-6s cells %3d  max|diff| %.4f  mean diff %+.4f  max|z| %.2f  cells |z|>3: %d  |z|>2: %d  mean MCSE %.4f | page-own diff max %.4f\n", tr, e, nrow(s), max(abs(s$diff)), mean(s$diff), max(abs(s$z)), sum(abs(s$z)>3), sum(abs(s$z)>2), mean(s$mcse), max(abs(s$diffPage - s$diff)))) }
print(t[abs(t$z)>2.5, c("truth","k","tau2","mult","est","diff","mcse","z")], row.names=FALSE)
# agreement of metafor-refit estimate with page's own refit estimate of the frequency
cat("max |mean(I_R) - mean(I_page)|:", max(abs((t$diff + t$meanP_R) - (t$diffPage + t$meanP_R))), "\n")
