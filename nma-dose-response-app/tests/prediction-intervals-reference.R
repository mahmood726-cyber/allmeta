# Synthetic fixtures only. Run from the repository root with Rscript --vanilla.
hts <- function(id, y, se, alpha = 0.05) {
  w <- 1 / se^2
  q <- sum(w * (y - weighted.mean(y, w))^2)
  tau2 <- max(0, (q - (length(y) - 1)) / (sum(w) - sum(w^2) / sum(w)))
  wr <- 1 / (se^2 + tau2)
  mu <- weighted.mean(y, wr)
  scale <- sqrt(1 / sum(wr) + tau2)
  df <- length(y) - 2
  half <- qt(1 - alpha / 2, df) * scale
  data.frame(id, location = mu, scale, df, lower = mu - half, upper = mu + half,
             p01 = mu + qt(0.01, df) * scale, p975 = mu + qt(0.975, df) * scale)
}
refs <- rbind(
  hts("five", c(0.21, 0.55, -0.10, 0.40, 0.32), c(0.11, 0.25, 0.18, 0.32, 0.15)),
  hts("three", c(-0.4, 0.2, 0.8), c(0.1, 0.2, 0.3)),
  hts("homogeneous", rep(0.3, 5), c(0.11, 0.25, 0.18, 0.32, 0.15)),
  hts("large", rep(c(0.21, 0.55, -0.10, 0.40, 0.32), 24),
      rep(c(0.11, 0.25, 0.18, 0.32, 0.15), 24), 0.1)
)
write.csv(refs, "nma-dose-response-app/tests/prediction-intervals-r460.csv", row.names = FALSE)
cat(R.version.string, "\n")
print(refs, digits = 15)
