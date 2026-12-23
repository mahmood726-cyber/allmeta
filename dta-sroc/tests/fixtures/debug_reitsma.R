## Fixture directory = the directory of this script (works from any cwd and any checkout location).
fixture_dir <- local({
  a <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(a)) dirname(normalizePath(sub("^--file=", "", a[1]), winslash = "/")) else getwd()
})
suppressPackageStartupMessages(library(mada))
d <- read.csv(file.path(fixture_dir, "sroc-tiny.csv"))
r <- reitsma(d)
cat("coefficients:\n")
print(r$coefficients)
cat("Psi matrix:\n")
print(r$Psi)
cat("convergence:", r$optim$convergence, "\n")
