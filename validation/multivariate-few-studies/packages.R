# mixmeta and metafor 95% intervals for both means. Usage: Rscript packages.R data.csv out.csv
suppressPackageStartupMessages({library(mixmeta); library(metafor)}); a <- commandArgs(TRUE); d <- read.csv(a[1]); key <- paste(d$cell, d$rep)
fitmv <- function(l, V, ...) rma.mv(y, V, mods = ~ 0 + o, random = ~ o | s, struct = "UN", data = l, ...)
con <- file(a[2], "w"); writeLines("cell,rep,mix1l,mix1u,mix2l,mix2u,z1l,z1u,z2l,z2u,t1l,t1u,t2l,t2u,c1l,c1u,c2l,c2u", con); n <- 0; ddf <- list()
for (g in split(d, factor(key, unique(key)))) {
  k <- nrow(g); m <- rep(NA, 4); f <- rep(NA, 12)
  m <- suppressWarnings(tryCatch({ x <- mixmeta(cbind(y1, y2), S = cbind(v1, cov, v2), data = g, method = "reml")
    if (!isTRUE(x$converged)) stop("not converged"); c(t(summary(x)$coefficients[, c("95%ci.lb", "95%ci.ub")])) }, error = function(e) m))
  l <- data.frame(y = c(rbind(g$y1, g$y2)), o = rep(c("a", "b"), k), s = rep(seq_len(k), each = 2))
  V <- bldiag(lapply(seq_len(k), function(i) matrix(c(g$v1[i], g$cov[i], g$cov[i], g$v2[i]), 2)))
  f <- suppressWarnings(tryCatch({ z <- fitmv(l, V)
    if (is.null(ddf[[paste(k)]])) ddf[[paste(k)]] <- list(t = fitmv(l, V, test = "t")$ddf, contain = fitmv(l, V, test = "t", dfs = "contain")$ddf)
    b <- as.numeric(z$beta); one <- function(q) c(rbind(b - q * z$se, b + q * z$se)); D <- ddf[[paste(k)]]
    c(one(qnorm(.975)), one(qt(.975, D$t)), one(qt(.975, D$contain))) }, error = function(e) f))
  writeLines(paste(c(g$cell[1], g$rep[1], sprintf("%.10g", c(m, f))), collapse = ","), con); n <- n + 1; if (n %% 100 == 0) flush(con)
}
close(con); str(ddf)
cat(R.version.string, "mixmeta", as.character(packageVersion("mixmeta")), "metafor", as.character(packageVersion("metafor")), "\n")
