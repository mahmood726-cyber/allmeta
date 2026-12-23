# Real meta-analyses: every metadat dataset with standard 2x2 arm counts, one analysis each, no hand-picking.
# Rule fixed before running: a dataset enters if it has event and total columns for two arms under one of the
# column-name sets below and 3 or more usable rows. All rows are pooled as they come (random effects, REML, RR and OR).
# Rscript real_data.R > real_data.json
suppressWarnings(suppressPackageStartupMessages({library(metafor); library(metadat); library(jsonlite)}))
sets <- list(c("ai","n1i","ci","n2i"), c("ai","n1","ci","n2"), c("tpos","tneg","cpos","cneg"), c("ai","bi","ci","di"),
             c("xt","nt","xc","nc"), c("e.e","n.e","e.c","n.c"), c("x1","n1","x2","n2"), c("xT2i","nT2i","xCi","nCi"), c("r1","n1","r2","n2"))
isCells <- c(FALSE, FALSE, TRUE, TRUE, FALSE, FALSE, FALSE, FALSE, FALSE)
nm <- sort(unique(sub(" .*", "", data(package = "metadat")$results[, "Item"])))
out <- list(); skipped <- character()
for (d in nm) {
  e <- new.env(); suppressWarnings(data(list = d, package = "metadat", envir = e)); x <- get(d, envir = e)
  hit <- if (is.data.frame(x)) which(vapply(sets, function(s) all(s %in% names(x)), NA)) else integer()
  if (!length(hit)) next
  s <- sets[[hit[1]]]; z <- x[s]
  if (!all(vapply(z, is.numeric, NA))) next
  names(z) <- c("a", "b", "c", "d"); if (!isCells[hit[1]]) { z$b <- z$b - z$a; z$d <- z$d - z$c }
  z <- z[stats::complete.cases(z) & z$a >= 0 & z$b >= 0 & z$c >= 0 & z$d >= 0 & (z$a + z$c) > 0, ]
  if (nrow(z) < 3) next
  for (m in c("RR", "OR")) {
    es <- escalc(measure = m, ai = a, bi = b, ci = c, di = d, data = z)
    f <- tryCatch(rma(yi, vi, data = es, method = "REML", control = list(maxiter = 1000)), error = function(err) NULL)
    if (is.null(f)) { skipped <- c(skipped, paste(d, m)); next }
    p0 <- sum(z$c) / sum(z$c + z$d); if (p0 <= 0) next
    n <- power.prop.test(p1 = p0, p2 = .75 * p0, power = .8, tol = 1e-10)$n
    out[[length(out) + 1]] <- data.frame(dataset = d, type = m, k = nrow(z), N = sum(z), p0 = p0, est = exp(f$b[1]),
      lo = exp(f$ci.lb), hi = exp(f$ci.ub), size = sum(z) / (2 * n), ratio = exp(f$ci.ub - f$ci.lb))
  }
}
cat(toJSON(list(metadat = as.character(packageVersion("metadat")), metafor = as.character(packageVersion("metafor")),
  skipped = skipped, rows = do.call(rbind, out)), digits = 8, pretty = TRUE, auto_unbox = TRUE))
