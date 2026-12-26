## Installs ASySD (GitHub camaradesuk/ASySD) into a private library C:/Users/mahmo/rlib_asysd, because the
## user library's rlang.dll is locked by a concurrent RoBMA run and ASySD's dependency chain needs rlang >= 1.3.0.
options(repos = c(CRAN = "https://cloud.r-project.org"), pkgType = "binary")
lib <- "C:/Users/mahmo/rlib_asysd"; .libPaths(c(lib, .libPaths()))
install.packages("rlang", lib = lib)
miss <- c("remotes","RecordLinkage","XML","synthesisr","utf8","parallelly","RefManageR","progressr","igraph","keys","shinythemes","glue","bibliometrix")
miss <- miss[!vapply(miss, requireNamespace, TRUE, quietly = TRUE)]; cat("missing:", miss, "\n")
if (length(miss)) install.packages(miss, lib = lib)
remotes::install_github("camaradesuk/ASySD", dependencies = FALSE, upgrade = "never", force = TRUE, lib = lib)
library(ASySD); cat("ASySD", as.character(packageVersion("ASySD")), "\n")
d <- packageDescription("ASySD"); print(d[c("RemoteSha","RemoteRef","Built")])
