# Live R reference: netmeta::discomb (additive component model, random effects, DL tau2, inactive = "control"): component effects, Q of the
# additive model and of the standard model, and their difference.
suppressPackageStartupMessages({library(netmeta); library(jsonlite)})
nets <- fromJSON("validation/r-hub-live/component-nma/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s netmeta %s\n", getRversion(), packageVersion("netmeta")), file = stderr())
out <- list()
for (n in nets) {
  d <- data.frame(treat1 = sapply(n$rows, `[[`, 1), treat2 = sapply(n$rows, `[[`, 2), TE = sapply(n$rows, `[[`, 3), seTE = sapply(n$rows, `[[`, 4), stringsAsFactors = FALSE)
  d$studlab <- paste0("s", seq_len(nrow(d)))
  nc <- suppressWarnings(discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = "control", sep.comps = "+", sm = "MD", common = FALSE, random = TRUE, method.tau = "DL"))
  o <- list(Q = nc$Q.additive, df = nc$df.Q.additive, tau2 = nc$tau^2, I2 = nc$I2, Q_standard = nc$Q.standard, df_Q_standard = nc$df.Q.standard,
            Q_diff = nc$Q.diff, df_Q_diff = nc$df.Q.diff)
  est <- as.numeric(nc$Comp.random); se <- as.numeric(nc$seComp.random)
  cn <- names(nc$Comp.random); if (is.null(cn) || length(cn) != length(est)) cn <- as.character(nc$comps)
  cat(n$name, ": comps = ", paste(nc$comps, collapse = ","), " | names(Comp.random) = ", paste(names(nc$Comp.random), collapse = ","), "\n", sep = "", file = stderr())
  stopifnot(length(cn) == length(est))
  for (i in seq_along(cn)) { o[[paste0("est_", cn[i])]] <- est[i]; o[[paste0("se_", cn[i])]] <- se[i] }
  out[[n$name]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
