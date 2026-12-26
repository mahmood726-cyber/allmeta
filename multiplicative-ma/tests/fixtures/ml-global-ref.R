# ML reference for the global-maximum fixture: reads only the fixture inputs (yi, vi).
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
args <- commandArgs(TRUE); fx <- fromJSON(args[1], simplifyVector = FALSE)
pll <- function(yi, vi, t2) { w <- 1/(vi+t2); mu <- sum(w*yi)/sum(w); -0.5*sum(log(vi+t2)) - 0.5*sum(w*(yi-mu)^2) }
ctl <- list(tol = .Machine$double.eps^0.75, threshold = 1e-12, maxiter = 10000)
out <- list()
for (cs in fx$cases) {
  yi <- unlist(cs$yi); vi <- unlist(cs$vi); up <- diff(range(yi))^2
  # (1) independent grid + optimize in every local-max bracket
  g <- sort(unique(c(0, up * 10^seq(-14, 0, length.out = 30001))))
  L <- sapply(g, function(t) pll(yi, vi, t)); best <- c(g[which.max(L)], max(L))
  n <- length(g); idx <- which(c(L[1] > L[2], L[2:(n-1)] >= L[1:(n-2)] & L[2:(n-1)] >= L[3:n], L[n] > L[n-1]))
  for (j in idx) { lo <- g[max(1, j-1)]; hi <- g[min(n, j+1)]
    if (hi > lo) { o <- optimize(function(t) pll(yi, vi, t), c(lo, hi), maximum = TRUE, tol = 1e-15 * max(1, hi))
      if (o$objective > best[2]) best <- c(o$maximum, o$objective) } }
  if (pll(yi, vi, 0) >= best[2]) best <- c(0, pll(yi, vi, 0))
  # (2) metafor ML from several tau2.init values, highest logLik kept
  inits <- c(NA, up * 10^seq(-8, 0, length.out = 17))
  mf <- NULL; tried <- 0; okn <- 0
  for (ti in inits) { tried <- tried + 1
    c2 <- ctl; if (!is.na(ti)) c2$tau2.init <- ti
    r <- tryCatch(rma(yi, vi, method = "ML", control = c2), error = function(e) NULL)
    if (!is.null(r)) { okn <- okn + 1; if (is.null(mf) || logLik(r) > logLik(mf)) mf <- r } }
  rd <- tryCatch(rma(yi, vi, method = "ML", control = ctl), error = function(e) NULL)
  out[[cs$id]] <- list(grid_tau2 = best[1], grid_ll = best[2],
    metafor_tau2 = if (is.null(mf)) NA else mf$tau2, metafor_ll = if (is.null(mf)) NA else pll(yi, vi, mf$tau2),
    metafor_default_tau2 = if (is.null(rd)) NA else rd$tau2, metafor_default_ll = if (is.null(rd)) NA else pll(yi, vi, rd$tau2),
    inits_ok = okn, inits_tried = tried)
}
cat(toJSON(list(R = R.version.string, metafor = as.character(packageVersion("metafor")), fits = out), digits = NA, auto_unbox = TRUE, na = "null"), file = args[2])
cat("done", length(out), "\n")
