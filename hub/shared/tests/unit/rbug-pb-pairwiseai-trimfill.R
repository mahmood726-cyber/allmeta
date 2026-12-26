# Reference for rbug-pb-pairwiseai-trimfill.test.mjs (webR, R 4.5.1, metafor 4.8-0).
# For each data set of rbug-pb-pairwiseai-trimfill.json (te, se):
#   x <- rma(te, sei = se, method = "REML")
#   t <- trimfill(x, estimator = "L0")   # and estimator = "R0"
#   c(t$k0, t$side, t$beta[1])
library(metafor)
d <- jsonlite::fromJSON("rbug-pb-pairwiseai-trimfill.json", simplifyVector = FALSE)
for (s in d) { te <- unlist(s$te); se <- unlist(s$se); x <- rma(te, sei = se, method = "REML")
  for (e in c("L0", "R0")) { t <- trimfill(x, estimator = e); cat(s$id, e, t$k0, t$side, sprintf("%.12g", t$beta[1]), "\n") } }
