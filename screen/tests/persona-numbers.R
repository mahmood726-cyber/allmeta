# Run from the repository root after SCREEN_PERSONA_NUMBERS=1 node --test
# --test-isolation=none screen/tests/persona_fixes.test.cjs.
# All inputs are synthetic or the repository's shipped model metadata.
stopifnot(requireNamespace("jsonlite", quietly = TRUE))
x <- jsonlite::fromJSON("screen/tests/persona-numbers.json", simplifyVector = FALSE)
near <- function(a, b) stopifnot(isTRUE(all.equal(a, b, tolerance = 1e-12)))
weights <- paste(readLines("screen/assets/rct-classifier-weights-v1.js", warn = FALSE), collapse = "\n")
weights <- sub("^[^{]*", "", weights)
weights <- sub("[^}]*$", "", weights)
meta <- jsonlite::fromJSON(weights)$meta
stopifnot(meta$n_test == 799, grepl(paste0("held-out n=", meta$n_test), x$rctLabel, fixed = TRUE))
for (cv in x$cv) {
  scores <- vapply(cv$predictions, function(p) p[[1]], numeric(1))
  labels <- vapply(cv$predictions, function(p) p[[2]], numeric(1))
  positive <- scores[labels == 1]; negative <- scores[labels == 0]
  auc <- mean(outer(positive, negative, ">") + 0.5 * outer(positive, negative, "=="))
  near(cv$auc, auc)
  near(cv$n, length(labels))
  near(cv$folds, min(5, length(positive), length(negative)))
  stopifnot(grepl(paste0(cv$folds, "-fold CV AUC ", sprintf("%.2f", auc)), cv$message, fixed = TRUE))
}
for (case in x$keywords) {
  count <- function(text, term) {
    pattern <- paste0("(?<![\\p{L}\\p{N}\\p{M}_])", term, "(?![\\p{L}\\p{N}\\p{M}_])")
    hits <- gregexpr(pattern, text, perl = TRUE, ignore.case = TRUE)[[1]]
    sum(hits > 0)
  }
  score <- sum(vapply(case$include, function(t) 3 * count(case$title, t) + count(case$abstract, t), numeric(1))) -
    sum(vapply(case$exclude, function(t) 6 * count(case$title, t) + 2 * count(case$abstract, t), numeric(1)))
  near(case$score, score)
}
# Synthetic two-stage case: a title exclusion and an unretrieved report stay
# outside the final full-text agreement table, just as on the page.
for (stage in x$stages) {
  ft <- stage$stage == "ft"
  near(stage$counts$identified, if (ft) 3 else 4)
  near(stage$counts$screened, if (ft) 2 else 4)
  near(stage$counts$included, if (ft) 1 else 3)
  near(stage$counts$excluded, 1)
  near(stage$counts$undecided, if (ft) 1 else 0)
  near(stage$agreement$n, if (ft) 2 else 4)
  near(stage$agreement$kappa, 1)
}
# Independently recompute all existing archived R/irr rating fixtures with base R.
ref <- jsonlite::fromJSON("hub/shared/tests/unit/screening-kappa-r-validation.json", simplifyVector = FALSE)
for (case in ref$cases) {
  a <- unlist(case$r1); b <- unlist(case$r2); categories <- union(a, b)
  tab <- table(factor(a, levels = categories), factor(b, levels = categories))
  po <- sum(diag(tab)) / sum(tab)
  pe <- sum(rowSums(tab) * colSums(tab)) / sum(tab)^2
  if (is.null(case$kappa)) stopifnot(abs(1 - pe) < 1e-12)
  else near(case$kappa, (po - pe) / (1 - pe))
}
cat(R.version.string, "\n")
cat("PASS: held-out n=799; CV folds, evaluated n and AUC; keyword scores; stage counts/agreement; 60 archived kappa fixtures.\n")
