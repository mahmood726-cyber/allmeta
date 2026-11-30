# Fail closed: this is a comparator probe, not a fabricated package result.
stopifnot(requireNamespace("metaBLUE", quietly=TRUE))
cat("metaBLUE", as.character(packageVersion("metaBLUE")), "\n")
x <- c(2.1, 4.8, 4.8, 6.1, 9.9)
for (f in c("Luo.mean", "Wan.std")) {
  result <- getExportedValue("metaBLUE", f)(x, 50, "S3")
  cat(f, "default return:\n"); print(result)
  stopifnot(!any(c("diagnostics", "enteredInputs", "checksum") %in% names(result)))
}
