# [B3/B17] Double-zero (and double-all) studies in two-by-two mode: one study set for every test.
# Run from the repository root:  Rscript pubbias-tests/validate/b3-double-zero.R
# Writes pubbias-tests/validate/b3-double-zero.json, read by hub/shared/tests/pubbias-double-zero.spec.mjs.
#
# Rule checked here: meta::metabin's default (allstudies = FALSE) excludes a study with no events in
# either group, or with events in every participant of both groups, and every metabias() method then
# runs on the same k studies. metafor's escalc(drop00 = TRUE) removes the same studies, so Begg
# (ranktest), trim-and-fill and Thompson-Sharp (regtest model = "rma") are pinned on that set.
# Contrast also recorded: with allstudies = TRUE, metabin keeps them (log OR 0 after the 0.5
# correction) and Egger/Begg use k + 2 while Peters/Harbord still use k: the inconsistency B17 names.
suppressMessages({ library(metafor); library(meta) })
out_path <- file.path("pubbias-tests", "validate", "b3-double-zero.json")
num <- function(x) unname(as.numeric(x))
one <- function(d) {
  mb <- metabin(e1, n1, e2, n2, data = d, sm = "OR", method = "Inverse")            # allstudies = FALSE
  mball <- metabin(e1, n1, e2, n2, data = d, sm = "OR", method = "Inverse", allstudies = TRUE)
  es <- escalc("OR", ai = e1, n1i = n1, ci = e2, n2i = n2, data = d, drop00 = TRUE)
  keep <- !is.na(es$yi)
  stopifnot(identical(keep, !is.na(mb$TE)))                                         # same study set in both packages
  es <- es[keep, ]
  fit <- rma(yi, vi, data = es, method = "REML")
  eg_meta <- suppressWarnings(metabias(mb, method.bias = "Egger", k.min = 3))
  eg_mf <- regtest(fit, model = "lm", predictor = "sei")
  rk <- ranktest(es$yi, es$vi)
  tf <- trimfill(fit, estimator = "L0")
  ts <- regtest(fit, model = "rma", predictor = "sei")
  pe <- suppressWarnings(metabias(mb, method.bias = "Peters", k.min = 3))
  ha <- suppressWarnings(metabias(mb, method.bias = "Harbord", k.min = 3))
  egall <- metabias(mball, method.bias = "Egger", k.min = 3)
  peall <- metabias(mball, method.bias = "Peters", k.min = 3)
  stopifnot(abs(num(eg_meta$statistic) - eg_mf$zval) < 1e-10)                       # meta Egger == metafor regtest lm
  list(
    input = lapply(seq_len(nrow(d)), function(i) as.list(d[i, ])),
    k_input = nrow(d), k_used = sum(keep), excluded_lines = which(!keep),
    yi = num(es$yi), vi = num(es$vi),
    egger = list(statistic = num(eg_meta$statistic), p = num(eg_meta$p.value), k = sum(keep), source = "meta::metabias(metabin(), method.bias='Egger') == metafor::regtest(rma(escalc(drop00=TRUE)), model='lm')"),
    begg = list(tau = num(rk$tau), p = num(rk$pval), k = sum(keep), source = "metafor::ranktest(yi, vi) on escalc(drop00=TRUE)"),
    trimfill = list(k0 = num(tf$k0), est = num(tf$beta), se = num(tf$se), k = sum(keep), source = "metafor::trimfill(rma(REML), estimator='L0')"),
    thompson = list(statistic = num(ts$zval), p = num(ts$pval), k = sum(keep), source = "metafor::regtest(rma(REML), model='rma', predictor='sei')"),
    peters = list(statistic = num(pe$statistic), p = num(pe$p.value), k = sum(keep), source = "meta::metabias(metabin(), method.bias='Peters')"),
    harbord = list(statistic = num(ha$statistic), p = num(ha$p.value), k = sum(keep), source = "meta::metabias(metabin(), method.bias='Harbord')"),
    contrast_allstudies_true = list(k = mball$k, egger_statistic = num(egall$statistic), egger_p = num(egall$p.value),
                                    peters_statistic = num(peall$statistic), peters_p = num(peall$p.value))
  )
}
two_double_zero <- data.frame(e1 = c(12, 8, 20, 5, 15, 3, 25, 0, 0), n1 = c(150, 90, 220, 60, 180, 40, 300, 50, 30),
                              e2 = c(18, 14, 35, 10, 22, 9, 32, 0, 0), n2 = c(150, 90, 220, 60, 180, 40, 300, 50, 35))
# one double-zero (line 3), one all-events-in-both-groups (line 6), one single-zero study kept with the 0.5 correction (line 8)
mixed <- data.frame(e1 = c(12, 8, 0, 5, 15, 40, 25, 0, 30), n1 = c(150, 90, 45, 60, 180, 40, 300, 70, 210),
                    e2 = c(18, 14, 0, 10, 22, 40, 32, 4, 41), n2 = c(150, 90, 45, 60, 180, 40, 300, 70, 205))
res <- list(
  generated_by = "pubbias-tests/validate/b3-double-zero.R",
  r_version = R.version.string, metafor = as.character(packageVersion("metafor")), meta = as.character(packageVersion("meta")),
  rule = "Exclude studies with no events in either group or events in every participant of both groups, before every test (meta::metabin default allstudies=FALSE; metafor escalc drop00=TRUE).",
  datasets = list(two_double_zero = one(two_double_zero), mixed = one(mixed))
)
writeLines(jsonlite::toJSON(res, auto_unbox = TRUE, digits = NA, pretty = TRUE), out_path, useBytes = TRUE)
cat("wrote", out_path, "\n")
for (nm in names(res$datasets)) { x <- res$datasets[[nm]]; cat(nm, ": k", x$k_input, "->", x$k_used, " Egger", x$egger$statistic, " Peters", x$peters$statistic, " Harbord", x$harbord$statistic, " allstudies=TRUE Egger", x$contrast_allstudies_true$egger_statistic, "\n") }
