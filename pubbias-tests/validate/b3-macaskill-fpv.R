# R reference for the Macaskill test with its documented FPV weights (Macaskill, Walter & Irwig 2001, Stat Med 20:641-54):
# lm(log OR ~ total sample size, weights = 1 / (1/events + 1/non-events)), events and non-events over both groups.
# meta 8.3-0 (b3-metabias-binary.R) weighted by the inverse variance of the log OR instead (method FIV); the meta
# development NEWS lists that as a bug, and its corrected metabias() uses the weights below. Base R only.
# Run from pubbias-tests/validate/:  Rscript b3-macaskill-fpv.R  -> b3-macaskill-fpv.json
d <- read.csv('b3-metabias-binary-input.csv', stringsAsFactors = FALSE)
f <- function(x) if (is.finite(x)) sprintf('%.17g', x) else 'null'
out <- character()
for (id in unique(d$id)) {
  x <- d[d$id == id, ]
  x <- x[!((x$e1 + x$e2 == 0) | (x$e1 == x$n1 & x$e2 == x$n2)), ]
  if (nrow(x) < 3 || length(unique(x$n1 + x$n2)) < 2) next
  a <- x$e1; b <- x$n1 - x$e1; cc <- x$e2; dd <- x$n2 - x$e2
  zero <- 0.5 * (a == 0 | b == 0 | cc == 0 | dd == 0)
  te <- log((a + zero) * (dd + zero) / ((b + zero) * (cc + zero)))
  N <- x$n1 + x$n2; w <- 1 / (1 / (a + cc) + 1 / (b + dd))
  s <- summary(lm(te ~ N, weights = w)); co <- s$coefficients
  out <- c(out, sprintf('"%s":{"statistic":%s,"df":%d,"p":%s,"bias":%s,"seBias":%s,"intercept":%s,"seIntercept":%s}', gsub('"', '\\"', id, fixed = TRUE),
    f(co[2, 3]), s$df[2], f(co[2, 4]), f(co[2, 1]), f(co[2, 2]), f(co[1, 1]), f(co[1, 2])))
}
con <- file('b3-macaskill-fpv.json', 'wb')
writeLines(sprintf('{"R":"%s","datasets":{\n%s\n}}', R.version.string, paste(out, collapse = ',\n')), con); close(con)
