# Live R reference: metafor::escalc with its defaults (vtype "LS", add = 1/2, to = "only0"), 95% Wald limits.
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/effect-size-converter/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metafor %s\n", getRversion(), packageVersion("metafor")), file = stderr())
z <- qnorm(0.975)
out <- list()
for (cs in cases) {
  r <- tryCatch(suppressWarnings(do.call(escalc, c(list(measure = cs$measure), cs$v))), error = function(e) NULL)
  ok <- !is.null(r) && is.finite(r$yi[1]) && is.finite(r$vi[1])
  out[[cs$name]] <- if (!ok) list(refused = TRUE) else {
    yi <- as.numeric(r$yi[1]); vi <- as.numeric(r$vi[1]); sei <- sqrt(vi)
    list(refused = FALSE, yi = yi, vi = vi, sei = sei, lb = yi - z * sei, ub = yi + z * sei)
  }
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE))
