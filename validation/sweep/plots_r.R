suppressMessages(library(metafor)); suppressMessages(library(jsonlite))
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE); out <- list()
for (d in inp$datasets) for (m in unlist(inp$methods)) {
  key <- paste0(d$id, "|", m, "|w"); yi <- unlist(d$yi); vi <- unlist(d$vi)
  fit <- tryCatch(suppressWarnings(rma(yi, vi, method = m, control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))), error = function(e) NULL)
  if (is.null(fit) || !is.finite(fit$beta[1])) { out[key] <- list(NULL); next }
  w <- weights(fit)  # percent
  z <- qnorm(0.975); se0 <- sqrt(vi[1])
  out[[key]] <- list(weight = sum(w^2), lo = as.numeric(fit$beta[1]) - z * fit$se, hi = as.numeric(fit$beta[1]) + z * fit$se,
                     est = as.numeric(fit$beta[1]), dens = dnorm(yi[1] + se0, yi[1], se0))
}
write_json(out, a[2], auto_unbox = TRUE, digits = NA, null = "null")
