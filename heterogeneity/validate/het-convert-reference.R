# Reference for the "heterogeneity from published summary values" panel (heterogeneity/het-convert-panel.js).
# heterometa 0.5 higgins(): H and I2 with the test-based interval of Higgins & Thompson (2002) from Q, from I2 or from the
# p-value of Q, and the same written out in base R. Prints one JSON object per line.
# Run: Rscript het-convert-reference.R > out.txt; node het-convert-reference-build.mjs out.txt
# HETEROMETA_SRC = the package's R directory when heterometa is not installed.
options(digits = 17, warn = 1)
src <- Sys.getenv("HETEROMETA_SRC")
if (nzchar(src)) { for (f in c("higgins.R", "parchck.R")) source(file.path(src, f)); ver <- "0.5 (CRAN source)" } else { suppressMessages(library(heterometa)); ver <- as.character(packageVersion("heterometa")) }
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", ifelse(v, "true", "false")); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.nan(v), '"NaN"', ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"'))))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
out("ALMHCINFO", list(R = R.version.string, heterometa = ver))
own <- function(Q, k, level) {                 # Higgins & Thompson 2002, written out
  H <- max(1, sqrt(Q / (k - 1))); z <- qnorm(1 - (1 - level) / 2)
  se <- if (Q > k) 0.5 * (log(Q) - log(k - 1)) / (sqrt(2 * Q) - sqrt(2 * k - 3)) else if (k > 2) sqrt((1 / (2 * (k - 2))) * (1 - 1 / (3 * (k - 2)^2))) else NA
  lo <- max(1, exp(log(H) - z * se)); hi <- max(1, exp(log(H) + z * se)); i2 <- function(h) (h^2 - 1) / h^2
  list(Q = Q, df = k - 1, p = pchisq(Q, k - 1, lower.tail = FALSE), H = H, H.ll = lo, H.ul = hi, I2 = i2(H), I2.ll = i2(lo), I2.ul = i2(hi), se.lnH = se)
}
call1 <- function(args) {
  w <- character(0)
  r <- withCallingHandlers(tryCatch(do.call(higgins, args), error = function(e) list(error = conditionMessage(e))), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
  res <- list(args = args)
  if (!is.null(r$error)) res$error <- r$error else { H <- r$H; I <- r$I2
    res$r <- list(Q = H[1, 1], df = H[1, 2], p = H[1, 3], H = H[1, 4], H.ll = H[1, 5], H.ul = H[1, 6], I2 = I[1, 4], I2.ll = I[1, 5], I2.ul = I[1, 6]) }
  if (length(w)) res$warnings <- paste(unique(w), collapse = " | ")
  res
}
ks <- c(2, 3, 4, 5, 8, 10, 13, 20, 50, 200)
for (k in ks) for (lev in c(95, 90, 99)) {
  for (Q in unique(c(0, 0.5, (k - 1) / 2, k - 1, k - 0.5, k, k + 1e-9, k + 0.5, 1.5 * k, 2 * k, 5 * k, 20 * k, 152.233, 1e4))) { r <- call1(list(Q = Q, k = k, conflevel = lev)); r$own <- own(Q, k, lev / 100); out("ALMHCCALL", r) }
  for (I2 in c(0, 10, 25, 40, 50, 75, 90, 92.1, 99, 99.9)) { r <- call1(list(I2 = I2, k = k, conflevel = lev)); r$own <- own((k - 1) / (1 - I2 / 100), k, lev / 100); out("ALMHCCALL", r) }
  for (p in c(1, 0.9, 0.5, 0.2, 0.1, 0.05, 0.01, 0.001, 1e-6, 1e-12, 1e-50, 1e-300)) { r <- call1(list(pval = p, k = k, conflevel = lev)); r$own <- own(qchisq(p, k - 1, lower.tail = FALSE), k, lev / 100); r$Qfromp <- qchisq(p, k - 1, lower.tail = FALSE); out("ALMHCCALL", r) }
}
# the five meta-analyses of Higgins & Thompson (2002), as in ?higgins
for (e in list(c(14.4, 24), c(14.1, 11), c(81.5, 19), c(41.5, 7), c(130.3, 3))) { r <- call1(list(Q = e[1], k = e[2], conflevel = 95)); r$own <- own(e[1], e[2], 0.95); r$example <- TRUE; out("ALMHCCALL", r) }
# how the arguments are read
for (a in list(list(I2 = 0.5, k = 10), list(I2 = 1, k = 10), list(I2 = 1.5, k = 10), list(I2 = 100, k = 10), list(I2 = 50, k = 10, conflevel = 0.95), list(I2 = 50, k = 10, conflevel = 0.05),
               list(Q = 30, k = 10, conflevel = 1), list(Q = 30, k = 1), list(Q = -1, k = 5), list(I2 = 120, k = 5), list(I2 = -5, k = 5), list(pval = 0, k = 5), list(pval = 1.2, k = 5),
               list(Q = 30), list(k = 10), list(Q = 30, k = 10, I2 = 5), list(Q = 30, k = 10.5), list(Q = 30, k = 10, conflevel = 150))) {
  r <- call1(a); out("ALMHCQUIRK", r) }
r <- tryCatch(higgins(I2 = c(0.5, 50), k = c(10, 10)), error = function(e) NULL)
if (!is.null(r)) out("ALMHCVECTOR", list(I2.in = c(0.5, 50), I2.out = r$I2[, 4], Q = r$H[, 1]))
cat("ALMHCDONE\n")
