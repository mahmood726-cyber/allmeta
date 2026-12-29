suppressMessages(library(metafor)); suppressMessages(library(jsonlite))
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE); out <- list()
for (d in inp$datasets) for (m in unlist(inp$methods)) for (knha in c(FALSE, TRUE)) {
  key <- paste0(d$id, "|", m, "|", if (knha) "knha" else "z")
  fit <- tryCatch(suppressWarnings(rma(unlist(d$yi), unlist(d$vi), method = m, test = if (knha) "knha" else "z", control = list(threshold = 1e-10, maxiter = 1000))), error = function(e) NULL)
  out[[key]] <- if (is.null(fit) || !is.finite(fit$beta[1])) NULL else
    list(tau2 = fit$tau2, mu = as.numeric(fit$beta[1]), se = fit$se, ciLo = fit$ci.lb, ciHi = fit$ci.ub, Q = fit$QE)
  if (is.null(out[[key]])) out[key] <- list(NULL)
}
write_json(out, a[2], auto_unbox = TRUE, digits = NA, null = "null")
