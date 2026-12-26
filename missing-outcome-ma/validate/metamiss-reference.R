# Reference results for the missing-outcome page: metasens::metamiss on five data sets.
#
#   Rscript missing-outcome-ma/validate/metamiss-reference.R          # writes metamiss-reference.json here
#
# Needs R packages meta, metasens and metadat. The saved file was made with the versions written
# into it (see "versions"). Unit test: hub/shared/tests/unit/missing-outcome-metamiss.test.mjs.
suppressPackageStartupMessages({ library(meta); library(metasens); library(metadat) })

# Minimal JSON writer (no jsonlite needed): numbers at 17 significant digits; NaN, Inf and NA as strings.
to_json <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, to_json, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, to_json, ""), collapse = ","), "]"))
  }
  one <- function(v) {
    if (is.character(v)) return(paste0('"', gsub('"', '\\\\"', v), '"'))
    if (is.logical(v)) return(if (is.na(v)) '"NA"' else if (v) "true" else "false")
    if (is.na(v) && !is.nan(v)) return('"NA"')
    if (is.nan(v)) return('"NaN"')
    if (is.infinite(v)) return(if (v > 0) '"Inf"' else '"-Inf"')
    sprintf("%.17g", v)
  }
  if (length(x) == 1 && is.null(attr(x, "vec"))) return(one(x))
  paste0("[", paste(vapply(x, one, ""), collapse = ","), "]")
}
vec <- function(x) { x <- as.vector(x); attr(x, "vec") <- TRUE; x }   # force a JSON array, also for length 1

mk <- function(label, m) data.frame(label = label, ee = m[, 1], ne = m[, 2], me = m[, 3], ec = m[, 4], nc = m[, 5], mc = m[, 6], stringsAsFactors = FALSE)

# 1. Antidepressants against placebo in primary care (metadat::dat.linde2015, Linde et al. 2015):
#    two-arm rows with placebo as one arm and complete counts. Events = responders,
#    missing = lost to follow-up, observed = randomised minus lost.
d <- dat.linde2015
d <- d[d$treatment3 == "" | is.na(d$treatment3), ]
d <- d[d$treatment2 == "Placebo", ]
d <- d[complete.cases(d[, c("n1", "resp1", "loss1", "n2", "resp2", "loss2")]), ]
d <- d[d$resp1 <= d$n1 - d$loss1 & d$resp2 <= d$n2 - d$loss2, ]
linde <- mk(paste(d$author, d$year), cbind(d$resp1, d$n1 - d$loss1, d$loss1, d$resp2, d$n2 - d$loss2, d$loss2))

# 2. The two-study example in the metasens manual (?metamiss).
manual <- mk(c("Beasley", "Selman"), rbind(c(29, 47, 22, 20, 34, 34), c(17, 18, 11, 7, 11, 18)))

# 3. Seventeen trials with few events in the control arm and uneven loss (test data).
seventeen <- mk(paste0("T", 1:17), rbind(
  c(25, 50, 2, 18, 51, 0), c(29, 47, 22, 20, 34, 34), c(12, 29, 1, 2, 30, 1), c(3, 12, 0, 0, 12, 0),
  c(10, 21, 0, 3, 22, 0), c(11, 19, 0, 1, 15, 0), c(7, 25, 1, 4, 25, 1), c(8, 17, 0, 3, 13, 0),
  c(19, 64, 2, 14, 64, 2), c(1, 10, 0, 0, 10, 0), c(11, 34, 3, 0, 13, 0), c(20, 29, 0, 2, 11, 0),
  c(17, 18, 11, 7, 11, 18), c(4, 14, 0, 0, 13, 1), c(2, 16, 0, 0, 7, 1), c(11, 12, 0, 1, 12, 0), c(9, 29, 1, 0, 29, 1)))

# 4. Edge cases: zero events, an arm in which everyone had the event, no missing in one arm.
edge <- mk(paste0("E", 1:4), rbind(c(0, 10, 2, 1, 10, 0), c(5, 5, 1, 2, 6, 2), c(10, 20, 0, 0, 20, 4), c(3, 12, 3, 6, 12, 1)))

# 5. No missing data at all: every strategy must return the available-case result.
nomiss <- mk(paste0("N", 1:5), rbind(c(12, 60, 0, 20, 61, 0), c(5, 40, 0, 9, 38, 0), c(30, 150, 0, 41, 148, 0), c(8, 25, 0, 7, 27, 0), c(14, 90, 0, 25, 88, 0)))

sets <- list(linde2015 = linde, manual = manual, seventeen = seventeen, edge = edge, nomiss = nomiss)

pooled <- function(r) list(
  TE = vec(r$TE), seTE = vec(r$seTE), lower = vec(r$lower), upper = vec(r$upper),
  k = r$k, TE.common = r$TE.common, seTE.common = r$seTE.common, lower.common = r$lower.common, upper.common = r$upper.common,
  pval.common = r$pval.common, TE.random = r$TE.random, seTE.random = r$seTE.random, lower.random = r$lower.random,
  upper.random = r$upper.random, pval.random = r$pval.random, tau2 = r$tau2, Q = r$Q, df.Q = r$df.Q, pval.Q = r$pval.Q, I2 = r$I2,
  lower.predict = r$lower.predict, upper.predict = r$upper.predict)

one <- function(dat, sm, method, IMOR.e = NULL, IMOR.c = NULL, small = "desirable", tau = "REML", ci = "classic", level = 0.95) {
  m <- suppressWarnings(metabin(ee, ne, ec, nc, data = dat, studlab = label, sm = sm, method.tau = tau, method.random.ci = ci,
    level = level, level.ma = level, level.predict = level, prediction = TRUE))
  if (method == "AC") r <- suppressWarnings(metagen(m$TE, m$seTE, sm = sm, method.tau = tau, method.random.ci = ci, level = level,
    level.ma = level, level.predict = level, prediction = TRUE))
  else if (method == "IMOR") r <- suppressWarnings(metamiss(m, dat$me, dat$mc, IMOR.e = IMOR.e, IMOR.c = IMOR.c, small.values = small))
  else r <- suppressWarnings(metamiss(m, dat$me, dat$mc, method.miss = method, small.values = small))
  out <- pooled(r)
  out$opts <- list(sm = sm, method = method, imorE = IMOR.e, imorC = IMOR.c, smallValues = small, tau2Method = tau, hk = (ci == "HK"), level = level)
  out
}

cases <- list()
add <- function(id, ...) cases[[length(cases) + 1]] <<- c(list(set = id), one(sets[[id]], ...))
for (id in names(sets)) for (sm in c("OR", "RR", "RD")) {
  for (method in c("AC", "0", "1", "pc", "pe", "p", "b", "w", "GH")) add(id, sm, method)
  add(id, sm, "IMOR", 2, 0.5); add(id, sm, "IMOR", 0.5, 2); add(id, sm, "IMOR", 3, 3); add(id, sm, "IMOR", 1, 1)
}
for (id in c("linde2015", "seventeen")) for (sm in c("OR", "RR", "RD")) {
  add(id, sm, "b", small = "undesirable"); add(id, sm, "w", small = "undesirable")
  for (tau in c("DL", "PM", "ML")) add(id, sm, "IMOR", 2, 0.5, tau = tau)
  add(id, sm, "IMOR", 2, 0.5, ci = "HK"); add(id, sm, "pc", ci = "HK")
  add(id, sm, "IMOR", 2, 0.5, level = 0.9); add(id, sm, "GH", level = 0.9); add(id, sm, "GH", level = 0.99)
}

res <- list(
  versions = list(R = R.version.string, meta = as.character(packageVersion("meta")), metasens = as.character(packageVersion("metasens")),
    metadat = as.character(packageVersion("metadat"))),
  sets = lapply(sets, function(s) lapply(seq_len(nrow(s)), function(i) as.list(s[i, ]))),
  cases = cases)
out <- Sys.getenv("ALM_OUT", "metamiss-reference.json")
writeLines(to_json(res), out)
cat("wrote", out, "with", length(cases), "cases\n")
