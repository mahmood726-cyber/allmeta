# Live R reference: netmeta::netmeta(random effects, method.tau = "DL") on the same contrasts (each row its own study: independent contrasts),
# effects against the reference, I2 of the network Q, and netrank() P-scores (small values good).
suppressPackageStartupMessages({library(netmeta); library(jsonlite)})
C <- fromJSON("validation/r-hub-live/bayesian-nma/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s netmeta %s\n", getRversion(), packageVersion("netmeta")), file = stderr())
out <- list()
for (n in C$nets) for (ref in unlist(C$refs)) {
  d <- data.frame(treat1 = sapply(n$rows, `[[`, 1), treat2 = sapply(n$rows, `[[`, 2), TE = sapply(n$rows, `[[`, 3), seTE = sapply(n$rows, `[[`, 4), stringsAsFactors = FALSE)
  d$studlab <- paste0("s", seq_len(nrow(d)))
  nm <- suppressWarnings(netmeta(TE, seTE, treat1, treat2, studlab, data = d, sm = "MD", reference.group = ref, common = FALSE, random = TRUE, method.tau = "DL"))
  rk <- suppressWarnings(netrank(nm, small.values = "good"))
  o <- list(tau2 = nm$tau^2, I2 = if (is.finite(nm$I2)) nm$I2 * 100 else 0)
  trts <- nm$trts
  for (t in trts) if (t != ref) { o[[paste0("est_", t)]] <- nm$TE.random[t, ref]; o[[paste0("se_", t)]] <- nm$seTE.random[t, ref] }
  for (t in trts) o[[paste0("pscore_", t)]] <- unname(rk$ranking.random[t])
  out[[paste0(n$name, "|ref", ref)]] <- o
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
