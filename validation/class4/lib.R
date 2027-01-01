suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(TRUE)
inp <- fromJSON(args[1], simplifyVector = FALSE)
out <- list()
put <- function(key, val) {
  if (is.null(val) || length(val) == 0 || (is.numeric(val) && !is.finite(val[1]))) out[key] <<- list(NULL)
  else out[[key]] <<- if (is.logical(val)) as.logical(val[1]) else if (is.character(val)) val[1] else as.numeric(val[1])
}
save <- function() write_json(out, args[2], auto_unbox = TRUE, digits = NA, null = "null")
num <- function(x) as.numeric(unlist(lapply(x, function(v) if (is.null(v)) NA_real_ else v)))
try_ <- function(expr) tryCatch(suppressWarnings(expr), error = function(e) { message("try_ error: ", conditionMessage(e)); NULL })
