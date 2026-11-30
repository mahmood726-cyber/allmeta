# Synthetic CSV probe of the default R import step, not an MBNMAdose fit.
csv <- "study,treatment,dose,effect,se\nS1,A,1,0.2,0.1\nS2,A,10mg,0.4,0.1"
x <- read.csv(text=csv)
cat("R version:", R.version.string, "\n")
cat("Default read.csv rows:", nrow(x), "\n")
cat("Default read.csv dose class:", class(x$dose), "\n")
cat("Default read.csv second dose:", x$dose[2], "\n")
cat("MBNMAdose installed:", length(find.package("MBNMAdose", quiet=TRUE)) > 0L, "\n")
stopifnot(nrow(x)==2L, is.character(x$dose), x$dose[2]=="10mg")
