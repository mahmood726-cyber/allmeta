# Local comparator: named refusal diagnostics, not posterior accuracy.
library(bayesmeta)
cat("bayesmeta", as.character(packageVersion("bayesmeta")), "\n")
result <- tryCatch({
  bayesmeta(y=c(1,2,3), sigma=c(.2,0,-.1), labels=c("Good","ZeroSE","NegativeSE"))
}, error=function(e) e)
stopifnot(inherits(result, "error"))
message <- conditionMessage(result)
cat("Default refusal:", message, "\n")
stopifnot(!grepl("ZeroSE|NegativeSE", message))
cat("Confirmed: this default refusal does not identify the offending study labels.\n")
