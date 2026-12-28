# Explicit setup only; never installs packages during a benchmark.
needed <- c("metafor", "meta", "jsonlite")
missing <- needed[!vapply(needed, requireNamespace, logical(1), quietly=TRUE)]
if (length(missing) && "--install" %in% commandArgs(TRUE)) {
  lib <- Sys.getenv("ROUND2_R_LIBRARY")
  dir.create(lib, recursive=TRUE, showWarnings=FALSE)
  .libPaths(c(lib, .libPaths()))
  install.packages(missing, lib=lib, repos="https://cloud.r-project.org")
}
stopifnot(all(vapply(needed, requireNamespace, logical(1), quietly=TRUE)))
cat(jsonlite::toJSON(list(R=R.version.string, metafor=as.character(packageVersion("metafor")),
  meta=as.character(packageVersion("meta"))), auto_unbox=TRUE))
