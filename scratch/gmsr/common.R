options(width = 200, digits = 10, warn = 1)
row <- function(id, expr) {
  cat("\n==== ", id, " ====\n", sep = "")
  r <- tryCatch(withCallingHandlers(expr, warning = function(w) { cat("WARNING: ", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }),
                error = function(e) { cat("ERROR: ", conditionMessage(e), "\n"); NULL })
  invisible(r)
}
show <- function(...) { a <- list(...); for (n in names(a)) { cat(n, "= "); cat(format(a[[n]], digits = 10), "\n") } }
