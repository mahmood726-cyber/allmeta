# Fail-first: check_value() in the S3 validation scripts must not pass a value
# that is off by tens of percent. On main, tol = 1 / 2 call sites let
# I2 = 12.4 (JS, hand-typed) pass against R's 68.13.
here <- tryCatch(dirname(sys.frame(1)$ofile), error = function(e) NULL)
if (is.null(here)) { a <- grep("^--file=", commandArgs(FALSE), value = TRUE); here <- dirname(sub("^--file=", "", a[1])) }
fail <- 0
for (f in c("S3_R_Validation_Code.R", "S3_R_Validation_Complete.R")) {
  ex <- parse(file.path(here, "..", f))
  for (e in ex) if (is.call(e) && identical(as.character(e[[1]]), "<-") && identical(as.character(e[[2]]), "check_value")) fdef <- e[[3]]
  env <- new.env(); env$test_count <- 0; env$pass_count <- 0; env$results <- list(); env$results_log <- list()
  env$TOLERANCE <- 1e-4
  chk <- eval(fdef, env); environment(chk) <- env
  ok <- suppressWarnings(capture.output(r <- chk("I2", 12.4, 68.13, tol = 1)))
  if (isTRUE(r)) { cat("FAIL", f, ": 12.4 vs 68.13 passed with tol = 1\n"); fail <- fail + 1 }
  r2 <- chk("R2", 63.8, 85.06, tol = 2); if (isTRUE(r2)) { cat("FAIL", f, ": 63.8 vs 85.06 passed with tol = 2\n"); fail <- fail + 1 }
  if (!isTRUE(chk("exact", 1.000001, 1, tol = 1))) { cat("FAIL", f, ": 1e-6 error rejected\n"); fail <- fail + 1 }
}
if (fail) quit(status = 1)
cat("ok\n")
