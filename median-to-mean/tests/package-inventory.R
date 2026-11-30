for (p in c("metaBLUE", "estmeansd", "metamedian")) {
 cat(p, requireNamespace(p, quietly=TRUE), "\n")
 if (requireNamespace(p, quietly=TRUE)) cat(as.character(packageVersion(p)), "\n")
}
