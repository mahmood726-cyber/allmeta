# Default R numeric expression evaluation accepts overflow as Inf.
x <- eval(parse(text="1e999"))
stopifnot(is.infinite(x))
cat("R_DEFAULT_LITERAL=Inf\n")
