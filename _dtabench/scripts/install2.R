.libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths()))
options(repos=c(CRAN="https://cloud.r-project.org"))
for (p in c("HSROC","dtametasa")) try(install.packages(p, lib="F:/claude-temp/dtabench/rlib", type="source"))
pk <- c("mada","bamdit","diagmeta","metafor","HSROC","lme4","rjags","R2jags","mvmeta","mvtnorm","altmeta","dtametasa","CopulaREMADA","meta","metadat","numDeriv","INLA","meta4diag")
ap <- available.packages(repos="https://cloud.r-project.org", type="source")
sink("repo/_dtabench/results/sessionInfo.txt")
cat("pkg\tinstalled\tcran_source_latest\tis_newest\n")
for (p in pk) { v <- tryCatch(as.character(packageVersion(p)), error=function(e) NA); l <- if (p %in% rownames(ap)) ap[p,"Version"] else NA
 cat(p,"\t",v,"\t",l,"\t",identical(v,l),"\n") }
cat("\n"); print(sessionInfo())
sink()
