# R side: leave-one-out PET and PEESE (weighted lm, as the page: lm(yi ~ sei, w = 1/sei^2), lm(yi ~ I(sei^2), w = 1/sei^2)),
# FE pool by metafor rma(method="FE"). Dropping each of the 37 studies in turn, plus the full set.
suppressMessages(library(metafor))
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
d <- read.csv("hackshaw1998.csv"); out <- NULL
for (drop in c(0, seq_len(nrow(d)))) {
  dd <- if (drop == 0) d else d[-drop, ]; w <- 1/dd$sei^2
  p <- summary(lm(yi ~ sei, data = dd, weights = w))$coefficients; q <- summary(lm(yi ~ I(sei^2), data = dd, weights = w))$coefficients
  fe <- rma(dd$yi, sei = dd$sei, method = "FE")
  out <- rbind(out, data.frame(drop = drop, fe = as.numeric(fe$beta), fe_se = fe$se, pet = p[1, 1], pet_se = p[1, 2], pet_p = p[1, 4],
                               peese = q[1, 1], peese_se = q[1, 2], peese_p = q[1, 4]))
}
print(head(out, 4), digits = 10); write.csv(out, "09_petpeese_loo_R.csv", row.names = FALSE)
