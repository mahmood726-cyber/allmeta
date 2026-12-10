# Read-only preflight. No installation, alternate library, or network access.
cat("R:", R.version.string, "\n")
cat("R_LIBS:", Sys.getenv("R_LIBS"), "\n")
cat("Effective libraries:\n"); print(.libPaths())
expected <- c(metaBLUE="1.0.0", estmeansd="1.0.1")
ok <- TRUE
for (p in names(expected)) {
  found <- find.package(p, quiet=TRUE)
  if (!length(found)) {
    cat(p, "BLOCKED-ORACLE: package not found\n")
    ok <- FALSE
  } else {
    version <- as.character(packageVersion(p))
    loaded <- requireNamespace(p, quietly=TRUE)
    cat(p, "version:", version, "path:", found, "loadable:", loaded, "\n")
    if (version != expected[[p]] || !loaded) ok <- FALSE
  }
}
quit(status=if (ok) 0L else 2L)
