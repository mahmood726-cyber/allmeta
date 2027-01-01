# Run from the repository root. Synthetic two-arm network; base R only.
d <- read.csv("cinema/tests/pi-df-input.csv")
trts <- sort(unique(c(d$A, d$B)))
X <- sapply(trts[-1], function(t) as.numeric(d$B == t) - as.numeric(d$A == t))
w <- 1 / d$se^2
V <- solve(crossprod(X, w * X))
beta <- V %*% crossprod(X, w * d$est)
Q <- sum(w * (d$est - X %*% beta)^2)
df <- nrow(d) - ncol(X)
denom <- sum(w) - sum(diag(V %*% crossprod(X, w^2 * X)))
tau2 <- max(0, (Q - df) / denom)
wr <- 1 / (d$se^2 + tau2)
Vr <- solve(crossprod(X, wr * X))
br <- Vr %*% crossprod(X, wr * d$est)
k <- length(unique(d$study))
out <- list()
for (rule in c("residual", "k-2", "k-1", "z", "override")) {
  pidf <- switch(rule, residual = df, `k-2` = k - 2, `k-1` = k - 1, z = Inf, override = 3.5)
  tq <- if (is.infinite(pidf)) qnorm(.975) else qt(.975, pidf)
  for (i in seq_along(trts)) for (j in seq_along(trts)) if (i < j) {
    contrast <- as.numeric(trts[-1] == trts[i]) - as.numeric(trts[-1] == trts[j])
    est <- sum(contrast * br)
    se <- sqrt(drop(t(contrast) %*% Vr %*% contrast))
    half <- tq * sqrt(tau2 + se^2)
    out[[length(out) + 1]] <- data.frame(rule, comparison = paste(trts[i], "vs", trts[j]),
      piDf = pidf, tq, tau2, est, se, piLower = est - half, piUpper = est + half)
  }
}
write.table(do.call(rbind, out), "cinema/validate/pi-df-reference.tsv", sep = "\t", quote = FALSE, row.names = FALSE)
cat(R.version.string, "\nChecked synthetic network: residual df", df, "; studies", k, "\n")
