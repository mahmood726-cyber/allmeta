# Live R reference: meta::metagen + metasens::copas(ngrid = 10), sign.rsb 0.1, level.ma 0.95 (metasens defaults).
suppressPackageStartupMessages({library(meta); library(metasens); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/copas/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metasens %s meta %s\n", getRversion(), packageVersion("metasens"), packageVersion("meta")), file = stderr())
fin <- function(x) if (length(x) == 1 && is.finite(x)) as.numeric(x) else NULL
out <- list()
for (cs in cases) for (mt in c("REML", "DL")) {
  TE <- unlist(cs$TE); se <- unlist(cs$seTE)
  m <- metagen(TE = TE, seTE = se, sm = "MD", method.tau = mt)
  cp <- suppressWarnings(copas(m, ngrid = 10, sign.rsb = 0.1, level.ma = 0.95))
  o <- list(TE_random = as.numeric(cp$TE.random), seTE_random = as.numeric(cp$seTE.random), tau = as.numeric(cp$tau))
  for (i in seq_along(cp$gamma0)) o[[paste0("gamma0_", i - 1)]] <- cp$gamma0[i]
  for (i in seq_along(cp$gamma1)) o[[paste0("gamma1_", i - 1)]] <- cp$gamma1[i]
  z <- as.numeric(cp$TE.contour)   # column-major: index = i + j * ngrid, as the page stores it
  for (i in seq_along(z)) o[[paste0("contour_", i - 1)]] <- z[i]
  for (nm in c("pval.rsb", "N.unpubl", "publprob", "TE.slope", "seTE.slope", "tau.slope", "rho.slope")) {
    v <- as.numeric(cp[[nm]]); nn <- gsub(".", "_", nm, fixed = TRUE)
    for (i in seq_along(v)) o[[paste0(nn, "_", i - 1)]] <- if (is.finite(v[i])) v[i] else NULL
  }
  for (nm in c("TE.adjust", "seTE.adjust", "lower.adjust", "upper.adjust", "pval.adjust", "tau.adjust", "pval.rsb.adj", "N.unpubl.adj"))
    o[[gsub(".", "_", nm, fixed = TRUE)]] <- fin(cp[[nm]])
  out[[paste0(cs$name, "|", mt)]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
