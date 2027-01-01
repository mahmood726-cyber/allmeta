# Live R reference: netmeta::netmeta (common effect, each row an independent two-arm study) + netmeta::decomp.design:
# Total Q (consistency model), Within designs Q (design-by-treatment interaction model), Between designs Q, and effects against the first treatment.
suppressPackageStartupMessages({library(netmeta); library(jsonlite)})
nets <- fromJSON("validation/r-hub-live/nma-global-inconsistency/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s netmeta %s\n", getRversion(), packageVersion("netmeta")), file = stderr())
out <- list()
for (n in nets) {
  d <- data.frame(treat1 = sapply(n$rows, `[[`, 1), treat2 = sapply(n$rows, `[[`, 2), TE = sapply(n$rows, `[[`, 3), seTE = sapply(n$rows, `[[`, 4), stringsAsFactors = FALSE)
  d$studlab <- paste0("s", seq_len(nrow(d)))
  ref <- sort(unique(c(d$treat1, d$treat2)))[1]
  nm <- suppressWarnings(netmeta(TE, seTE, treat1, treat2, studlab, data = d, sm = "MD", reference.group = ref, common = TRUE, random = FALSE))
  qd <- decomp.design(nm)$Q.decomp
  g <- function(lbl, col) unname(qd[lbl, col])
  o <- list(Q_cons = g("Total", "Q"), df_cons = g("Total", "df"), Q_full = g("Within designs", "Q"), df_full = g("Within designs", "df"),
            dQ = g("Between designs", "Q"), dDf = g("Between designs", "df"), p = g("Between designs", "pval"))
  for (t in setdiff(nm$trts, ref)) o[[paste0("est_", t)]] <- nm$TE.common[t, ref]
  out[[n$name]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
