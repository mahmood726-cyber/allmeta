# metasens comparison for missing binary outcome data entered on the allmeta page
# 'Missing outcome data' (missing-outcome-ma). Needs R packages meta and metasens.
library(meta)
library(metasens)

dat <- data.frame(
  study = c("Blashki 1971", "Barge-Schaapveld 2002", "Boyer Teil 1 1996", "Mynor-Wallis 1995", "Lepola 2003", "Hollyman 1988", "Brink 1984", "Williams 2000", "Harrer 1991", "Huebner 1993", "Schmidt 1989", "Witte 1995", "Koenig 1993", "Laakmann 1998"),
  events_e = c(20, 16, 55, 16, 183, 37, 15, 60, 35, 14, 10, 34, 32, 43),
  observed_e = c(27, 23, 71, 25, 297, 62, 18, 106, 53, 20, 18, 39, 49, 96),
  missing_e = c(8, 9, 40, 6, 17, 28, 9, 31, 7, 0, 2, 9, 6, 2),
  events_c = c(8, 12, 27, 9, 74, 23, 12, 43, 10, 9, 4, 25, 29, 16),
  observed_c = c(18, 26, 66, 12, 139, 64, 19, 119, 41, 19, 19, 36, 50, 46),
  missing_c = c(5, 5, 42, 18, 15, 24, 6, 21, 19, 1, 1, 13, 7, 3),
  stringsAsFactors = FALSE)

# Available cases (participants with a missing outcome left out)
m <- metabin(events_e, observed_e, events_c, observed_c, data = dat, studlab = study, sm = "RR",
  method.tau = "REML", method.random.ci = "classic", level = 0.95, level.ma = 0.95,
  level.predict = 0.95, prediction = TRUE)

# The selected assumption, evaluated using metasens conventions
res <- metamiss(m, missing_e, missing_c, IMOR.e = 2, IMOR.c = 2)
print(summary(res))

# Every fixed strategy
for (mm in c("0", "1", "pc", "pe", "p", "b", "w", "GH")) {
  r <- metamiss(m, missing_e, missing_c, method.miss = mm, small.values = "undesirable")
  cat(sprintf("%-3s common %.6f [%.6f, %.6f]  random %.6f [%.6f, %.6f]  tau2 %.6f\n", mm,
    r$TE.common, r$lower.common, r$upper.common, r$TE.random, r$lower.random, r$upper.random, r$tau2))
}

# Page result for the detailed assumption (log scale):
#   common effect  0.26947896906720464  SE 0.04351582244998876
#   random effects 0.3037538163038263  SE 0.06495762148300192  tau2 0.024563667394456368
# Note: metamiss replaces an infinite IMOR by 1e8; the page uses the exact limit.
# Saved-reference tests allow 1e-6 scaled error for missing = event, best case and worst case.
# For risk of the experimental arm with all events, R can return NaN where the page reports a finite limit.
