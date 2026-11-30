cat("R library paths:\n"); cat(.libPaths(), sep="\n")
cat("\nRoBMA available: ", requireNamespace("RoBMA", quietly=TRUE), "\n", sep="")
