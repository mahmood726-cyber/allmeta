.libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths()))
options(repos=c(CRAN="https://cloud.r-project.org"), Ncpus=4)
pk <- c("mada","bamdit","diagmeta","metafor","HSROC","lme4","rjags","R2jags","mvmeta","mvtnorm","altmeta","dtametasa","CopulaREMADA","meta","metadat","numDeriv")
for (p in pk) { r <- try(install.packages(p, lib="F:/claude-temp/dtabench/rlib", type="binary")); if (!requireNamespace(p, quietly=TRUE)) cat("MISSING", p, "\n") }
cat("---- INLA attempt\n")
try(install.packages("INLA", lib="F:/claude-temp/dtabench/rlib", repos=c(getOption("repos"), INLA="https://inla.r-inla-download.org/R/stable"), dep=TRUE))
try(install.packages("meta4diag", lib="F:/claude-temp/dtabench/rlib"))
