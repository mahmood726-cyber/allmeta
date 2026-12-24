# The calculation of orchaRd::r2_ml(model, boot = n), written with metafor alone, against parametric.cjs on the same simulated effects.
# Rscript check-parametric.R   (from this folder; needs metafor, jsonlite, node)
suppressMessages(library(metafor))
r2 <- function(m) { f <- var(as.numeric(m$b[, 1] %*% t(m$X))); f / (f + sum(m$sigma2)) }
set.seed(14); sets <- list(); R <- NULL
for (k in c(10, 20, 40)) for (b in c(0, 0.35)) {
  v <- runif(k, 0.01, 0.4); x <- rnorm(k); y <- 0.3 + b * x + rnorm(k, 0, sqrt(0.08 + v)); d <- data.frame(y, v, x, id = 1:k)
  go <- function(z) { d$z <- z; r2(rma.mv(z, v, mods = ~ x, random = ~ 1 | id, data = d)) }
  m <- rma.mv(y, v, mods = ~ x, random = ~ 1 | id, data = d); Y <- as.matrix(simulate(m, nsim = 60))
  q <- apply(Y, 2, go); R <- rbind(R, c(r2(m), quantile(q, c(0.025, 0.975)))); sets[[length(sets) + 1]] <- list(y = y, x = x, v = v, Y = t(Y))
}
f <- tempfile(fileext = ".json"); jsonlite::write_json(sets, f, digits = NA)
J <- as.matrix(read.table(text = system2("node", c("parametric.cjs", "check", shQuote(f)), stdout = TRUE)))
print(round(cbind(R, J), 4)); cat("largest difference:", format(max(abs(R - J)), digits = 2), "\n")
