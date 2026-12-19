# Reference values for forest-plot/drapery.js (drapery plot: p-value functions of the studies and the pooled estimates).
# Self-contained: needs meta (and metafor / metadat for the data). Prints one line per case; build the JSON with
#   Rscript drapery-reference.R > out.txt && node drapery-reference-build.mjs out.txt
# (in the browser-free check the same script was run with R 4.5.1 / meta 8.3-0 under webR).
#
# The curves are taken from meta::drapery() itself: its last statement (invisible(res)) is replaced by a return of the
# grid and of y.common, y.random, y.predict as the function computed them, so nothing of drapery is re-implemented here.
# For the page's option "curves of t intervals from the t distribution" the reference is meta's own interval at each
# level: metagen(..., level.ma = 1 - alpha, level.predict = 1 - alpha).
suppressMessages({ library(meta); library(metafor) })
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metadat")), "\n")
drap <- meta::drapery
body(drap)[[length(body(drap))]] <- quote(return(list(grid = grid, y.common = y.common, y.random = y.random, y.predict = y.predict,
  xlim = xlim, ylim = ylim, y.alpha = y.alpha, t.quantile = t.quantile, res = res)))

DATA <- list(
  bcg        = function() escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg),
  bcg_or     = function() escalc("OR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg),
  hackshaw   = function() dat.hackshaw1998,
  normand    = function() escalc("SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999),
  raudenbush = function() dat.raudenbush1985,
  hine       = function() escalc("RD", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.hine1989),
  lee        = function() escalc("RR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.lee2004),
  molloy     = function() escalc("ZCOR", ri = ri, ni = ni, data = dat.molloy2014),
  bangert    = function() dat.bangertdrowns2004,
  hart       = function() escalc("IRR", x1i = x1i, t1i = t1i, x2i = x2i, t2i = t2i, data = dat.hart1999),
  pignon     = function() dat.pignon2000,
  bcg_k2     = function() escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg[c(4, 8), ]),
  bcg_k3     = function() escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg[1:3, ]),
  homog      = function() data.frame(yi = c(0.21, 0.19, 0.2, 0.22, 0.18), vi = c(0.04, 0.09, 0.02, 0.05, 0.03))
)
# pignon2000 gives O - E and V: log hazard ratio = OmE / V, variance 1 / V
get <- function(id) { d <- as.data.frame(DATA[[id]]()); if (id == "pignon") { d$yi <- d$OmE / d$V; d$vi <- 1 / d$V }
  d <- d[is.finite(d$yi) & is.finite(d$vi) & d$vi > 0, ]; data.frame(yi = as.numeric(d$yi), se = sqrt(as.numeric(d$vi))) }
SETTINGS <- list(
  list(method = "REML", ci = "classic", adhoc = "", pi = "V", piadhoc = ""),
  list(method = "DL", ci = "HK", adhoc = "", pi = "HTS", piadhoc = ""),
  list(method = "PM", ci = "HK", adhoc = "se", pi = "HK", piadhoc = "se"),
  list(method = "REML", ci = "HK", adhoc = "", pi = "HK", piadhoc = ""),
  list(method = "SJ", ci = "classic", adhoc = "", pi = "none", piadhoc = "")
)
TYPES <- c("zvalue", "pvalue", "surprisal")
ALPHA <- c(0.001, 0.01, 0.05, 0.1)
fit <- function(d, st, level = 0.95) {
  args <- list(TE = d$yi, seTE = d$se, method.tau = st$method, method.tau.ci = "", method.random.ci = st$ci,
               level.ma = level, level.predict = level, control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))
  if (st$adhoc != "") args$adhoc.hakn.ci <- st$adhoc
  if (st$pi == "none") args$prediction <- FALSE else { args$prediction <- TRUE; args$method.predict <- st$pi; if (st$piadhoc != "") args$adhoc.hakn.pi <- st$piadhoc }
  suppressWarnings(do.call(metagen, args))
}
for (id in names(DATA)) {
  d <- get(id)
  cat("ALMDATA", id, paste0('{"yi":', j(d$yi), ',"se":', j(d$se), '}'), "\n")
  for (si in seq_along(SETTINGS)) {
    st <- SETTINGS[[si]]
    m <- try(fit(d, st), silent = TRUE)
    if (inherits(m, "try-error")) { cat("ALMCASE", id, si, "ERR", gsub("[\r\n]+", " ", as.character(m)), "\n"); next }
    haspi <- st$pi != "none" && is.finite(m$lower.predict)
    curves <- c()
    for (ty in TYPES) for (sr in c(TRUE, FALSE)) {
      o <- drap(m, type = ty, study.results = sr, prediction = haspi, plot = FALSE)
      idx <- unique(round(seq(1, length(o$grid), length.out = 21)))
      curves <- c(curves, paste0('{"type":"', ty, '","studies":', ifelse(sr, "true", "false"), ',"xlim":', j(o$xlim), ',"ylim":', j(o$ylim), ',"y_alpha":', j(o$y.alpha),
        ',"x":', j(o$grid[idx]), ',"common":', j(o$y.common[idx]), ',"random":', j(o$y.random[idx]), ',"predict":', if (haspi) j(o$y.predict[idx]) else "null",
        ',"t_quantile":', f(o$t.quantile), '}'))
    }
    # meta's own intervals at each level (the reference for intervals read from the curves)
    lv <- lapply(ALPHA, function(a) fit(d, st, 1 - a))
    iv <- paste0('{"alpha":', j(ALPHA), ',"common_lo":', j(sapply(lv, function(x) x$lower.common)), ',"common_hi":', j(sapply(lv, function(x) x$upper.common)),
      ',"random_lo":', j(sapply(lv, function(x) x$lower.random)), ',"random_hi":', j(sapply(lv, function(x) x$upper.random)),
      ',"predict_lo":', if (haspi) j(sapply(lv, function(x) x$lower.predict)) else "null", ',"predict_hi":', if (haspi) j(sapply(lv, function(x) x$upper.predict)) else "null", '}')
    cat("ALMCASE", id, si, paste0('{"method":"', st$method, '","ci":"', st$ci, ifelse(st$adhoc != "", paste0("-", st$adhoc), ""), '","pi":"', st$pi, ifelse(st$piadhoc != "", paste0("-", st$piadhoc), ""),
      '","k":', m$k, ',"TE_common":', f(m$TE.common), ',"seTE_common":', f(m$seTE.common), ',"TE_random":', f(m$TE.random), ',"seTE_random":', f(m$seTE.random),
      ',"df_random":', f(m$df.random), ',"seTE_predict":', f(if (haspi) m$seTE.predict else NA), ',"df_predict":', f(if (haspi) m$df.predict else NA),
      ',"pval_common":', f(m$pval.common), ',"pval_random":', f(m$pval.random),
      ',"intervals":', iv, ',"curves":[', paste(curves, collapse = ","), ']}'), "\n")
  }
}
cat("ALMEND ok\n")
