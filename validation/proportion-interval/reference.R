# Rscript reference.R   Writes reference.json: the page's share and interval from an independent R implementation
# (numerical integration over tau^2 instead of 200 equal-probability points is used as a second check), with what
# MetaUtility::prop_stronger, meta::cidprop and a flat-prior bayesmeta fit give for the same data.
suppressWarnings(suppressMessages({ library(MetaUtility); library(meta); library(bayesmeta) }))
nodes <- function(y, v, M) { df <- length(y) - 1
  fit <- function(t) { w <- 1 / (v + t); m <- sum(w * y) / sum(w); c(m, 1 / sum(w), sum(w * (y - m)^2)) }
  up <- function(t) pchisq(fit(t)[3], df, lower.tail = FALSE); p0 <- up(0)
  u <- p0 + (1 - p0) * (seq_len(M) - .5) / M
  t2 <- c(0, vapply(u, function(q) { hi <- 1 / sum(1 / v); while (up(hi) < q) hi <- hi * 4; uniroot(function(t) up(t) - q, c(0, hi), tol = 1e-13 * hi, maxiter = 1e4)$root }, 0))
  f <- vapply(t2, fit, numeric(3)); list(w = c(p0, rep((1 - p0) / M, M)), t = t2, m = f[1, ], s = sqrt(f[2, ])) }
share <- function(y, se, cut, M = 200) { n <- nodes(y, se^2, M); cdf <- function(z) sum(n$w * pnorm((cut + sqrt(n$t) * z - n$m) / n$s))
  lim <- function(p) if (cdf(-38) >= p) 0 else if (cdf(38) < p) 1 else pnorm(uniroot(function(z) cdf(z) - p, c(-38, 38), tol = 1e-12)$root)
  c(sum(n$w * pnorm((n$m - cut) / sqrt(n$t + n$s^2))), lim(.025), lim(.975)) }
quiet <- function(e) { r <- NULL; invisible(capture.output(r <- suppressWarnings(suppressMessages(e)))); r }
dat <- list(
  list("small-6 (page example)", c(.1509, .1261, .2041, .2541, .4569, .3886), c(.1334, .1236, .1941, .382, .1469, .2952), .2),
  list("8 studies, clear heterogeneity", c(.1, .9, -.4, .6, .2, 1.2, -.1, .5), c(.1, .12, .2, .15, .1, .2, .18, .3), .3))
data(dat.bcg, package = "metadat"); b <- metafor::escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
dat[[3]] <- list("BCG vaccine, log risk ratios (metadat dat.bcg)", as.numeric(round(b$yi, 4)), round(sqrt(as.numeric(b$vi)), 4), round(log(.8), 4))
set.seed(20261224); v <- runif(20, .01, .1); dat[[4]] <- list("20 simulated studies", round(rnorm(20, .3, sqrt(.05 + v)), 4), round(sqrt(v), 4), .1)
dat[[5]] <- list("2 studies", c(.2, .7), c(.1, .15), .1)
num <- function(x) if (is.na(x)) "null" else format(x, digits = 15)
out <- vapply(dat, function(d) { y <- d[[2]]; se <- d[[3]]; r <- share(y, se, d[[4]]); fine <- share(y, se, d[[4]], 4000)
  set.seed(1); p <- quiet(prop_stronger(q = d[[4]], tail = "above", dat = data.frame(yi = y, vi = se^2)))
  m <- quiet(metagen(y, se, common = FALSE, prediction = TRUE, method.tau = "REML")); cp <- if (m$tau2 >= 0) pt((m$TE.random - d[[4]]) / sqrt(m$tau2 + m$seTE.random^2), length(y) - 1) else NA
  q <- if (length(y) > 3) { bm <- quiet(bayesmeta(y, se, tau.prior = "uniform")); set.seed(2); s <- bm$rposterior(2000);   # improper posterior for 2 studies
    quantile(pnorm((s[, "mu"] - d[[4]]) / s[, "tau"]), c(.025, .975)) } else c(NA, NA)
  message(sprintf("%-48s page method %.4f (%.4f, %.4f) | 4000 points %.4f (%.4f, %.4f) | MetaUtility %.2f (%s, %s) | cidprop formula %.4f | bayesmeta (%.3f, %.3f)", d[[1]], r[1], r[2], r[3], fine[1], fine[2], fine[3], p$est, p$lo, p$hi, cp, q[1], q[2]))
  sprintf('{"name":"%s","y":[%s],"se":[%s],"c":%s,"est":%s,"lo":%s,"hi":%s,"fine":[%s],"metautility":[%s],"bayesmeta":[%s]}', d[[1]], paste(y, collapse = ","), paste(se, collapse = ","), d[[4]], num(r[1]), num(r[2]), num(r[3]),
    paste(vapply(fine, num, ""), collapse = ","), paste(vapply(c(p$est, p$lo, p$hi), num, ""), collapse = ","), paste(vapply(unname(q), num, ""), collapse = ",")) }, "")
f <- sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))
writeLines(paste0('{"made":"reference.R, R ', getRversion(), ', MetaUtility ', packageVersion("MetaUtility"), ', meta ', packageVersion("meta"), ', bayesmeta ', packageVersion("bayesmeta"), '","sets":[\n', paste(out, collapse = ",\n"), "\n]}"), file.path(dirname(f), "reference.json"))
