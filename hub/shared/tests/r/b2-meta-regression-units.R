# B2/B6 R reference: metafor ML fits of the pinned plus corpus at outcome scale c = 1e-3, with the
# unit-free threshold 1e-12*max(harmonic mean of v, var(y)) used by the fixed page.
# Run from the worktree root: Rscript hub/shared/tests/r/b2-meta-regression-units.R
suppressMessages(library(metafor)); library(jsonlite)
corpus <- fromJSON('meta-regression/validate/plus/corpus.json', simplifyVector = FALSE)
s <- 1e-3; out <- list()
for (cfg in corpus) {
  y <- unlist(cfg$yi) * s; v <- unlist(cfg$vi) * s^2
  Z <- do.call(rbind, lapply(cfg$mods, function(r) unlist(r)))
  X <- if (isTRUE(cfg$interaction)) cbind(Z, Z[,1] * Z[,2]) else Z
  thr <- 1e-12 * max(length(v) / sum(1 / v), var(y))
  fit <- function(M) rma(yi = y, vi = v, mods = M, method = 'ML', test = 'z', control = list(threshold = thr, maxiter = 10000, stepadj = .5))
  r <- tryCatch({
    full <- fit(X); red <- if (isTRUE(cfg$interaction)) fit(X[, -ncol(X), drop = FALSE]) else fit(X[, 1, drop = FALSE])
    list(id = cfg$id, status = 'ok', tau2 = full$tau2, beta = as.numeric(full$b), LRT = as.numeric(anova(red, full)$LRT))
  }, error = function(e) list(id = cfg$id, status = 'refused', reason = conditionMessage(e)))
  out[[length(out) + 1]] <- r
}
cat(toJSON(list(provenance = list(R = R.version.string, metafor = as.character(packageVersion('metafor')), scale = s,
  threshold = '1e-12*max(k/sum(1/v), var(y))'), fits = out), auto_unbox = TRUE, digits = NA), '\n')
