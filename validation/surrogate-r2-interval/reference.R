# Rscript reference.R  (run in this folder; needs metafor, Surrogate, jsonlite) -> reference.json
# For each data set: REML log-likelihood-ratio statistic of fixed correlations and the profile interval from metafor,
# and the R2 interval printed by Surrogate::TrialLevelMA.
library(metafor)
D <- jsonlite::fromJSON("datasets.json", simplifyVector = FALSE); g <- function(p, n) sapply(p, function(x) x[[n]]); out <- list()
for (i in seq_along(D)) {
  p <- D[[i]]; k <- length(p); s <- g(p, "s"); f <- g(p, "f"); a <- g(p, "seS"); b <- g(p, "seF"); r <- g(p, "rho")
  V <- bldiag(lapply(seq_len(k), function(j) matrix(c(a[j]^2, r[j] * a[j] * b[j], r[j] * a[j] * b[j], b[j]^2), 2)))
  d <- data.frame(y = as.vector(rbind(s, f)), trial = rep(seq_len(k), each = 2), o = factor(rep(c("s", "f"), k), c("s", "f")))
  fit <- function(rho = NA) { best <- NULL
    for (o in c("nlminb", "Nelder-Mead")) { m <- suppressWarnings(try(rma.mv(y, V, mods = ~ o - 1, random = ~ o | trial, struct = "UN", data = d, rho = rho, method = "REML",
        control = if (o == "nlminb") list(rel.tol = 1e-12) else list(optimizer = "optim", optmethod = o, reltol = 1e-12, maxit = 5000)), silent = TRUE))
      if (!inherits(m, "try-error") && (is.null(best) || logLik(m) > logLik(best))) best <- m }
    best }
  full <- fit(); rho0 <- c(-.5, 0, .5, .9); T <- sapply(rho0, function(x) 2 * as.numeric(logLik(full) - logLik(fit(x))))
  t <- Surrogate::TrialLevelMA(Alpha.Vector = s, Beta.Vector = f, N.Vector = g(p, "n"), Weighted = TRUE)$Trial.R2
  out[[i]] <- list(rho0 = rho0, T = T, surrogate = as.numeric(unlist(t[1, ])))
}
v <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")), Surrogate = as.character(packageVersion("Surrogate")))
writeLines(jsonlite::toJSON(list(versions = v, results = out), auto_unbox = TRUE, digits = NA, null = "null"), "reference.json")
