# Reference for the "More tau^2 estimators" panel of the heterogeneity page (heterogeneity/tau2-more-panel.js):
# metafor::rma() with method = HSk, PMM, DLIT, SJIT, and GENQ / GENQM with three sets of weights.
# Every fit is run twice: with metafor's default control (what a user gets: "default"), and with tight stopping
# rules and a search range that covers the data ("tight": threshold 1e-13, maxiter 1e5, tol 1e-13,
# tau2.max = 1e4 * the largest squared spread of the data). An R error is recorded as text.
# Prints one JSON object per line, tagged. Run: Rscript tau2-more-reference.R > out.txt, then
# node tau2-more-reference-build.mjs out.txt
suppressMessages(library(metafor))
options(digits = 17, warn = 1)
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) return(if (length(v) == 1) tolower(as.character(v)) else paste0("[", paste(tolower(as.character(v)), collapse = ","), "]"))
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"')))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
out("ALMT2MINFO", list(metafor = as.character(packageVersion("metafor")), CompQuadForm = as.character(packageVersion("CompQuadForm")), R = R.version.string))

sets <- list()
add <- function(n, yi, vi) { ok <- is.finite(yi) & is.finite(vi) & vi > 0; sets[[n]] <<- list(yi = as.numeric(yi[ok]), vi = as.numeric(vi[ok])) }
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg", d$yi, d$vi)
add("hackshaw1998", dat.hackshaw1998$yi, dat.hackshaw1998$vi)
add("raudenbush1985", dat.raudenbush1985$yi, dat.raudenbush1985$vi)
add("bangertdrowns2004", dat.bangertdrowns2004$yi, dat.bangertdrowns2004$vi)
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.molloy2014); add("molloy2014", d$yi, d$vi)
d <- escalc(measure = "MD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999); add("normand1999.days", d$yi, d$vi)
d <- escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999); add("normand1999.smd", d$yi, d$vi)
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.lee2004); add("lee2004", d$yi, d$vi)
d <- escalc(measure = "RR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.linde2005); add("linde2005", d$yi, d$vi)
d <- escalc(measure = "IRR", x1i = x1i, t1i = t1i, x2i = x2i, t2i = t2i, data = dat.hart1999); add("hart1999", d$yi, d$vi)
d <- escalc(measure = "PETO", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.yusuf1985); add("yusuf1985", d$yi, d$vi)   # 130 rows
add("cohen1981", escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.cohen1981)$yi, escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.cohen1981)$vi)
b <- sets$bcg
add("bcg.first2", b$yi[1:2], b$vi[1:2]); add("bcg.first3", b$yi[1:3], b$vi[1:3])
add("bcg.thousandths", b$yi / 1000, b$vi / 1e6)          # tiny unit: metafor's absolute thresholds bite
add("bcg.hundredfold", b$yi * 100, b$vi * 1e4)            # large unit: tau^2 above tau2.max = 100
add("homogeneous", c(0.31, 0.28, 0.35, 0.30, 0.27, 0.33), c(0.02, 0.03, 0.025, 0.04, 0.015, 0.05))
add("identical", rep(0.4, 5), c(0.02, 0.03, 0.025, 0.04, 0.015))
add("two.far", c(-0.5, 1.2), c(0.04, 0.09)); add("two.close", c(0.20, 0.25), c(0.04, 0.09))
add("one.precise", c(0.1, 0.8, 0.5, 0.9, 0.3), c(1e-6, 0.05, 0.04, 0.06, 0.05))
add("unequal.se", c(0.52, 0.11, 0.93, -0.2, 0.4, 0.75, 0.05), c(0.5, 0.001, 0.2, 0.01, 0.9, 0.003, 0.08))
add("outlier.large", c(0.1, 0.2, 0.15, 0.12, 60), c(0.02, 0.03, 0.025, 0.04, 0.05))   # tau^2 above tau2.max = max(100, 10 mad(yi)^2)
add("slow.sjit", c(0.31, 0.29, 0.30, 0.32, 0.28, 0.305, 0.295, 2.5), c(0.3, 0.25, 0.35, 0.3, 0.28, 0.33, 0.27, 0.0004))
set.seed(20261217)
for (s in 1:24) {
  k <- c(4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 60, 80, 120, 7, 9, 11, 14, 18, 22, 6, 8, 10, 200)[s]
  tau <- c(0, 0.05, 0.15, 0.3, 0.6, 1.2)[1 + s %% 6]
  vi <- round(runif(k, 0.005, 0.25)^c(1, 1.5, 2)[1 + s %% 3], 5)
  yi <- round(rnorm(k, 0.3, sqrt(vi + tau^2)), 4)
  add(paste0("sim", s), yi, vi)
}

grab <- function(r) list(tau2 = r$tau2, se.tau2 = r$se.tau2, I2 = r$I2, H2 = r$H2, beta = as.numeric(r$beta), se = r$se, ci.lb = r$ci.lb, ci.ub = r$ci.ub, QE = r$QE)
fit <- function(d, method, w, control) {
  warn <- character(0)
  r <- withCallingHandlers(try(if (is.null(w)) rma(d$yi, d$vi, method = method, control = control) else rma(d$yi, d$vi, weights = w, method = method, control = control), silent = TRUE),
    warning = function(z) { warn <<- c(warn, conditionMessage(z)); invokeRestart("muffleWarning") })
  if (inherits(r, "try-error")) return(list(error = gsub("^Error[^:]*: *", "", as.character(r))))
  c(grab(r), if (length(warn)) list(warning = paste(warn, collapse = " | ")))
}
wts <- list(invse = function(v) 1 / sqrt(v), unit = function(v) rep(1, length(v)), invvar = function(v) 1 / v)
only <- Sys.getenv("ALMT2M_ONLY")
for (n in names(sets)) {
  if (nzchar(only) && !(n %in% strsplit(only, ",")[[1]])) next
  d <- sets[[n]]
  out("ALMT2MDATA", c(list(set = n), d))
  big <- 1e4 * max(c(diff(range(d$yi))^2, d$vi, 100))
  tight <- list(threshold = 1e-13, maxiter = 100000, tol = 1e-13, tau2.max = big)
  for (m in c("HSk", "PMM", "DLIT", "SJIT")) {
    out("ALMT2MFIT", c(list(set = n, method = m, weights = "", control = "default"), fit(d, m, NULL, list())))
    out("ALMT2MFIT", c(list(set = n, method = m, weights = "", control = "tight"), fit(d, m, NULL, tight)))
  }
  for (m in c("GENQ", "GENQM")) for (w in names(wts)) {
    out("ALMT2MFIT", c(list(set = n, method = m, weights = w, control = "default"), fit(d, m, wts[[w]](d$vi), list())))
    out("ALMT2MFIT", c(list(set = n, method = m, weights = w, control = "tight"), fit(d, m, wts[[w]](d$vi), tight)))
  }
  # the page's existing estimators that two of the rows must reproduce, and the Paule-Mandel limit
  for (m in c("HE", "DL", "PM")) out("ALMT2MFIT", c(list(set = n, method = m, weights = "", control = "tight"), fit(d, m, NULL, tight)))
  out("ALMT2MX", list(set = n, k = length(d$yi), qmedian = qchisq(0.5, length(d$yi) - 1), varpop = var(d$yi) * (length(d$yi) - 1) / length(d$yi)))
}
out("ALMT2MDONE", list(ok = TRUE))
