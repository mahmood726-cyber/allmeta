# Default EValue result is a numeric matrix, not an input/interpretation export bundle.
stopifnot(requireNamespace("EValue", quietly=TRUE))
cat("R", as.character(getRversion()), "EValue", as.character(packageVersion("EValue")), "\n")
x <- EValue::evalues.RR(2, lo=1.5, hi=2.7)
print(x)
str(x)
stopifnot(is.matrix(x), is.numeric(x),
          !any(c("inputs", "interpretation", "build") %in% names(attributes(x))))
cat("PASS: default RR result lacks the portable input/interpretation/build bundle.\n")
