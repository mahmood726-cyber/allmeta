## MBNMAtime 0.2.6 on JAGS 5.0.3 (pc2, 22 Dec 2026). Reference fixture for a future time-course NMA page; no page exists yet.
suppressMessages({library(MBNMAtime);library(jsonlite);library(coda)})
stopifnot(as.character(packageVersion("MBNMAtime"))=="0.2.6")
net <- mb.network(osteopain)
fit <- mb.run(net, fun=tpoly(degree=1, pool.1="rel", method.1="common"), n.iter=20000, n.burnin=5000, n.chains=3, jags.seed=36, pD=FALSE)
s <- fit$BUGSoutput$summary
keep <- grep("^d\\.1\\[|^sd$|^deviance$", rownames(s)); keep <- keep[s[keep,"sd"]>0]
out <- list(meta=list(MBNMAtime=as.character(packageVersion("MBNMAtime")),rjags=as.character(packageVersion("rjags")),R=R.version.string,seed=36,
   model="tpoly(degree=1, pool.1='rel', method.1='common'), osteopain, 3 chains, 20000 iter, 5000 burn-in"),
   treatments=net$treatments, n_studies=length(unique(net$data.ab$studyID)),
   params=lapply(setNames(rownames(s)[keep],rownames(s)[keep]), function(p) as.list(s[p, c("mean","sd","2.5%","50%","97.5%","Rhat","n.eff")])),
   max_rhat=max(s[keep,"Rhat"]), min_neff=min(s[keep,"n.eff"]))
write_json(out,"mbnmatime_ref.json",digits=10,auto_unbox=TRUE); cat("max Rhat",out$max_rhat,"min n.eff",out$min_neff,"\n")
