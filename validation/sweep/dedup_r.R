# Reads the synthetic records (CSV) and writes the duplicate groups that ASySD and synthesisr find.
args <- commandArgs(trailingOnly = TRUE)
d <- read.csv(args[1], stringsAsFactors = FALSE, na.strings = "")
d[is.na(d)] <- ""
out <- list()
# synthesisr: fuzzy title match, its documented default method (optimal string alignment distance)
suppressPackageStartupMessages(library(synthesisr))
g <- synthesisr::find_duplicates(d$title, method = "string_osa", to_lower = TRUE, rm_punctuation = TRUE, threshold = 5)
out$synthesisr <- split(seq_along(g) - 1L, g)
names(out$synthesisr) <- NULL
# ASySD
suppressPackageStartupMessages(library(ASySD))
a <- data.frame(author = d$authors, title = d$title, year = as.character(d$year), journal = d$journal,
                abstract = "", doi = d$doi, number = "", pages = "", volume = "", isbn = "",
                record_id = as.character(d$id), source = "synthetic", label = "", stringsAsFactors = FALSE)
res <- ASySD::dedup_citations(a)
u <- res$unique
col <- if ("record_ids" %in% names(u)) "record_ids" else NA
ids <- as.character(d$id)
if (!is.na(col)) {
  grp <- lapply(strsplit(as.character(u[[col]]), "[,;] *"), function(x) match(trimws(x), ids) - 1L)
} else {
  grp <- lapply(as.character(u$record_id), function(x) match(x, ids) - 1L)
}
out$ASySD <- lapply(grp, function(x) x[!is.na(x)])
out$versions <- list(synthesisr = as.character(packageVersion("synthesisr")), ASySD = as.character(packageVersion("ASySD")))
jsonlite::write_json(out, args[2], auto_unbox = TRUE)
