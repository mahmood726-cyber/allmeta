## pet-peese-r-validation.R - R reference for every number in the pet-peese results table,
## over the 169 published data sets of the pinned corpus (limit-ma/validate/corpus/corpus.json).
##   FE row     metafor::rma(yi, sei = sei, method = "FE")            estimate, SE, z CI, p
##   PET row    lm(yi ~ sei, weights = 1/sei^2)   intercept, SE, confint (t, k-2), p
##   PEESE row  lm(yi ~ I(sei^2), weights = 1/sei^2)   the same
##   rule       PEESE if the PET intercept's one-sided p (direction of the FE estimate,
##              t with k-2 df) is below alpha, else PET; at alpha 0.10 (default) and 0.05
##   trim-and-fill  metafor::trimfill(FE fit, estimator = L0 / R0 / Q0): k0, side, filled
##              estimate, SE, CI, p  (NA where metafor stops)
## Base R + metafor only (no jsonlite: the corpus is read with regular expressions).
##   Rscript pet-peese-r-validation.R [path/to/corpus.json] > pet-peese-r-validation.json
suppressPackageStartupMessages(library(metafor))
a <- commandArgs(trailingOnly = TRUE)
path <- if (length(a) && nzchar(a[1]) && file.exists(a[1])) a[1] else Sys.getenv("RH_CORPUS", "limit-ma/validate/corpus/corpus.json")
txt <- paste(readLines(path, warn = FALSE), collapse = " ")
grab <- function(key) regmatches(txt, gregexpr(paste0('"', key, '":\\s*\\[[^]]*\\]'), txt))[[1]]
vec <- function(s) as.numeric(strsplit(gsub("\\s", "", sub('^[^[]*\\[', "", sub("\\]$", "", s))), ",")[[1]])
ids <- sub('"$', "", sub('^"id":\\s*"', "", regmatches(txt, gregexpr('"id":\\s*"[^"]*"', txt))[[1]]))
tes <- grab("te"); ses <- grab("se")
stopifnot(length(ids) == length(tes), length(ids) == length(ses))
g <- function(x) ifelse(is.na(x), "null", formatC(x, digits = 15, format = "g"))
arr <- function(x) paste0("[", paste(g(x), collapse = ","), "]")
lmrow <- function(m, k) {
  s <- summary(m)$coefficients
  if (nrow(s) < 2) return(rep(NA_real_, 6))                     # slope not identified (lm drops it)
  ci <- confint(m)
  c(s[1, 1], s[1, 2], ci[1, 1], ci[1, 2], s[1, 4], s[1, 3])
}
cat("{\"_reference\":\"", R.version.string, ", metafor ", as.character(packageVersion("metafor")), "\",\n\"cases\":[\n", sep = "")
for (i in seq_along(ids)) {
  yi <- vec(tes[i]); sei <- vec(ses[i]); vi <- sei^2; k <- length(yi)
  fe <- rma(yi, sei = sei, method = "FE")
  pet <- lmrow(lm(yi ~ sei, weights = 1 / vi), k); peese <- lmrow(lm(yi ~ vi, weights = 1 / vi), k)
  tpet <- pet[6]
  p1 <- if (is.na(tpet)) NA else if (sign(coef(fe)) * tpet > 0 || (coef(fe) == 0 && tpet > 0)) pt(abs(tpet), k - 2, lower.tail = FALSE) else 0.5
  tf <- sapply(c("L0", "R0", "Q0"), function(est) {
    r <- tryCatch(suppressWarnings(trimfill(fe, estimator = est)), error = function(e) NULL)
    if (is.null(r)) rep(NA_real_, 7) else c(r$k0, if (r$side == "left") -1 else 1, coef(r), r$se, r$ci.lb, r$ci.ub, r$pval)
  })
  cat("{\"id\":\"", ids[i], "\",\"k\":", k,
      ",\"fe\":", arr(c(coef(fe), fe$se, fe$ci.lb, fe$ci.ub, fe$pval)),
      ",\"pet\":", arr(pet[1:5]), ",\"peese\":", arr(peese[1:5]), ",\"pet_p1\":", g(p1),
      ",\"L0\":", arr(tf[, 1]), ",\"R0\":", arr(tf[, 2]), ",\"Q0\":", arr(tf[, 3]),
      "}", if (i < length(ids)) "," else "", "\n", sep = "")
}
cat("]}\n")
