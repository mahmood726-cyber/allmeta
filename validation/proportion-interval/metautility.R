# Rscript metautility.R <in.csv> <out.csv> <seed>   Adds MetaUtility's intervals to the data sets of simulate.cjs.
# Rscript metautility.R check                        Shows that the fast versions equal MetaUtility::prop_stronger.
suppressWarnings(suppressMessages({ library(boot); library(metafor) }))
calib <- function(y, v) { # MetaUtility::calib_ests with its default DerSimonian-Laird fit
  w <- 1 / v; sw <- sum(w); m <- sum(w * y) / sw; Q <- sum(w * (y - m)^2)
  t <- max(0, (Q - (length(y) - 1)) / (sw - sum(w^2) / sw)); w <- 1 / (v + t); m <- sum(w * y) / sum(w)
  m + sqrt(t / (t + v)) * (y - m) }
calibrated <- function(y, v, q, R = 2000) {
  b <- boot(seq_along(y), function(d, i) mean(calib(y[i], v[i]) > q), R = R); z <- NULL
  invisible(capture.output(z <- suppressWarnings(tryCatch({ ci <- boot.ci(b, type = "bca", conf = .95); c(round(ci$bca[4], 2), round(ci$bca[5], 2)) }, error = function(e) NULL))))
  if (length(z) == 2) z else c(NA, NA) }
parametric <- function(y, v, q) {
  f <- tryCatch(rma.uni(y, v, method = "REML", control = list(maxiter = 1000, stepadj = .5)), error = function(e) NULL)
  if (is.null(f) || f$tau2 <= 0) return(c(NA, NA))
  z <- (q - c(f$b)) / sqrt(f$tau2); p <- 1 - pnorm(z); if (p < .15 || p > .85) return(c(NA, NA))
  s <- sqrt(f$se^2 / f$tau2 + f$se.tau2^2 * (q - c(f$b))^2 / (4 * f$tau2^3)) * dnorm(z)
  c(max(0, p - qnorm(.975) * s), min(1, p + qnorm(.975) * s)) }
a <- commandArgs(TRUE)
if (a[1] == "check") {
  same <- function(x, y) identical(is.na(x), is.na(y)) && all(abs(x - y) < 1e-9, na.rm = TRUE)
  quiet <- function(e) { r <- NULL; invisible(capture.output(r <- suppressWarnings(suppressMessages(e)))); r }
  ok <- 0; n <- 0
  for (i in 1:12) { set.seed(100 + i); k <- c(5, 10, 20)[1 + i %% 3]; v <- runif(k, .01, .2); y <- rnorm(k, .3, sqrt(c(.02, .15)[1 + i %% 2] + v)); q <- c(0, .2)[1 + (i %/% 3) %% 2]; d <- data.frame(yi = y, vi = v)
    set.seed(i); p <- quiet(MetaUtility::prop_stronger(q = q, tail = "above", dat = d, R = 200)); set.seed(i); f <- calibrated(y, v, q, 200)
    m <- rma.uni(y, v, method = "REML", control = list(maxiter = 1000, stepadj = .5)); g <- parametric(y, v, q)
    pp <- if (m$tau2 > 0) quiet(MetaUtility::prop_stronger(q = q, M = c(m$b), t2 = m$tau2, se.M = m$se, se.t2 = m$se.tau2, tail = "above", estimate.method = "parametric", ci.method = "parametric", bootstrap = "never")) else data.frame(lo = NA, hi = NA)
    n <- n + 2; ok <- ok + same(as.numeric(c(p$lo, p$hi)), as.numeric(f)) + same(as.numeric(c(pp$lo, pp$hi)), as.numeric(g))
    cat(sprintf("%2d k=%2d q=%.1f package %s %s | fast %s %s | parametric %s\n", i, k, q, p$lo, p$hi, f[1], f[2], if (anyNA(g)) "none" else paste(round(g, 3), collapse = " "))) }
  cat("identical:", ok, "of", n, " MetaUtility", format(packageVersion("MetaUtility")), " metafor", format(packageVersion("metafor")), "\n")
  if (ok < n) quit(status = 1)
} else {
  d <- read.csv(a[1], header = FALSE); set.seed(as.integer(a[3])); num <- function(s) as.numeric(strsplit(s, " ")[[1]])
  r <- t(vapply(seq_len(nrow(d)), function(i) { y <- num(d$V10[i]); v <- num(d$V11[i]); c(calibrated(y, v, d$V4[i]), parametric(y, v, d$V4[i])) }, numeric(4)))
  write.table(cbind(d[, 1:9], r), a[2], sep = ",", row.names = FALSE, col.names = FALSE, quote = FALSE)
}
