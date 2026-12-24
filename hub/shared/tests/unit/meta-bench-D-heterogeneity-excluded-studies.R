# Reference values for meta-bench-D-heterogeneity-excluded-studies.test.mjs.
# Register of faults reported for R package meta (9.0-0), rows 6, 7, 8, 19, 20, 27, 46-48, 101, 108: heterogeneity
# intervals and the IQWiG6 Hartung-Knapp rule when a study is excluded or missing, tests against a non-zero null.
# The correct value for "study excluded" is the analysis of the data set without that study (metagen on the subset).
# Run: Rscript meta-bench-D-heterogeneity-excluded-studies.R > ../fixtures/meta-bench-D-heterogeneity-excluded-studies.json
# (made with meta 8.3-0 and metafor 4.8-0 on R 4.5.1 in webR; META_BENCH_OUT=<file> writes the file instead of stdout).
suppressMessages(library(meta))
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0("[", paste(vapply(x, js, ""), collapse = ","), "]"))
    return(paste0("{", paste(sprintf("\"%s\":%s", names(x), vapply(x, js, "")), collapse = ","), "}"))
  }
  f <- function(v) if (is.character(v)) sprintf("\"%s\"", gsub("\"", "\\\\\"", v)) else if (is.logical(v)) ifelse(is.na(v), "null", ifelse(v, "true", "false")) else ifelse(is.na(v) | !is.finite(v), "null", sprintf("%.17g", v))
  if (length(x) == 1) return(f(x))
  paste0("[", paste(f(x), collapse = ","), "]")
}
ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
# the register's test data
y  <- c(.3, -.2, .5, .1, .45, -.4, .8, .22, .05); se <- c(.2, .3, .15, .25, .1, .35, .28, .2, .18)
g  <- rep(c("a", "b", "c"), each = 3)
het <- function(m) list(k = m$k, Q = m$Q, tau2 = c(m$tau2, m$lower.tau2, m$upper.tau2), I2 = c(m$I2, m$lower.I2, m$upper.I2), H = c(m$H, m$lower.H, m$upper.H),
                        Rb = c(m$Rb, m$lower.Rb, m$upper.Rb), random = c(m$TE.random, m$seTE.random, m$lower.random, m$upper.random, m$statistic.random, m$pval.random),
                        common = c(m$TE.common, m$seTE.common, m$lower.common, m$upper.common, m$statistic.common, m$pval.common))
G <- function(...) metagen(y, se, method.tau = "REML", method.tau.ci = "QP", control = ctl, ...)
yNA <- y; yNA[1] <- NA
rows_6_7 <- list(y = y, se = se, excluded = 5, missing = 1,
  meta_exclude = het(G(exclude = 5)), dropped = het(metagen(y[-5], se[-5], method.tau = "REML", method.tau.ci = "QP", control = ctl)),
  meta_missing = het(metagen(yNA, se, method.tau = "REML", method.tau.ci = "QP", control = ctl)), dropped_missing = het(metagen(y[-1], se[-1], method.tau = "REML", method.tau.ci = "QP", control = ctl)))
# row 8: the register's IQWiG6 data, study 6 excluded
zy <- c(.2859, .1605, -.1751, -.6484, -.3961, 3); zs <- c(.3373, .2799, .373, .2681, .3267, .1)
iq <- function(yy, ss, method, adhoc, ...) { m <- metagen(yy, ss, method.random.ci = "HK", adhoc.hakn.ci = adhoc, method.tau = method, method.tau.ci = "QP", control = ctl, ...); c(m$TE.random, m$lower.random, m$upper.random, m$seTE.random) }
row_8 <- list(y = zy, se = zs, excluded = 6)
for (method in c("DL", "REML", "PM")) for (adhoc in c("", "se", "ci", "IQWiG6"))
  row_8[[paste0(method, "|", if (adhoc == "") "HK" else paste0("HK-", adhoc))]] <- list(meta_exclude = iq(zy, zs, method, adhoc, exclude = 6), dropped = iq(zy[-6], zs[-6], method, adhoc))
# row 27: Hartung-Knapp prediction interval with the ad hoc correction (q < 1 in these data)
hy <- c(.1, .12, .11, .13, .1); hs <- c(.2, .3, .25, .2, .3)
pi <- function(mp, adhoc) { m <- metagen(hy, hs, method.tau = "REML", prediction = TRUE, method.predict = mp, adhoc.hakn.pi = adhoc, control = ctl); c(m$lower.predict, m$upper.predict) }
row_27 <- list(y = hy, se = hs, V = pi("V", ""), HTS = pi("HTS", ""), HK = pi("HK", ""), HK_se = pi("HK", "se"))
# rows 14-20: test against a null value of 0.3 (classic and Hartung-Knapp), where meta 8.3-0 is right
nul <- function(ci, null) { m <- metagen(y, se, method.tau = "REML", method.random.ci = ci, null.effect = null, control = ctl)
  c(m$statistic.common, m$pval.common, m$statistic.random, m$pval.random, m$TE.common, m$seTE.common, m$TE.random, m$seTE.random) }
null_effect <- list(null = 0.3, classic = nul("classic", 0.3), HK = nul("HK", 0.3), classic0 = nul("classic", 0), HK0 = nul("HK", 0))
# row 19 and neighbours: subgroups with a common tau^2, study 5 excluded (metagen is right here; it is the reference)
sg <- function(m) list(tau2 = m$tau2.resid, Qb = m$Q.b.random, pQb = m$pval.Q.b.random, TE = as.numeric(m$TE.random.w), se = as.numeric(m$seTE.random.w), lower = as.numeric(m$lower.random.w), upper = as.numeric(m$upper.random.w), k = as.numeric(m$k.w))
subgroups <- list(g = g, excluded = 5)
dall <- data.frame(y = y, se = se, g = g); d5 <- dall[-5, ]   # data = keeps meta's own argument lookup out of the picture
for (method in c("DL", "REML", "PM")) for (ci in c("classic", "HK")) for (tc in c(TRUE, FALSE))
  subgroups[[paste(method, ci, if (tc) "common" else "separate", sep = "|")]] <- list(
    meta_exclude = tryCatch(sg(metagen(y, se, subgroup = g, data = dall, exclude = 5, method.tau = method, tau.common = tc, method.random.ci = ci, control = ctl)),
      error = function(e) list(error = gsub("\\s+", " ", conditionMessage(e)))),   # meta 8.3-0 stops here when tau.common = TRUE
    dropped = sg(metagen(y, se, subgroup = g, data = d5, method.tau = method, tau.common = tc, method.random.ci = ci, control = ctl)))
# random neighbours: k = 3..12, one study left out
set.seed(20261224); neighbours <- list()
for (i in 1:30) {
  k <- sample(3:12, 1); ss <- round(runif(k, .05, .6), 3); yy <- round(rnorm(k, .2, .3) + rnorm(k, 0, ss), 3); out <- sample(k, 1)
  one <- function(ci, adhoc, mp, ap) { m <- metagen(yy[-out], ss[-out], method.tau = "REML", method.tau.ci = "QP", method.random.ci = ci, adhoc.hakn.ci = adhoc, prediction = TRUE, method.predict = mp, adhoc.hakn.pi = ap, control = ctl)
    c(het(m), list(predict = c(m$lower.predict, m$upper.predict))) }
  neighbours[[i]] <- list(y = yy, se = ss, excluded = out, classic = one("classic", "", "V", ""), HK = one("HK", "", "HK", ""), HK_se = one("HK", "se", "HK", "se"), HK_ci = one("HK", "ci", "HTS", ""), HK_IQWiG6 = one("HK", "IQWiG6", "V", ""))
}
json <- js(list(provenance = list(R = R.version.string, meta = as.character(packageVersion("meta")), metafor = as.character(packageVersion("metafor")), seed = 20261224),
  rows_6_7 = rows_6_7, row_8 = row_8, row_27 = row_27, null_effect = null_effect, subgroups = subgroups, neighbours = neighbours))
out <- Sys.getenv("META_BENCH_OUT"); if (nzchar(out)) writeLines(json, out) else cat(json, "\n")
