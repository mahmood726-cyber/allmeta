# Checks the intervals of sim.cjs that R can compute, on the first data sets of every scenario (node sim.cjs export):
# stats::mantelhaen.test(exact = TRUE), metafor::rma.mh and metafor::rma.peto. Writes results/r-check.txt.   Rscript r-check.R
suppressPackageStartupMessages(library(metafor))
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)))
d <- read.csv(file.path(here, "results", "datasets.csv")); js <- read.csv(file.path(here, "results", "js-intervals.csv"))
num <- function(x) suppressWarnings(as.numeric(as.character(x)))
js$lo <- num(js$lo); js$hi <- num(js$hi)
one <- function(g, method) {
  k <- nrow(g); q <- function(e) tryCatch(suppressWarnings(e), error = function(x) NULL)
  if (method == "strict") {
    a <- array(rbind(g$x, g$y, g$n - g$x, g$m - g$y), c(2, 2, k)); a <- a[, , g$x + g$y > 0 & g$x + g$y < g$n + g$m, drop = FALSE]
    r <- q(if (dim(a)[3] == 1) fisher.test(a[, , 1]) else mantelhaen.test(a, exact = TRUE)); if (is.null(r)) c(NA, NA) else log(r$conf.int[1:2])
  } else {
    r <- q(if (method == "mh") rma.mh(measure = g$measure[1], ai = g$x, n1i = g$n, ci = g$y, n2i = g$m) else rma.peto(ai = g$x, n1i = g$n, ci = g$y, n2i = g$m))
    if (is.null(r)) c(NA, NA) else c(r$ci.lb, r$ci.ub)
  }
}
D <- split(d, paste(d$scenario, d$rep)); R <- t(vapply(seq_len(nrow(js)), function(i) as.numeric(one(D[[paste(js$scenario[i], js$rep[i])]], js$method[i])), c(0, 0)))
dif <- function(a, b) ifelse(is.na(a) & is.na(b), 0, ifelse(!is.na(a) & !is.na(b) & a == b, 0, abs(a - b)))
js$d <- pmax(dif(js$lo, R[, 1]), dif(js$hi, R[, 2])); js$na <- xor(is.na(js$lo), is.na(R[, 1]))
out <- c(paste("R", getRversion(), "metafor", packageVersion("metafor")),
  vapply(split(js, js$method), function(s) sprintf("%-7s %5d intervals, largest difference on the log scale %.2g, availability differs in %d, infinite in R and here %d",
    s$method[1], nrow(s), max(s$d, na.rm = TRUE), sum(s$na), sum(is.infinite(s$lo) | is.infinite(s$hi))), ""))
writeLines(out, file.path(here, "results", "r-check.txt")); cat(out, sep = "\n")
bad <- js[which(js$na | js$d > 1e-3), ]; if (nrow(bad)) print(head(cbind(bad, R[which(js$na | js$d > 1e-3), , drop = FALSE]), 12))
