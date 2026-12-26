# Reference for hub/shared/tests/unit/crossed-ma-profile-limits.test.mjs (run in webR/R with metafor 4.8).
# Reads the data sets stored in profile-limits-reference.json (written as CSV with columns yi, vi, inner, outer).
library(metafor)
for (id in c("g1","g9","g11","g21","g28","g37","g43")) {
  d <- read.csv(paste0(id, ".csv"), stringsAsFactors = FALSE)
  res <- rma.mv(yi, vi, random = ~ inner | outer, struct = "HCS", data = d, method = "REML")
  print(id); print(confint(res, rho = 1))
  if (id == "g28") print(confint(res, tau2 = 4))
}
