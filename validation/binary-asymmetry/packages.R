# metafor, meta and altmeta on the same 2x2 data. Resumable: data sets already in out.csv are skipped. Usage: Rscript packages.R data.csv out.csv [library]
a <- commandArgs(TRUE); if (length(a) > 2) .libPaths(c(a[3], .libPaths()))
suppressPackageStartupMessages({library(metafor); library(meta); library(altmeta)})
d <- read.csv(a[1]); key <- paste(d$cell, d$rep); q <- function(e) suppressWarnings(tryCatch(as.numeric(e), error = function(x) NA))
if (!file.exists(a[2])) writeLines("cell,rep,t,lm,reml,harbord,peters,altmeta", a[2])
done <- read.csv(a[2]); d <- d[!(key %in% paste(done$cell, done$rep)), ]; key <- paste(d$cell, d$rep); con <- file(a[2], "a")
for (g in split(d, factor(key, unique(key)))) {
  e <- escalc("OR", ai = a, n1i = n1, ci = c, n2i = n2, data = g)
  r <- tryCatch(regtest(e$yi, e$vi, model = "lm"), error = function(x) list(zval = NA, pval = NA))
  # metabin() stops when its REML tau^2 does not converge; the two tests below do not use tau^2, so DL gives the same p-values
  bin <- function(...) suppressWarnings(metabin(a, n1, c, n2, data = g, sm = "OR", ...))
  m <- tryCatch(bin(), error = function(x) { cat("DL for", g$cell[1], g$rep[1], "\n"); bin(method.tau = "DL") })
  p <- c(r$zval, r$pval, q(regtest(rma(yi, vi, data = e))$pval), q(metabias(m, method.bias = "Harbord", k.min = 3)$pval), q(metabias(m, method.bias = "Peters", k.min = 3)$pval), NA)
  if (g$rep[1] <= 100) { set.seed(g$rep[1]); p[6] <- q(with(g, pb.hybrid.binary(n00 = n2 - c, n01 = c, n10 = n1 - a, n11 = a, methods = "reg", iter.resam = 1000))$pval.reg) }
  writeLines(paste(c(g$cell[1], g$rep[1], sprintf("%.10g", p)), collapse = ","), con); flush(con)
}
close(con)
for (p in c("metafor", "meta", "altmeta")) cat(p, as.character(packageVersion(p)), "\n")
