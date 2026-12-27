# Three-level models of the worked examples (eq 23, 25). Set the folder below to the output folder of worked-examples.cjs.
library(metafor)
fit <- function(d, y, mods=NULL, lab) { d$es <- seq_len(nrow(d)); d$y <- d[[y]]
 m <- if (is.null(mods)) rma.mv(y, v, random=list(~1|study,~1|es), data=d, method="REML", test="t") else rma.mv(y, v, mods=mods, random=list(~1|study,~1|es), data=d, method="REML", test="t")
 cat(sprintf("%-46s k=%d studies=%d  %s\n", lab, m$k, m$s.nlevels[1], paste(sprintf("%s %.2f [%.2f, %.2f]", rownames(m$beta), m$beta, m$ci.lb, m$ci.ub), collapse="; "))) }
a <- read.csv("/host/lnm_dl/ex_almeida.csv"); a <- a[a$cat=="Condition",]
k <- read.csv("/host/lnm_dl/ex_kunc.csv"); k <- k[!k$cat %in% c("reptilia","mollusca","arthropoda"),]
for (nm in c("almeida","kunc")) { d <- if (nm=="almeida") a else k; d$nSE <- 1/sqrt(d$n0/2); d$nV <- 2/d$n0
 for (y in c("y","yp")) { L <- paste(nm, if (y=="y") "mean of draws" else "paper rule eq 12/13")
  fit(d,y,NULL,paste(L,"overall")); fit(d[d$N>=40,],y,NULL,paste(L,"N>=40")); fit(d,y,~nSE,paste(L,"Egger")); fit(d,y,~nV,paste(L,"1/n")) }
 fit(d[d$def==1,],"y",NULL,paste(nm,"mean, defined only")) }
