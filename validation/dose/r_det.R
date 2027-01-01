# usage: Rscript r_det.R cases.json out.json
source(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)[1])), "r_fit.R"))
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE)
res <- list()
for (cs in inp$cases) {
  if (!is.null(cs$error)) { res[[cs$name]] <- list(error = paste0("page failed: ", cs$error)); next }
  t0 <- Sys.time()
  res[[cs$name]] <- tryCatch(solve_case(cs), error = function(e) list(error = conditionMessage(e)))
  cat(sprintf("%-28s %6.1fs %s\n", cs$name, as.numeric(difftime(Sys.time(), t0, units = "secs")), if (!is.null(res[[cs$name]]$error)) paste("ERROR", res[[cs$name]]$error) else sprintf("rss_fe=%.10g df=%d tau2=%s", res[[cs$name]]$rss_fe, res[[cs$name]]$df_fe, format(res[[cs$name]]$tau2))))
}
cat("R", R.version.string, "metafor", as.character(packageVersion("metafor")), "Hmisc", as.character(packageVersion("Hmisc")), "\n")
write_json(res, a[2], auto_unbox = TRUE, digits = NA, na = "string")
