# evidenceos vs R: independent recount of every number the page shows.
# The page computes no effect estimate; its numbers are the counts in the "summary" block of
# evidenceos/data/report.json (built by evidenceos/src/evidenceos_engine.py from ClinicalTrials.gov and
# OpenAlex records) and the two "N shown" list counters. This script reads the trial and publication
# records from report.json with its own small JSON reader (base R only) and recounts each one.
# It also generates 80 synthetic registers (random statuses, designs, result flags, reference lists, condition lists
# and dates given as yyyy, yyyy-mm, yyyy-mm-dd, missing or unreadable, some exactly on the anchor date) and
# writes them with their recount, so the engine's summarize() and relevance rule are run on the same records.
#   Rscript evidenceos/tests/r-validation.R [path to report.json]  >  evidenceos/tests/r-validation.json
args <- commandArgs(trailingOnly = TRUE)
path <- if (length(args) >= 1) args[1] else Sys.getenv("EVIDENCEOS_REPORT", "evidenceos/data/report.json")
txt <- paste(readLines(path, warn = FALSE, encoding = "UTF-8"), collapse = "\n")

# ---- minimal JSON reader (tokenise, then recursive descent) ----
tok <- regmatches(txt, gregexpr('"(?:[^"\\\\]|\\\\.)*"|-?[0-9]+(?:\\.[0-9]+)?(?:[eE][-+]?[0-9]+)?|true|false|null|[][{}:,]', txt, perl = TRUE))[[1]]
pos <- 1L
parse_value <- function() {
  t <- tok[pos]; pos <<- pos + 1L
  if (t == "{") {
    out <- list()
    if (tok[pos] == "}") { pos <<- pos + 1L; return(out) }
    repeat {
      key <- tok[pos]; pos <<- pos + 2L                      # key and ':'
      key <- substr(key, 2L, nchar(key) - 1L)
      val <- parse_value()
      out[key] <- list(val)
      sep <- tok[pos]; pos <<- pos + 1L
      if (sep == "}") break
    }
    return(out)
  }
  if (t == "[") {
    out <- list()
    if (tok[pos] == "]") { pos <<- pos + 1L; return(out) }
    repeat {
      out[length(out) + 1L] <- list(parse_value())
      sep <- tok[pos]; pos <<- pos + 1L
      if (sep == "]") break
    }
    return(out)
  }
  if (t == "true") return(TRUE)
  if (t == "false") return(FALSE)
  if (t == "null") return(NULL)
  if (substr(t, 1L, 1L) == '"') return(substr(t, 2L, nchar(t) - 1L))   # escapes left as written: not needed for the fields counted
  as.numeric(t)
}
rep <- parse_value()
stopifnot(pos == length(tok) + 1L)

# a date given as yyyy, yyyy-mm or yyyy-mm-dd; missing parts count as 01 (the engine's rule); a date that does not
# exist (2024-02-30) or is written another way is not a date
as_date <- function(x) {
  if (is.null(x) || is.na(x) || !nzchar(x)) return(NA_real_)
  if (grepl("^[0-9]{4}$", x)) x <- paste0(x, "-01-01") else if (grepl("^[0-9]{4}-[0-9]{2}$", x)) x <- paste0(x, "-01")
  if (!grepl("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", x)) return(NA_real_)
  d <- tryCatch(as.Date(x, format = "%Y-%m-%d"), error = function(e) NA)
  if (is.na(d) || format(d, "%Y-%m-%d") != x) return(NA_real_)
  as.numeric(d)
}
fld <- function(lst, name) vapply(lst, function(z) { v <- z[[name]]; if (is.null(v)) NA_character_ else as.character(v) }, "")
flg <- function(lst, name) vapply(lst, function(z) isTRUE(z[[name]]), TRUE)
relevance <- function(conditions, terms) {
  j <- tolower(paste(unlist(conditions), collapse = " "))
  if (any(vapply(terms, function(t) grepl(t, j, fixed = TRUE), TRUE))) "core" else "adjacent"
}

recount <- function(trials, pubs, anchor, minready) {
  core <- fld(trials, "relevance") == "core"
  rand <- core & flg(trials, "is_randomized")
  status <- fld(trials, "status")
  done <- rand & status == "COMPLETED"
  res <- flg(trials, "has_results")
  active <- rand & status %in% c("RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING", "ENROLLING_BY_INVITATION")
  nref <- vapply(trials, function(z) length(z$registry_references), 0L)
  a <- as_date(anchor)
  upd <- vapply(trials, function(z) as_date(z$last_update_posted), 0)
  pd <- vapply(pubs, function(z) as_date(z$publication_date), 0)
  new_trials <- if (is.na(a)) 0L else sum(core & !is.na(upd) & upd >= a)
  new_pubs <- if (is.na(a)) 0L else sum(!is.na(pd) & pd >= a)
  meta_ready <- sum(done & res) >= minready
  verdict <- if (new_trials > 0 || new_pubs > 0) "Update watch triggered" else if (meta_ready) "Review stable, meta-ready evidence present" else "Surveillance only"
  out <- c(core_trials = sum(core), randomized_trials = sum(rand), completed_trials = sum(done),
    completed_with_results = sum(done & res), completed_without_results = sum(done & !res), active_trials = sum(active),
    registry_references = sum(nref[core]), publication_candidates = length(pubs), oa_publication_candidates = sum(flg(pubs, "is_oa")),
    new_trial_updates_since_anchor = new_trials, new_publications_since_anchor = new_pubs)
  paste0('{', paste0('"', names(out), '":', out, collapse = ","), ',"meta_ready":', tolower(as.character(meta_ready)), ',"verdict":"', verdict, '"}')
}

# ---- the shipped report ----
trials <- rep$trials; pubs <- rep$publications
terms <- unlist(rep$topic$included_condition_terms)
rel <- vapply(trials, function(z) relevance(z$conditions, terms), "")
real <- paste0('{"trials":', length(trials), ',"publications":', length(pubs),
  ',"summary":', recount(trials, pubs, rep$topic$surveillance_anchor, rep$topic$minimum_meta_ready_trials),
  ',"relevance_core_recount":', sum(rel == "core"), ',"relevance_mismatches":', sum(rel != fld(trials, "relevance")), "}")

# ---- synthetic registers ----
set.seed(20261215)
q <- function(x) if (is.null(x) || is.na(x)) "null" else paste0('"', x, '"')
b <- function(x) tolower(as.character(x))
rdate <- function() {
  kind <- sample(1:8, 1)
  y <- sample(2021:2026, 1); m <- sprintf("%02d", sample(1:12, 1)); d <- sprintf("%02d", sample(1:28, 1))
  switch(kind, paste(y, m, d, sep = "-"), paste(y, m, d, sep = "-"), paste(y, m, sep = "-"), as.character(y), NA, "2024-01-01", "2023-12-31",
         sample(c("January 2024", "2024-02-30", "2024/03/01", ""), 1))
}
conds <- list(c("Heart Failure"), c("Chronic Kidney Disease", "Type 2 Diabetes"), c("Hypertension"), c("Healthy Volunteers"),
              c("DIABETIC NEPHROPATHY"), c("Primary Aldosteronism"), character(0), c("Cardiorenal syndrome"), c("Hyperkalaemia", "Renal impairment"))
statuses <- c("COMPLETED", "RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING", "ENROLLING_BY_INVITATION", "TERMINATED", "WITHDRAWN", "UNKNOWN", "completed")
syn <- character(0)
for (id in 1:80) {
  nt <- sample(c(0, 1, 3, 8, 20, 40), 1); np <- sample(c(0, 1, 4, 12), 1)
  anchor <- sample(c("2024-01-01", "2024-01-01", "2022-06-15", "2025", "2023-07", "2030-01-01"), 1)
  minready <- sample(c(1, 2, 2, 3), 1)
  tl <- lapply(seq_len(nt), function(i) { cd <- conds[[sample(length(conds), 1)]]
    list(conditions = as.list(cd), relevance = relevance(cd, terms), is_randomized = runif(1) < 0.7, status = sample(statuses, 1, prob = c(4, 2, 2, 1, 1, 1, 1, 1, 1)),
         has_results = runif(1) < 0.4, registry_references = as.list(rep("x", sample(c(0, 0, 1, 2, 7), 1))), last_update_posted = rdate()) })
  pl <- lapply(seq_len(np), function(i) list(publication_date = rdate(), is_oa = runif(1) < 0.6))
  tj <- vapply(tl, function(z) paste0('{"conditions":[', if (length(z$conditions)) paste0('"', unlist(z$conditions), '"', collapse = ",") else "", '],"relevance":"', z$relevance,
    '","is_randomized":', b(z$is_randomized), ',"status":"', z$status, '","has_results":', b(z$has_results),
    ',"n_registry_references":', length(z$registry_references), ',"last_update_posted":', q(z$last_update_posted), "}"), "")
  pj <- vapply(pl, function(z) paste0('{"publication_date":', q(z$publication_date), ',"is_oa":', b(z$is_oa), "}"), "")
  syn <- c(syn, paste0('{"id":', id, ',"anchor":"', anchor, '","minimum_meta_ready_trials":', minready, ',"trials":[', paste(tj, collapse = ","),
    '],"publications":[', paste(pj, collapse = ","), '],"summary":', recount(tl, pl, anchor, minready), "}"))
}
cat('{"r":"', R.version.string, '","report":', real, ',"terms":[', paste0('"', terms, '"', collapse = ","), '],"synthetic":[\n', paste(syn, collapse = ",\n"), "\n]}\n", sep = "")
