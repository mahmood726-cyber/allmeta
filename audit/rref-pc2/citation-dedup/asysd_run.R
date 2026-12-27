## ASySD 0.4.7 (GitHub camaradesuk/ASySD @ 7b240f1) duplicate calls on the five labelled sets (OSF 2b8uq, duplicates_labelled).
## Usage: Rscript asysd_run.R <dir with Diabetes.csv ...> [Set1,Set2,...]
## Output per set: asysd_<Set>_clusters.csv (row = 0-based row of the CSV, cluster = ASySD cluster id) and asysd_<Set>_meta.json
## Settings: dedup_citations(manual_dedup = FALSE, merge_citations = TRUE) = ASySD's automatic step only, default thresholds.
.libPaths(c("C:/Users/mahmo/rlib_asysd", .libPaths())); suppressMessages({ library(ASySD); library(jsonlite) })
args <- commandArgs(TRUE); dir <- args[1]
sets <- if (length(args) > 1) strsplit(args[2], ",")[[1]] else c("Diabetes", "NeuroImaging", "Cardiac", "SRSR", "Depression")
outdir <- "audit/rref-pc2/citation-dedup"
for (s in sets) {
  d <- read.csv(file.path(dir, paste0(s, ".csv")), stringsAsFactors = FALSE, check.names = FALSE)
  stopifnot(!anyDuplicated(d$record_id))
  t0 <- Sys.time(); msgs <- character(0)
  o <- withCallingHandlers(dedup_citations(d, manual_dedup = FALSE, merge_citations = TRUE), message = function(m) { msgs <<- c(msgs, trimws(conditionMessage(m))); invokeRestart("muffleMessage") })
  secs <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  ids <- strsplit(as.character(o$unique$record_ids), ",\\s*")
  cl <- data.frame(row = integer(0), cluster = integer(0))
  rowOf <- setNames(seq_len(nrow(d)) - 1L, as.character(d$record_id))
  for (k in seq_along(ids)) cl <- rbind(cl, data.frame(row = unname(rowOf[ids[[k]]]), cluster = k))
  stopifnot(!anyNA(cl$row), !anyDuplicated(cl$row), nrow(cl) == nrow(d))   # every record in exactly one cluster
  cl <- cl[order(cl$row), ]
  write.csv(cl, file.path(outdir, sprintf("asysd_%s_clusters.csv", s)), row.names = FALSE)
  writeLines(toJSON(list(set = s, n = nrow(d), clusters = length(ids), seconds = secs, messages = msgs, ASySD = as.character(packageVersion("ASySD")),
                         sha = packageDescription("ASySD")$RemoteSha, R = R.version.string), auto_unbox = TRUE, pretty = TRUE), file.path(outdir, sprintf("asysd_%s_meta.json", s)))
  cat(sprintf("%s: n=%d clusters=%d %.0fs\n", s, nrow(d), length(ids), secs)); flush.console()
}
