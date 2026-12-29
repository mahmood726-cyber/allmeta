# Independent base-R weighted least squares for the page's synthetic sample.
# Run from the repository root with Rscript --vanilla, then run the Node test.
d <- read.csv("nma-dose-response-app/tests/fixtures/free-baseline-sample.csv")
trts <- c("DrugA", "DrugB", "DrugC")
shifts <- sapply(trts, function(t) min(d$dose[d$treatment == t & d$dose > 0]) / 2)
X <- model.matrix(~ 0 + factor(study), d)
for (t in trts) {
  indicator <- as.numeric(d$treatment == t)
  X <- cbind(X, indicator, indicator * log1p(d$dose / shifts[t]))
}
fit <- lm.wfit(X, d$effect, 1 / d$se^2)
stopifnot(fit$rank == ncol(X))
q <- sum((fit$residuals / d$se)^2)
grid <- seq(min(d$dose), max(d$dose), length.out = 81)
result <- do.call(rbind, lapply(seq_along(trts), function(j) {
  b <- fit$coefficients[length(unique(d$study)) + c(2*j-1, 2*j)]
  y <- b[1] + b[2] * log1p(grid / shifts[j])
  data.frame(treatment = trts[j], level = b[1], slope = b[2],
             target = b[1] + b[2] * log1p(20 / shifts[j]),
             auc = sum(diff(grid) * (head(y, -1) + tail(y, -1)) / 2),
             Q = q, df = nrow(d) - fit$rank)
}))
result <- rbind(result, data.frame(treatment = "Placebo", level = 0, slope = 0,
                                  target = 0, auc = 0, Q = q, df = nrow(d) - fit$rank))
write.csv(result, "nma-dose-response-app/tests/fixtures/free-baseline-r.csv", row.names = FALSE)
cat(R.version.string, "\n")
print(result, digits = 12, row.names = FALSE)
