# Reference for the "Recover the 2x2 table" panel of effect-size-converter (recover-2x2.js).
# 1. metafor::conv.2x2 (odds ratio, phi, signed chi-square with and without Yates's correction), on statistics
#    computed from known tables, unrounded and rounded to 2 decimals, plus edge cases;
# 2. estimraw::estim_raw 1.0.0 (risk ratio, odds ratio, risk difference; with and without the number of events),
#    sourced from the CRAN source when the package is not installed (ESTIMRAW_SRC = its R directory);
# 3. an independent enumeration in base R of every whole-number table that prints as the reported values.
# Prints one JSON object per line, tagged. Run: Rscript recover-2x2-reference.R > out.txt, then
# node recover-2x2-reference-build.mjs out.txt
suppressMessages({ library(metafor); library(dplyr) })
options(digits = 17, warn = 1)
src <- Sys.getenv("ESTIMRAW_SRC")
if (nzchar(src)) source(file.path(src, "estim_raw.R")) else suppressMessages(library(estimraw))
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.data.frame(v)) v <- as.list(v)
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", tolower(as.character(v))); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.nan(v), '"NaN"', ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"'))))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
out("ALMR22INFO", list(metafor = as.character(packageVersion("metafor")), estimraw = if (nzchar(src)) "1.0.0 (CRAN source)" else as.character(packageVersion("estimraw")), R = R.version.string))

# ---- 1. conv.2x2 ----------------------------------------------------------------------------------------------
set.seed(20261218)
tabs <- rbind(c(36, 86, 20, 98), c(360, 860, 200, 980), c(176, 24, 72, 128), c(40, 60, 60, 40), c(28, 14, 12, 18), c(28, 5, 7, 18),
              c(5, 5, 5, 5), c(1, 9, 9, 1), c(3, 97, 1, 99), c(50, 50, 50, 50), c(10, 0, 4, 6), c(0, 12, 5, 7), c(7, 3, 0, 10), c(2, 1, 1, 2))
for (i in 1:60) { n <- sample(c(12, 20, 40, 80, 150, 400, 1500, 20000), 1); p <- runif(4, 0.03, 1); tabs <- rbind(tabs, pmax(0, round(n * p / sum(p)))) }
one <- function(id, args, note) {
  w <- character(0)
  r <- withCallingHandlers(try(do.call(conv.2x2, args), silent = TRUE), warning = function(z) { w <<- c(w, conditionMessage(z)); invokeRestart("muffleWarning") })
  res <- if (inherits(r, "try-error")) list(error = gsub("^Error[^:]*: *", "", as.character(r))) else list(ai = r$ai, bi = r$bi, ci = r$ci, di = r$di)
  out("ALMR22CONV", c(list(id = id, note = note), args, res, if (length(w)) list(warning = paste(w, collapse = " | "))))
}
for (i in seq_len(nrow(tabs))) {
  t <- tabs[i, ]; a <- t[1]; b <- t[2]; c <- t[3]; d <- t[4]; n <- sum(t); n1 <- a + b; n2 <- a + c
  if (n1 == 0 || n1 == n || n2 == 0 || n2 == n) next
  out("ALMR22TAB", list(id = i, a = a, b = b, c = c, d = d))
  or <- a * d / (b * c); phi <- (a * d - b * c) / sqrt(n1 * (n - n1) * n2 * (n - n2)); sg <- sign(a * d - b * c)
  m <- matrix(t, nrow = 2, byrow = TRUE)
  x2y <- suppressWarnings(chisq.test(m)$statistic); x2n <- suppressWarnings(chisq.test(m, correct = FALSE)$statistic)
  py <- suppressWarnings(chisq.test(m)$p.value); pn <- suppressWarnings(chisq.test(m, correct = FALSE)$p.value)
  out("ALMR22STAT", list(id = i, or = or, phi = phi, x2yates = as.numeric(x2y), x2plain = as.numeric(x2n), pyates = py, pplain = pn, sign = sg))
  base <- list(ni = n, n1i = n1, n2i = n2)
  if (is.finite(or)) { one(i, c(list(ori = or), base), "or exact"); one(i, c(list(ori = round(or, 2)), base), "or 2 decimals") }
  one(i, c(list(ri = phi), base), "phi exact"); one(i, c(list(ri = round(phi, 2)), base), "phi 2 decimals")
  s1 <- ifelse(sg == 0, 1, sg)
  one(i, c(list(x2i = s1 * as.numeric(x2y)), base), "chisq yates exact"); one(i, c(list(x2i = s1 * round(as.numeric(x2y), 2)), base), "chisq yates 2 decimals")
  one(i, c(list(x2i = s1 * as.numeric(x2n)), base, list(correct = FALSE)), "chisq plain exact"); one(i, c(list(x2i = s1 * round(as.numeric(x2n), 2)), base, list(correct = FALSE)), "chisq plain 2 decimals")
  if (pn > 0) one(i, c(list(x2i = s1 * qchisq(pn, df = 1, lower.tail = FALSE)), base, list(correct = FALSE)), "p plain exact")
}
# edge cases: no association, incompatible margins (the examples of ?conv.2x2), wrong sign, tiny and huge odds ratios
one("e1", list(ori = 1, ni = 200, n1i = 80, n2i = 50), "edge or 1")
one("e2", list(ori = 1.0000001, ni = 200, n1i = 80, n2i = 50), "edge or near 1")
one("e3", list(ri = 0.54, ni = 400, n1i = 200, n2i = 248), "edge doc true margins")
one("e4", list(ri = 0.54, ni = 400, n1i = 200, n2i = 200), "edge doc guessed margin")
one("e5", list(ri = 0.54, ni = 400, n1i = 200, n2i = 50), "edge doc incompatible")
one("e6", list(x2i = -7.22, ni = 200, n1i = 100, n2i = 100), "edge doc negative sign")
one("e7", list(x2i = 7.22, ni = 200, n1i = 100, n2i = 100), "edge doc positive sign")
one("e8", list(ori = 1e-6, ni = 300, n1i = 120, n2i = 90), "edge or tiny")
one("e9", list(ori = 1e6, ni = 300, n1i = 120, n2i = 90), "edge or huge")
one("e10", list(ori = 0, ni = 300, n1i = 120, n2i = 90), "edge or zero")
one("e11", list(ri = 0, ni = 37, n1i = 11, n2i = 23), "edge phi zero")
one("e12", list(ori = 3.2, ni = 37, n1i = 11, n2i = 23), "edge half")
one("e13", list(ri = -1, ni = 50, n1i = 20, n2i = 30), "edge phi -1")

# ---- 2. estim_raw ---------------------------------------------------------------------------------------------
eff <- function(measure, a, b, c, d) {
  m1 <- a + b; m2 <- c + d; z <- qnorm(0.975)
  if (measure == "rd") { p1 <- a / m1; p2 <- c / m2; e <- p1 - p2; se <- sqrt(p1 * (1 - p1) / m1 + p2 * (1 - p2) / m2); return(c(e, e - z * se, e + z * se)) }
  if (measure == "rr") { e <- (a / m1) / (c / m2); se <- sqrt(1 / a - 1 / m1 + 1 / c - 1 / m2); return(c(e, e * exp(-z * se), e * exp(z * se))) }
  e <- a * d / (b * c); se <- sqrt(1 / a + 1 / b + 1 / c + 1 / d); c(e, e * exp(-z * se), e * exp(z * se))
}
prints <- function(v, rep, dec) is.finite(v) & abs(v - rep) <= 0.5 * 10^(-dec) * (1 + 1e-9) + 1e-12 * abs(rep)
enumerate <- function(measure, es, lb, ub, m1, m2, e1, dec) {
  g <- if (is.null(e1)) expand.grid(c = 0:m2, a = 0:m1) else { a <- 0:m1; k <- data.frame(c = e1 - a, a = a); k[k$c >= 0 & k$c <= m2, ] }
  a <- g$a; c <- g$c; b <- m1 - a; d <- m2 - c
  e <- suppressWarnings(t(mapply(function(a, b, c, d) eff(measure, a, b, c, d), a, b, c, d)))
  ok <- prints(e[, 1], es, dec) & prints(e[, 2], lb, dec) & prints(e[, 3], ub, dec); ok[is.na(ok)] <- FALSE
  list(a = a[ok], c = c[ok])
}
raw <- function(id, measure, es, lb, ub, m1, m2, e1, dec, truth) {
  args <- c(list(es = es, lb = lb, ub = ub, m1 = m1, m2 = m2), if (!is.null(e1)) list(e1 = e1), list(dec = dec, measure = measure))
  msg <- character(0); w <- character(0)
  r <- withCallingHandlers(try(do.call(estim_raw, args), silent = TRUE), message = function(z) { msg <<- c(msg, conditionMessage(z)); invokeRestart("muffleMessage") },
    warning = function(z) { w <<- c(w, conditionMessage(z)); invokeRestart("muffleWarning") })
  res <- if (inherits(r, "try-error")) list(error = gsub("^Error[^:]*: *", "", as.character(r)))
    else if (is.null(r)) list(none = TRUE)
    else if (is.data.frame(r)) list(a = r$a, b = r$b, c = r$c, d = r$d, rows = rownames(r))
    else list(s1a = r$solution1$a, s1b = r$solution1$b, s1c = r$solution1$c, s1d = r$solution1$d, s2a = r$solution2$a, s2b = r$solution2$b, s2c = r$solution2$c, s2d = r$solution2$d)
  out("ALMR22RAW", c(list(id = id), args, list(hasE1 = !is.null(e1), truth = truth), res, if (length(msg)) list(message = paste(msg, collapse = " | ")), if (length(w)) list(warning = paste(w, collapse = " | "))))
  if (m1 * m2 <= 250000 || !is.null(e1)) { en <- enumerate(measure, es, lb, ub, m1, m2, e1, dec); out("ALMR22ENUM", list(id = id, n = length(en$a), a = en$a, c = en$c)) }
}
# the four worked examples of ?estim_raw
raw("doc1", "rr", 0.6, 0.4, 0.9, 352, 376, NULL, 1, c(37, 65)); raw("doc2", "or", 0.6207, 0.3382, 1.1391, 355, 366, NULL, 4, c(18, 29))
raw("doc3", "or", 0.6, 0.3, 1.1, 355, 366, 47, 1, c(18, 29)); raw("doc4", "rd", -0.0783, -0.1387, -0.018, 373, 357, 163, 4, c(69, 94))
id <- 0
for (i in 1:36) {
  m1 <- sample(c(25, 60, 120, 300, 450), 1); m2 <- sample(c(25, 60, 120, 300, 450), 1)
  a <- rbinom(1, m1, runif(1, 0.08, 0.7)); c <- rbinom(1, m2, runif(1, 0.08, 0.7))
  if (a < 1 || c < 1 || a >= m1 || c >= m2) next
  for (measure in c("rr", "or", "rd")) for (dec in c(1, 2, 3)) {
    e <- round(eff(measure, a, m1 - a, c, m2 - c), dec)
    if (!(e[2] < e[3]) || (measure != "rd" && e[2] <= 0)) next
    id <- id + 1
    raw(paste0("s", id), measure, e[1], e[2], e[3], m1, m2, NULL, dec, c(a, c))
    id <- id + 1
    raw(paste0("s", id), measure, e[1], e[2], e[3], m1, m2, a + c, dec, c(a, c))
  }
}
out("ALMR22DONE", list(ok = TRUE))
