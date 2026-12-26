# Umbrella overlap (allmeta umbrella-overlap) — independent check in R.
# Generated 2026-12-23T21:35:32.916Z from the page's CURRENT input.
# Method: Corrected Covered Area, Pieper et al. J Clin Epidemiol 2014:
#   CCA = (N - r) / (r*c - r), N = citations, r = unique primary studies, c = reviews.
# The P34 pack validates CCA against this closed-form formula, written here in base R
# (no package needed). Run with: Rscript --vanilla umbrella-cca-check.R

input_text <- "# Review label: study ids (PMIDs etc.)\nReview A (2019): 101, 102, 103, 104, 105\nReview B (2021): 103, 104, 105, 106, 107\nReview C (2022): 104, 105, 106, 108\nReview D (2023): 105, 106, 107, 108, 109, 110"

# ---- values the page displayed (full precision where the page holds it) ----
page <- list(
  cca = 0.33333333333333331,
  cca_pct_shown = "33.3",
  groove = "Very High",
  n_reviews = 4L, n_unique = 10L, n_citations = 20L, n_shared = 6L,
  labels = c("Review A (2019)", "Review B (2021)", "Review C (2022)", "Review D (2023)"),
  matrix = matrix(c(5L, 3L, 2L, 1L, 3L, 5L, 3L, 3L, 2L, 3L, 4L, 3L, 1L, 3L, 3L, 6L), nrow = 4L, byrow = TRUE),
  most_shared_ids = c("105", "104", "106", "103", "107", "108"),
  most_shared_freq = c(4L, 3L, 3L, 2L, 2L, 2L)
)

# ---- parse the input with the page's documented rules ----
# one review per line 'label: id, id, ...'; lines starting with # are skipped; if any line
# separates ids with , or ; every line is split on those only, else on whitespace.
ws <- "[\\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]"  # JavaScript's \\s set
trim <- function(s) gsub(paste0("^", ws, "+|", ws, "+$"), "", s, perl = TRUE)
lines <- trim(strsplit(input_text, "\r?\n", perl = TRUE)[[1]])
lines <- lines[nzchar(lines) & substr(lines, 1, 1) != "#"]
has_colon <- regexpr(":", lines, fixed = TRUE)
lab <- ifelse(has_colon > 0, trim(substr(lines, 1, has_colon - 1)), "")
rest <- ifelse(has_colon > 0, substr(lines, has_colon + 1, nchar(lines)), lines)
delim <- if (any(grepl("[,;]", rest))) "[,;]" else paste0(ws, "+")
reviews <- list(); labels <- character(0)
for (i in seq_along(rest)) {
  ids <- trim(gsub(paste0(ws, "+"), " ", strsplit(rest[i], delim, perl = TRUE)[[1]], perl = TRUE))
  ids <- unique(ids[nzchar(ids)])
  if (length(ids)) { reviews[[length(reviews) + 1]] <- ids; labels <- c(labels, lab[i]) }
}
n_rev <- length(reviews)
labels <- ifelse(nzchar(labels), labels, paste("Review", seq_len(n_rev)))

# ---- recompute ----
all_ids <- unique(unlist(reviews))
N <- sum(lengths(reviews)); r <- length(all_ids); cc <- n_rev
cca <- if (r * cc - r > 0) (N - r) / (r * cc - r) else 0
cca <- max(0, min(1, cca))
groove <- if (cca < 0.05) "Slight" else if (cca < 0.10) "Moderate" else if (cca < 0.15) "High" else "Very High"
M <- matrix(0L, cc, cc); for (i in seq_len(cc)) for (j in seq_len(cc)) M[i, j] <- length(intersect(reviews[[i]], reviews[[j]]))
freq <- sapply(all_ids, function(id) sum(vapply(reviews, function(s) id %in% s, logical(1))))
shared <- freq[freq > 1]

# ---- compare ----
n_ok <- 0L; n_all <- 0L
chk <- function(name, pg, rv, ok, d = NA) {
  n_all <<- n_all + 1L; if (isTRUE(ok)) n_ok <<- n_ok + 1L
  cat(sprintf("%-34s page=%-14s R=%-14s |diff|=%-9s %s\n", name, pg, rv, if (is.na(d)) "-" else format(d, digits = 3), if (isTRUE(ok)) "OK" else "DIFF"))
}
cat(R.version.string, "\n")
chk("reviews (c)", page$n_reviews, cc, page$n_reviews == cc, abs(page$n_reviews - cc))
chk("unique studies (r)", page$n_unique, r, page$n_unique == r, abs(page$n_unique - r))
chk("citations (N)", page$n_citations, N, page$n_citations == N, abs(page$n_citations - N))
chk("studies cited by >1 review", page$n_shared, length(shared), page$n_shared == length(shared), abs(page$n_shared - length(shared)))
chk("CCA (full precision)", format(page$cca, digits = 15), format(cca, digits = 15), abs(page$cca - cca) <= 1e-12, abs(page$cca - cca))
# JavaScript Number.prototype.toFixed(d), which the page uses to display the value
js_to_fixed <- function(x, d) {
  if (is.na(x)) return("NaN")
  if (is.infinite(x)) return(if (x > 0) "Infinity" else "-Infinity")
  s <- if (x < 0) "-" else ""; a <- abs(x)
  t <- sprintf(paste0("%.", d + 1, "f"), a)
  tie <- substring(t, nchar(t)) == "5" && sprintf(paste0("%.", d + 40, "f"), a) == paste0(t, strrep("0", 39))
  if (!tie) return(paste0(s, sprintf(paste0("%.", d, "f"), a)))
  ch <- strsplit(substr(t, 1, nchar(t) - 1), "")[[1]]; i <- length(ch); carry <- TRUE
  while (carry && i >= 1) {
    if (ch[i] == ".") { i <- i - 1; next }
    if (ch[i] == "9") { ch[i] <- "0"; i <- i - 1 } else { ch[i] <- as.character(as.integer(ch[i]) + 1L); carry <- FALSE }
  }
  u <- paste0(if (carry) "1" else "", paste(ch, collapse = ""))
  paste0(s, sub("\\.$", "", u))
}
chk("CCA % as displayed (1 dp)", page$cca_pct_shown, js_to_fixed(100 * cca, 1), page$cca_pct_shown == js_to_fixed(100 * cca, 1))
chk("groove", page$groove, groove, page$groove == groove)
chk("review labels", paste(page$labels, collapse = " | "), paste(labels, collapse = " | "), identical(page$labels, labels))
if (identical(dim(page$matrix), dim(M))) {
  for (i in seq_len(cc)) for (j in seq_len(cc))   # every cell the page displays, both triangles
    chk(sprintf("shared studies [%d,%d]", i, j), page$matrix[i, j], M[i, j], page$matrix[i, j] == M[i, j], abs(page$matrix[i, j] - M[i, j]))
} else chk("pairwise matrix size", paste(dim(page$matrix), collapse = "x"), paste(dim(M), collapse = "x"), FALSE)
# most-shared list: page shows up to 10 multiply-cited studies, most-cited first
chk("most-shared: number shown", length(page$most_shared_ids), min(10L, length(shared)), length(page$most_shared_ids) == min(10L, length(shared)))
for (k in seq_along(page$most_shared_ids)) { id <- page$most_shared_ids[k]; rv <- if (id %in% names(freq)) freq[[id]] else NA
  chk(paste0("citations of study ", id), page$most_shared_freq[k], rv, isTRUE(page$most_shared_freq[k] == rv), abs(page$most_shared_freq[k] - rv)) }
chk("most-shared: distinct, each cited by >1 review", length(page$most_shared_ids), length(unique(page$most_shared_ids)),
    !anyDuplicated(page$most_shared_ids) && all(page$most_shared_ids %in% names(shared)))
chk("most-shared: most-cited first", paste(page$most_shared_freq, collapse = " "), "non-increasing", !is.unsorted(rev(page$most_shared_freq)))
unshown <- shared[!(names(shared) %in% page$most_shared_ids)]
chk("most-shared: no unshown study cited more", if (length(page$most_shared_freq)) min(page$most_shared_freq) else NA, if (length(unshown)) max(unshown) else NA,
    !length(unshown) || (length(page$most_shared_freq) && min(page$most_shared_freq) >= max(unshown)))
cat(if (n_ok == n_all) sprintf("MATCH %d/%d\n", n_ok, n_all) else sprintf("MISMATCH %d/%d\n", n_ok, n_all))
