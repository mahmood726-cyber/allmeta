# R side: leave-one-out limit meta-analysis: metagen DL + metasens::limitmeta(method.adjust = "beta0"), each study dropped.
suppressMessages({library(meta); library(metasens)})
cat(R.version.string, "| meta", as.character(packageVersion("meta")), "| metasens", as.character(packageVersion("metasens")), "\n")
d <- read.csv("hackshaw1998.csv"); out <- NULL
fit <- function(dd) { m <- metagen(dd$yi, dd$sei, method.tau = "DL", method.random.ci = "classic", method.tau.ci = ""); l <- limitmeta(m, method.adjust = "beta0")
  c(limit_est = l$TE.adjust, limit_se = l$seTE.adjust, ci_low = l$lower.adjust, ci_high = l$upper.adjust, re_est = m$TE.random, tau2 = m$tau2) }
for (drop in c(0, seq_len(nrow(d)))) { r <- fit(if (drop == 0) d else d[-drop, ]); out <- rbind(out, data.frame(drop = drop, t(r))) }
print(head(out, 4), digits = 10); write.csv(out, "10_limit_loo_R.csv", row.names = FALSE)
