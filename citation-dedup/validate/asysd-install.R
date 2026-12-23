lib <- "F:/claude-temp/h6/rlib"
.libPaths(c(lib, .libPaths()))
options(repos = c(CRAN = "https://cloud.r-project.org"), pkgType = "binary")
deps <- c("RecordLinkage","XML","synthesisr","progressr","keys","shinythemes","RefManageR","bibliometrix","osfr","gt","readr")
install.packages(deps, lib = lib, dependencies = c("Depends","Imports","LinkingTo"))
install.packages("F:/claude-temp/h6/asysd_src/ASySD", repos = NULL, type = "source", lib = lib, INSTALL_opts="--no-multiarch")
print(requireNamespace("ASySD", quietly=TRUE)); print(packageVersion("ASySD"))
