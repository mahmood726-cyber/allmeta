# Rscript --vanilla reference.R   (run in this folder; needs metafor, netmeta, jsonlite)
# 1. Example network: maximum-likelihood fits of both models from metafor, an oracle that shares no code with the page.
# 2. The simulation's netmeta intervals (z and t-dist, DL and REML) against netmeta itself on 8 networks (check.json).
suppressMessages({ library(metafor); library(netmeta); library(jsonlite) })
d <- data.frame(trtA = c("A","B","B","B","C","B","B","A","A","B"), trtB = c("C","D","C","C","D","D","C","D","B","D"),
  yi = c(-0.18,-0.79,-0.1,-0.43,0.25,0.7,-0.43,-0.5,0,0.19), sei = c(0.44,0.33,0.4,0.44,0.1,0.44,0.1,0.13,0.44,0.24))
tr <- LETTERS[1:4]; X <- sapply(tr[-1], function(t) (d$trtB == t) - (d$trtA == t)); n <- nrow(d); p <- 3
a <- rma(yi, sei^2, mods = X, intercept = FALSE, data = d, method = "ML", control = list(threshold = 1e-12, maxiter = 10000))
m <- lm(d$yi ~ X - 1, weights = 1 / d$sei^2)
aicA <- -2 * as.numeric(logLik(a)) + 2 * (p + 1); aicM <- -2 * as.numeric(logLik(m)) + 2 * (p + 1)
out <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")), netmeta = as.character(packageVersion("netmeta")),
  rows = d, tau2ML = a$tau2, aicAdditive = aicA, aicMultiplicative = aicM, aicDiff = aicA - aicM)
if (file.exists("check.json")) {
  D <- fromJSON("check.json", simplifyVector = FALSE); mx <- 0
  for (g in D) { i <- unlist(g$i) + 1; j <- unlist(g$j) + 1; y <- unlist(g$y); v <- unlist(g$v)
    for (q in 1:4) { s <- list(c("DL","classic"), c("REML","classic"), c("DL","t-dist"), c("REML","t-dist"))[[q]]
      w <- suppressWarnings(netmeta(y, sqrt(v), tr[j], tr[i], seq_along(y), method.tau = s[1], method.random.ci = s[2], reference.group = "A"))
      for (r in seq_along(g$pairs)) { A <- tr[g$pairs[[r]][[1]] + 1]; B <- tr[g$pairs[[r]][[2]] + 1]; o <- g$out[[q]][[r]]
        mx <- max(mx, abs(w$TE.random[B, A] - o$e), abs((w$upper.random[B, A] - w$lower.random[B, A]) / 2 - o$h)) } } }
  out$netmetaCheck <- list(networks = length(D), intervals = length(D) * 24, maxAbsDifference = mx)
}
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, pretty = TRUE), "reference.json"); cat("tau2ML", a$tau2, "dAIC", out$aicDiff, "\n"); print(out$netmetaCheck)
