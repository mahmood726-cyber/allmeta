# Run in R with IPDfromKM installed (NOT run in the container that produced this PR: no R there, and IPDfromKM is not in the WebR repository).
#   Rscript benchmark/beyond-r/km-reconstruction/check-in-r.R
# Expected last line: MATCH 16/16 (R's reconstructed event counts equal the browser engine's, plain and calibrated).
library(IPDfromKM)
d <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)[1]))
cs <- read.csv(file.path(d, "r-cases", "cases.csv")); ok <- 0
for (i in seq_len(nrow(cs))) {
  cv <- read.csv(file.path(d, "r-cases", sprintf("curve%d.csv", cs$case[i])))
  prep <- preprocess(data.frame(t = cv$t, s = cv$s), totalpts = cs$N[i], maxy = 1)
  ev <- function(tot) sum(getIPD(prep, armID = 1, tot.events = tot)$IPD$status)
  p <- ev(cs$E[i]); c2 <- ev(cs$calibrated_tot[i])
  cat(sprintf("case %d: plain R %d vs JS %d | calibrated R %d vs JS %d (reported %d)\n", cs$case[i], p, cs$js_events_plain[i], c2, cs$js_events_calibrated[i], cs$E[i]))
  ok <- ok + (p == cs$js_events_plain[i]) + (c2 == cs$js_events_calibrated[i])
}
cat(sprintf("%s %d/%d\n", if (ok == 2 * nrow(cs)) "MATCH" else "MISMATCH", ok, 2 * nrow(cs)))
