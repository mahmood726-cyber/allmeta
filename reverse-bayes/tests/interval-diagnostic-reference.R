# Package-side check for the proposed interface advantage; never installs or downloads.
stopifnot(requireNamespace("ReplicationSuccess", quietly=TRUE))
cat(R.version.string, "\nReplicationSuccess ", as.character(packageVersion("ReplicationSuccess")), "\n", sep="")
fun <- ReplicationSuccess::ci2se
print(formals(fun))
# The default CI-to-SE operation sees endpoints, not the independently entered estimate.
stopifnot(all(c("lower", "upper") %in% names(formals(fun))))
messages <- character()
value <- withCallingHandlers(fun(lower=1, upper=3),
  warning=function(w) { messages <<- c(messages,conditionMessage(w)); invokeRestart("muffleWarning") },
  message=function(m) { messages <<- c(messages,conditionMessage(m)); invokeRestart("muffleMessage") })
print(value); print(messages)
stopifnot(is.numeric(value), length(value)==1, is.finite(value), length(messages)==0)
cat("Default endpoint-only conversion cannot distinguish estimate=2 (centred) from estimate=1.2 (off-centre).\n")
