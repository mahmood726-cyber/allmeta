cat(R.version.string, "\n")
print(.libPaths())
cat("smaa available:", requireNamespace("smaa", quietly=TRUE), "\n")
if(requireNamespace("smaa", quietly=TRUE)) { print(packageVersion("smaa")); print(smaa::smaa.ranks); print(smaa::smaa.ra) }
