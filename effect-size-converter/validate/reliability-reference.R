# Reference for the "Reliability coefficients (Cronbach's alpha)" panel of effect-size-converter.
# Each fit is run twice: with tight stopping rules (the main values) and with metafor's defaults (default*).
# metafor::escalc(measure = "ARAW" | "AHW" | "ABT", ai, mi, ni) and rma() on the result, with the back-transformed
# pooled alpha (transf.iahw, transf.iabt). Prints one JSON object per line, tagged.
# Run: Rscript reliability-reference.R > out.txt  (then node reliability-reference-build.mjs out.txt)
suppressMessages(library(metafor))
options(digits = 17, warn = 1)
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"')))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
out("ALMRELINFO", list(metafor = as.character(packageVersion("metafor")), R = R.version.string))

sets <- list(bonett2010 = list(ai = dat.bonett2010$ai, mi = dat.bonett2010$mi, ni = dat.bonett2010$ni))
set.seed(20261216)
for (s in 1:24) {
  k <- c(2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 5, 7, 9, 11, 14, 18, 22, 6, 8, 10, 50)[s]
  base <- runif(1, 0.4, 0.95); spread <- c(0, 0.02, 0.05, 0.1, 0.2)[1 + s %% 5]
  ai <- pmin(0.995, pmax(if (s %% 6 == 0) -0.4 else 0.05, base + rnorm(k, 0, spread)))
  sets[[paste0("sim", s)]] <- list(ai = round(ai, 3), mi = sample(c(2, 3, 5, 8, 10, 12, 20, 40), k, replace = TRUE), ni = sample(c(5, 12, 30, 60, 120, 400, 1500, 20000), k, replace = TRUE))
}
sets$identical <- list(ai = rep(0.8, 5), mi = rep(10, 5), ni = rep(100, 5))
sets$negative <- list(ai = c(-0.3, 0.1, -0.05, 0.2, 0.0), mi = c(4, 6, 5, 8, 3), ni = c(40, 60, 35, 90, 25))
sets$near1 <- list(ai = c(0.99, 0.995, 0.999, 0.98), mi = c(20, 30, 40, 25), ni = c(200, 150, 500, 80))
sets$smalln <- list(ai = c(0.7, 0.8, 0.6, 0.75), mi = c(5, 5, 6, 4), ni = c(3, 4, 5, 3))

for (n in names(sets)) {
  d <- sets[[n]]
  out("ALMRELDATA", c(list(set = n), d))
  for (m in c("ARAW", "AHW", "ABT")) {
    es <- escalc(measure = m, ai = d$ai, mi = d$mi, ni = d$ni)
    sm <- summary(es)
    out("ALMRELES", list(set = n, measure = m, yi = as.numeric(es$yi), vi = as.numeric(es$vi), cilb = sm$ci.lb, ciub = sm$ci.ub))
    back <- if (m == "AHW") transf.iahw else if (m == "ABT") transf.iabt else NULL
    for (method in c("REML", "DL", "ML", "PM", "EE")) for (test in c("z", "knha")) for (level in c(95, 90)) {
      if (level == 90 && method != "REML") next
      w <- character(0)
      res <- withCallingHandlers(tryCatch(rma(yi, vi, data = es, method = method, test = test, level = level, control = list(threshold = 1e-12, tol = 1e-13, maxiter = 10000)), error = function(e) conditionMessage(e)),
        warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") })
      row <- list(set = n, measure = m, method = method, test = test, level = level / 100)
      if (is.character(res)) {   # Fisher scoring failed: half steps, as help(rma) suggests
        row$firsterror <- res; w <- character(0)
        res <- withCallingHandlers(tryCatch(rma(yi, vi, data = es, method = method, test = test, level = level, control = list(threshold = 1e-12, tol = 1e-13, maxiter = 10000, stepadj = 0.5)), error = function(e) conditionMessage(e)),
          warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") })
      }
      # the same call with metafor's default control, as a user would run it
      asis <- suppressWarnings(tryCatch(rma(yi, vi, data = es, method = method, test = test, level = level), error = function(e) conditionMessage(e)))
      if (is.character(asis)) row$defaulterror <- asis else { row$defaultmu <- as.numeric(asis$beta); row$defaulttau2 <- asis$tau2; row$defaultse <- asis$se; row$defaultll <- as.numeric(logLik(asis)) }
      if (is.character(res)) row$error <- res else {
        pr <- if (is.null(back)) predict(res) else predict(res, transf = back)
        k <- res$k; tq <- qt(1 - (1 - level / 100) / 2, k - 1)
        piH <- c(as.numeric(res$beta) - tq * sqrt(res$se^2 + res$tau2), as.numeric(res$beta) + tq * sqrt(res$se^2 + res$tau2))   # Higgins-Thompson-Spiegelhalter, t with k - 1 df
        row <- c(row, list(mu = as.numeric(res$beta), se = res$se, cilb = res$ci.lb, ciub = res$ci.ub, tau2 = res$tau2, ll = as.numeric(logLik(res)), Q = res$QE, Qp = res$QEp, I2 = res$I2, H2 = res$H2,
          alpha = as.numeric(pr$pred), alphalb = pr$ci.lb, alphaub = pr$ci.ub, pilb = if (is.null(pr$pi.lb)) NA else pr$pi.lb, piub = if (is.null(pr$pi.ub)) NA else pr$pi.ub,
          pitlb = if (is.null(back)) piH[1] else back(piH[1]), pitub = if (is.null(back)) piH[2] else back(piH[2]), weights = as.numeric(weights(res))))
      }
      if (length(w)) row$warn <- paste(unique(w), collapse = " | ")
      out("ALMRELFIT", row)
    }
  }
}
# what escalc does with inputs that have no valid variance
probe <- function(tag, ai, mi, ni) for (m in c("ARAW", "AHW", "ABT")) {
  w <- character(0)
  es <- withCallingHandlers(tryCatch(escalc(measure = m, ai = ai, mi = mi, ni = ni), error = function(e) conditionMessage(e)), warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") })
  row <- list(probe = tag, measure = m, ai = ai, mi = mi, ni = ni)
  if (is.character(es)) row$error <- es else row <- c(row, list(yi = as.numeric(es$yi), vi = as.numeric(es$vi)))
  if (length(w)) row$warn <- paste(unique(w), collapse = " | ")
  out("ALMRELPROBE", row)
}
probe("n = 2", 0.8, 5, 2); probe("n = 1", 0.8, 5, 1); probe("alpha = 1", 1, 5, 50); probe("alpha above 1", 1.2, 5, 50); probe("one item", 0.8, 1, 50)
probe("fractional items", 0.8, 2.5, 50); probe("fractional n", 0.8, 5, 50.5); probe("n = 0", 0.8, 5, 0); probe("alpha = -3", -3, 5, 50)
out("ALMRELDONE", list(ok = 1))
