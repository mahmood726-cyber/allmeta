# B21 (rve-meta): what R reads from the same pasted text.
# Run from the repo root:  Rscript hub/shared/tests/r/b2-rve-meta-input.R
# Writes hub/shared/tests/fixtures/b2-rve-meta-input-reference.json.
#
# Part 1 (the reference the page is tested against): read.csv / read.table of
# each case text with the stated sep/header. comment.char = "" is read.csv's
# default, so a row whose label starts with '#' is data in R. Quoted fields keep
# their boundary whitespace; tabs inside quotes are label content.
#
# Part 2 (illustration only, not asserted by the tests): how much the pooled
# estimate moves when rows are dropped (hash rows) or clusters are merged
# (whitespace lost on export). robumeta is NOT installed here, so this uses
# metafor::rma.uni (REML, intercept only) with clubSandwich::coef_test(CR2,
# Satterthwaite), clustered by the label. It is not the page's CORR model.
suppressPackageStartupMessages({ library(jsonlite); library(metafor); library(clubSandwich) })
stopifnot(Sys.getlocale("LC_CTYPE") != "")
cases <- fromJSON("hub/shared/tests/fixtures/b2-rve-meta-input-cases.json", simplifyVector = FALSE)$cases

read_case <- function(cs) {
  # A quoted tab label in comma/semicolon text would split the count above; take
  # the width from the last line, which has no quoted delimiter in these cases.
  lines <- strsplit(cs$text, "\n", fixed = TRUE)[[1]]
  ncol <- length(strsplit(lines[length(lines)], cs$sep, fixed = TRUE)[[1]])
  d <- read.table(text = cs$text, header = cs$header, sep = cs$sep, quote = "\"",
                  comment.char = "", strip.white = FALSE, stringsAsFactors = FALSE,
                  colClasses = c("character", rep("numeric", ncol - 1)),
                  check.names = FALSE, encoding = "UTF-8")
  rows <- lapply(seq_len(nrow(d)), function(i) list(
    cluster = enc2utf8(d[[1]][i]), yi = d[[2]][i], vi = d[[3]][i],
    x = I(if (ncol > 3) unname(as.numeric(d[i, 4:ncol])) else numeric(0))))
  list(id = cs$id, n_rows = nrow(d), n_clusters = length(unique(d[[1]])), rows = rows,
       data = d)
}

cr2 <- function(d) {
  f <- rma.uni(yi = d[[2]], vi = d[[3]], method = "REML")
  ct <- coef_test(f, vcov = "CR2", cluster = d[[1]], test = "Satterthwaite")
  list(k = nrow(d), m = length(unique(d[[1]])), estimate = unname(ct$beta[1]),
       se = unname(ct$SE[1]), df = unname(ct$df_Satt[1]))
}

out <- lapply(cases, read_case)
illus <- list()
h <- out[[which(sapply(out, `[[`, "id") == "hash_header_comma")]]$data
illus$hash_header_comma <- list(
  intended = cr2(h),
  hash_rows_dropped = cr2(h[substr(h[[1]], 1, 1) != "#", ]))
w <- out[[which(sapply(out, `[[`, "id") == "boundary_whitespace_header")]]$data
wt <- w; wt[[1]] <- trimws(wt[[1]])
illus$boundary_whitespace_header <- list(intended = cr2(w), whitespace_lost_on_reimport = cr2(wt))

res <- list(
  generated_by = "hub/shared/tests/r/b2-rve-meta-input.R",
  R = R.version.string, metafor = as.character(packageVersion("metafor")),
  clubSandwich = as.character(packageVersion("clubSandwich")),
  robumeta = if (requireNamespace("robumeta", quietly = TRUE)) as.character(packageVersion("robumeta")) else "not installed",
  reader = "read.table(text, header, sep, quote='\"', comment.char='', strip.white=FALSE, colClasses=c('character', numeric...))",
  cases = lapply(out, function(o) o[c("id", "n_rows", "n_clusters", "rows")]),
  illustration_not_asserted = illus)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, pretty = TRUE),
           "hub/shared/tests/fixtures/b2-rve-meta-input-reference.json", useBytes = TRUE)
cat("wrote", length(out), "cases\n")
for (o in out) cat(o$id, "rows", o$n_rows, "clusters", o$n_clusters, "\n")
str(illus)
