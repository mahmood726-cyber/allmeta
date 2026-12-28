# Simulated arms only; independent base-R checks of imported effects and variances.
# Run from the repository root with R 4.6.0.
binary <- function(scale, zero = FALSE) {
  e <- if (zero) c(0, 12) else c(10, 20)
  n <- c(100, 100)
  cc <- if (any(e == 0 | e == n)) 0.5 else 0
  a <- e + cc
  b <- n - e + cc
  if (scale == "OR") {
    y <- log((a[1] / b[1]) / (a[2] / b[2]))
    v <- sum(1 / a + 1 / b)
  } else {
    y <- log((a[1] / (a[1] + b[1])) / (a[2] / (a[2] + b[2])))
    v <- sum(1 / a - 1 / (a + b))
  }
  data.frame(case = paste0(scale, if (zero) "-zero" else ""), te = y, se = sqrt(v), variance = v)
}
n <- c(30, 40); m <- c(5, 4); sd <- c(2, 3)
df <- sum(n) - 2
sp <- sqrt(sum((n - 1) * sd^2) / df)
J <- exp(lgamma(df / 2) - log(df / 2) / 2 - lgamma((df - 1) / 2))
g <- J * diff(rev(m)) / sp
mdv <- sum(sd^2 / n)
smdv <- sum(1 / n) + g^2 / (2 * sum(n))
result <- rbind(binary("OR"), binary("RR"), binary("OR", TRUE), binary("RR", TRUE),
  data.frame(case = "MD", te = m[1] - m[2], se = sqrt(mdv), variance = mdv),
  data.frame(case = "SMD", te = g, se = sqrt(smdv), variance = smdv))
write.table(result, "multi-outcome-nma/tests/shared-list-reference.csv", sep = ",", row.names = FALSE)
print(result, digits = 15)
