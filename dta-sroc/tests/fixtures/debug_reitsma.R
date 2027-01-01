## Directory of this script (Rscript --file=, or source()d); fixtures are read/written here, not at a fixed checkout path.
.fixture_dir <- local({
  a <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  f <- if (length(a)) sub("^--file=", "", a[1]) else tryCatch(sys.frame(1)$ofile, error = function(e) NULL)
  if (is.null(f)) getwd() else dirname(normalizePath(f, winslash = "/"))
})
suppressPackageStartupMessages(library(mada))
d <- read.csv(file.path(.fixture_dir, "sroc-tiny.csv"))
r <- reitsma(d)
cat("coefficients:\n")
print(r$coefficients)
cat("Psi matrix:\n")
print(r$Psi)
cat("convergence:", r$optim$convergence, "\n")
