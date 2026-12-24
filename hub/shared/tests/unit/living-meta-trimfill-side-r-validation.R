# living-meta: which side metafor::trimfill() fills when `side` is not given, and where Egger's test does not exist.
# Self-contained; needs metafor and metadat (run with metafor 4.8-0, R 4.5.1). Prints the JSON fixture:
#   Rscript living-meta-trimfill-side-r-validation.R > living-meta-trimfill-side-r-validation.json
# trimfill.rma.uni(): fits rma(yi, vi, mods = sqrt(vi), method = x$method); slope < 0 gives "right", otherwise "left".
# REML and ML use control = list(threshold = 1e-10 * min(vi), maxiter = 10000), as in living-meta-r-validation.R (the
# default convergence threshold is an absolute 1e-5 on tau2); "side_default" is what the untouched default returns.
# egger: does regtest(model = "lm") return a test? null side / egger false = metafor stops with an error.
suppressMessages({ library(metafor); library(metadat) })
set.seed(20261223)
num <- function(x) if (length(x) != 1 || is.na(x) || !is.finite(x)) "null" else format(x, digits = 17)
str <- function(x) if (is.null(x)) "null" else paste0('"', x, '"')
arr <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
quiet <- function(e) tryCatch(suppressWarnings(e), error = function(err) NULL)
gen <- function(id) {
  k <- sample(c(3, 4, 5, 6, 8, 10, 13, 20, 35), 1); scale <- 10^sample(c(-1, 0, 0, 0, 1), 1)
  v <- runif(k, 0.004, 0.3) * sample(c(1, 1, 1, 30), k, replace = TRUE)
  y <- sample(c(-0.4, 0, 0.3, 0.9), 1) + sample(c(-1.5, 0, 0, 1.5), 1) * sqrt(v) + rnorm(k, 0, sample(c(0, 0.1, 0.3, 0.8), 1)) + rnorm(k, 0, sqrt(v))
  if (id %% 20 == 0) v[] <- v[1]                         # equal variances: metafor cannot choose a side
  list(id = paste0("sim", id), y = signif(y * scale, 10), v = signif(v * scale^2, 10))
}
sets <- lapply(1:120, gen)
real <- c("dat.assink2016", "dat.bangertdrowns2004", "dat.begg1989", "dat.berkey1998", "dat.bornmann2007", "dat.konstantopoulos2011",
          "dat.raudenbush1985", "dat.normand1999", "dat.bcg")
for (nm in real) {
  d <- quiet(get(nm, envir = asNamespace("metadat"))); if (is.null(d)) d <- quiet(get(nm)); if (is.null(d)) next
  if (nm == "dat.bcg") d <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = d)
  if (nm == "dat.normand1999") d <- escalc("SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = d)
  if (!all(c("yi", "vi") %in% names(d))) next
  y <- as.numeric(d$yi); v <- as.numeric(d$vi); ok <- is.finite(y) & is.finite(v) & v > 0
  sets[[length(sets) + 1]] <- list(id = nm, y = signif(y[ok], 12), v = signif(v[ok], 12))
}
sets[[length(sets) + 1]] <- list(id = "review-left", y = c(.1, .12, .5, .6, .8, .9, 1.1), v = c(.01, .012, .1, .12, .2, .25, .3))
sets[[length(sets) + 1]] <- list(id = "review-right", y = -c(.1, .12, .5, .6, .8, .9, 1.1), v = c(.01, .012, .1, .12, .2, .25, .3))
sets[[length(sets) + 1]] <- list(id = "review-equal-vi", y = c(.1, .2, .5), v = rep(.04, 3))
one <- function(s) {
  fits <- vapply(c("FE", "DL", "REML", "ML"), function(m) {
    con <- if (m %in% c("REML", "ML")) list(threshold = 1e-10 * min(s$v), maxiter = 10000) else list()
    x <- quiet(rma(s$y, s$v, method = m, control = con)); t <- if (is.null(x)) NULL else quiet(trimfill(x))
    x0 <- quiet(rma(s$y, s$v, method = m)); t0 <- if (is.null(x0)) NULL else quiet(trimfill(x0))
    paste0('"', m, '":{"side":', str(t$side), ',"k0":', if (is.null(t)) "null" else num(t$k0), ',"side_default":', str(t0$side), "}")
  }, "")
  e <- quiet(regtest(s$y, s$v, model = "lm"))
  paste0('{"id":"', s$id, '","y":', arr(s$y), ',"v":', arr(s$v), ',"egger":', if (is.null(e)) "false" else "true", ',', paste(fits, collapse = ","), "}")
}
cat('{"R":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","cases":[\n', sep = "")
cat(paste(vapply(sets, one, ""), collapse = ",\n"), "\n]}\n", sep = "")
