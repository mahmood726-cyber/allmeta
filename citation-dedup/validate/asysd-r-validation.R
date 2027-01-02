# Runs the ASySD R package (camaradesuk/ASySD) on the five labelled sets of
# Hair et al. 2023 (OSF 2b8uq, duplicates_labelled/) and stores its duplicate groups.
#   Rscript asysd-r-validation.R <dir with Set.csv files> <out dir> <Set1,Set2> [mode]
# mode "full" (default): every column ASySD can use (title, author, year, journal, doi,
#   pages, volume, number, abstract, isbn) with ASySD defaults: dedup_citations(merge_citations=TRUE).
# mode "pagefields": only title, author, year, journal, doi, which is what the page's
#   benchmark loader (benchmark/dedup_asysd_eval.cjs) hands to the page. The other columns are blanked.
# The ground truth columns (duplicateid, label) are removed before the run, so ASySD never sees them.
# Output per set: <out>/<mode>/<Set>.groups.tsv  (record_id, cluster) for every record that ASySD put in a
#   group of 2 or more; singletons are implied. <out>/<mode>/<Set>.manual.tsv: pairs ASySD flags for
#   manual review (not removed). <out>/<mode>/<Set>.summary.json.
args <- commandArgs(trailingOnly = TRUE)
dir <- args[1]; out <- args[2]
sets <- strsplit(if (length(args) >= 3) args[3] else "Diabetes,NeuroImaging,Cardiac,SRSR,Depression", ",")[[1]]
mode <- if (length(args) >= 4) args[4] else "full"
stopifnot(mode %in% c("full", "pagefields"))
lib <- Sys.getenv("ASYSD_LIB", "")
if (nzchar(lib)) .libPaths(c(lib, .libPaths()))
suppressMessages({ library(ASySD); library(readr); library(dplyr) })
dir.create(file.path(out, mode), recursive = TRUE, showWarnings = FALSE)
for (s in sets) {
  d <- read_csv(file.path(dir, paste0(s, ".csv")), col_types = cols(.default = "c"), show_col_types = FALSE)
  keep <- setdiff(names(d), c("duplicateid", "label", "recordid"))
  d <- d[, keep]
  if (mode == "pagefields") for (cn in c("pages", "volume", "number", "abstract", "isbn")) if (cn %in% names(d)) d[[cn]] <- NA_character_
  ids <- d$record_id
  stopifnot(!anyDuplicated(ids), !any(grepl(",", ids, fixed = TRUE)))
  t0 <- Sys.time()
  r <- dedup_citations(d, merge_citations = TRUE, manual_dedup = TRUE)
  secs <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  grp <- strsplit(r$unique$record_ids, ", ", fixed = TRUE)
  stopifnot(setequal(unlist(grp), ids), length(unlist(grp)) == length(ids))
  multi <- grp[lengths(grp) > 1]
  gtab <- data.frame(record_id = unlist(multi), cluster = rep(seq_along(multi), lengths(multi)), stringsAsFactors = FALSE)
  write.table(gtab, file.path(out, mode, paste0(s, ".groups.tsv")), sep = "\t", quote = FALSE, row.names = FALSE)
  md <- r$manual_dedup
  mpairs <- if (is.null(md) || nrow(md) == 0) data.frame(record_id1 = character(), record_id2 = character()) else {
    nm <- names(md); a <- grep("record_id", nm, value = TRUE)
    md[, a, drop = FALSE] }
  write.table(mpairs, file.path(out, mode, paste0(s, ".manual.tsv")), sep = "\t", quote = FALSE, row.names = FALSE)
  js <- sprintf('{"set":"%s","mode":"%s","n":%d,"groups_ge2":%d,"records_in_groups":%d,"asysd_unique":%d,"manual_review_rows":%d,"seconds":%.1f,"ASySD":"%s","R":"%s"}',
                s, mode, length(ids), length(multi), nrow(gtab), nrow(r$unique), nrow(mpairs), secs,
                as.character(packageVersion("ASySD")), paste(R.version$major, R.version$minor, sep = "."))
  writeLines(js, file.path(out, mode, paste0(s, ".summary.json")))
  cat(js, "\n")
}
