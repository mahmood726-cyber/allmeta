suppressPackageStartupMessages({library(metafor); library(MAd)}); cat("MAd", as.character(packageVersion("MAd")), "metafor", as.character(packageVersion("metafor")), "\n")
v <- c(.02,.03,.025,.04,.015,.05); dev <- c(.30,.45,.2,.31,.38,.15)-.3
for (cc in c(1.3,1.45,1.55,2.5)) { hm <- data.frame(g=.3+cc*dev, v=v); o <- omni(g, v, data=hm); f <- rma(g, v, data=hm, method="DL"); fe <- rma(g, v, data=hm, method="FE")
cat("g:", round(hm$g,4), "\n   omni random: est", o$estimate, "se", o$se, "ci", o$ci.l, o$ci.u, "p", o$p, "Q", o$Q, "df", o$df.Q, "\n   metafor DL : est", f$b, "se", f$se, "ci", f$ci.lb, f$ci.ub, "p", f$pval, "tau2", f$tau2, "  FE se", fe$se, "\n") }
