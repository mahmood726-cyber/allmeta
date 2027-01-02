# Live netmeta oracle on synthetic networks. Reuses the function definitions of nma-inconsistency/validate/multiarm-oracle.R
# (everything before its "identity check" marker), run from the repository root.
source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])), "../lib.R"))
suppressPackageStartupMessages({ library(netmeta); library(metafor) })
cat("netmeta", as.character(packageVersion("netmeta")), "metafor", as.character(packageVersion("metafor")), "meta", as.character(packageVersion("meta")), "\n")
src <- readLines("nma-inconsistency/validate/multiarm-oracle.R")
stop_at <- grep("^## --- identity check", src)[1]
eval(parse(text = src[seq_len(stop_at - 1)]))   # defines root, f17, csv_text, from_pairwise, qre, nm, qre_fast, pm_tau, one_model, fit_all
oracle <- list()
for (d in inp$datasets) {
  long <- data.frame(studlab = vapply(d$rows, function(r) r$study, ""), treat = vapply(d$rows, function(r) r$treat, ""),
                     n = num(lapply(d$rows, function(r) r$n)), sd = num(lapply(d$rows, function(r) r$sd)), mean = num(lapply(d$rows, function(r) r$mean)), stringsAsFactors = FALSE)
  p <- try_(pairwise(treat = treat, n = n, mean = mean, sd = sd, studlab = studlab, data = long, sm = "MD"))
  if (is.null(p)) { out[[paste(d$id, "meta", "pairwise", sep = "|")]] <- "failed"; next }
  dd <- from_pairwise(p)
  res <- fit_all(d$id, "synthetic", dd)
  oracle[[length(oracle) + 1]] <- res
  for (model in c("FE", "DL", "PM")) {
    m <- res$models[[model]]; g <- paste(d$id, model, sep = "|")
    put(paste(g, "status", sep = "|"), if (identical(m$status, "ok")) "ok" else "refused")
    if (!identical(m$status, "ok")) next
    put(paste(g, "tau2", sep = "|"), m$tau2); put(paste(g, "Q", sep = "|"), m$Q); put(paste(g, "df", sep = "|"), m$df); put(paste(g, "Qrandom", sep = "|"), m$Qrandom)
    for (t in m$trts) { put(paste(g, paste0("est:", t), sep = "|"), m$estimates[[t]]$est); put(paste(g, paste0("se:", t), sep = "|"), m$estimates[[t]]$se) }
    put(paste(g, "dbtQ", sep = "|"), m$dbt$Q); put(paste(g, "dbtdf", sep = "|"), m$dbt$df); put(paste(g, "dbtp", sep = "|"), if (is.null(m$dbt$p)) NULL else m$dbt$p)
    if (model == "FE") for (nm_ in c("total", "within", "between")) { put(paste(g, paste0("decomp:", nm_, ":Q"), sep = "|"), m$decomp[[nm_]]$Q); put(paste(g, paste0("decomp:", nm_, ":df"), sep = "|"), m$decomp[[nm_]]$df) }
    for (s in m$nodeSplit) for (f in c("direct", "directSe", "indirect", "indirectSe", "diff", "seDiff", "z", "p")) put(paste(g, paste0("split:", s$comparison, ":", f), sep = "|"), s[[f]])
    put(paste(g, "nsplit", sep = "|"), length(m$nodeSplit))
  }
}
jsonlite::write_json(list(datasets = oracle), sub("\\.json$", ".oracle.json", args[2]), auto_unbox = TRUE, digits = NA, null = "null")
save()
