# install.R "pkg pkg@version ..."  — CRAN binaries from the runner's repository; pkg@x.y.z installs that exact release from the archive.
args <- strsplit(commandArgs(trailingOnly = TRUE)[1], " ")[[1]]
plain <- args[!grepl("@", args)]; pinned <- args[grepl("@", args)]
if (length(plain)) install.packages(plain)
if (length(pinned)) {
  install.packages("remotes")
  for (x in pinned) { nv <- strsplit(x, "@")[[1]]; remotes::install_version(nv[1], version = nv[2], upgrade = "never", repos = "https://cloud.r-project.org", type = "source") }
}
names <- sub("@.*", "", args)
miss <- names[!sapply(names, requireNamespace, quietly = TRUE)]
if (length(miss)) stop("not installed: ", paste(miss, collapse = ", "))
for (p in names) cat(p, as.character(packageVersion(p)), "\n")
