# Rscript reference.R   Writes reference.json: the page's R^2 interval from an independent R implementation (base R),
# with metafor's R^2 (REML) and the bootstrap intervals of metafor-project.org (tips:ci_for_r2, 1000 resamples) beside it.
suppressWarnings(suppressMessages({ library(metafor); library(boot) }))
r2ci <- function(y, v, x, M = 200) { df <- length(y) - 2; s2 <- var(x)
  fit <- function(t) { f <- lm.wfit(cbind(1, x), y, 1 / (v + t)); w <- 1 / (v + t); c(f$coefficients[[2]], 1 / sum(w * (x - weighted.mean(x, w))^2), sum(w * f$residuals^2)) }
  up <- function(t) pchisq(fit(t)[3], df, lower.tail = FALSE); p0 <- up(0); u <- p0 + (1 - p0) * (seq_len(M) - .5) / M
  t2 <- c(0, vapply(u, function(q) { hi <- 1 / sum(1 / v); while (up(hi) < q) hi <- hi * 4; uniroot(function(t) up(t) - q, c(0, hi), tol = 1e-13 * hi, maxiter = 1e4)$root }, 0))
  f <- vapply(t2, fit, numeric(3)); w <- c(p0, rep((1 - p0) / M, M))
  cdf <- function(odds) sum(w * pchisq(f[1, ]^2 / f[2, ], 1, ncp = pmin(odds * t2 / (s2 * f[2, ]), 1e5), lower.tail = FALSE))
  lim <- function(p) if (cdf(0) >= p) 0 else if (cdf(exp(40)) < p) 1 else plogis(uniroot(function(l) cdf(exp(l)) - p, c(-40, 40), tol = 1e-12)$root)
  c(lim(.025), lim(.975)) }
data(dat.bcg, package = "metadat"); b <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
data(dat.bangertdrowns2004, package = "metadat"); g <- dat.bangertdrowns2004; g <- g[complete.cases(g[c("yi", "vi", "length")]), ]
sets <- list(list("BCG vaccine, latitude (metadat dat.bcg)", round(as.numeric(b$yi), 4), round(sqrt(as.numeric(b$vi)), 4), b$ablat),
  list("Writing to learn, treatment length (metadat dat.bangertdrowns2004)", as.numeric(g$yi), round(sqrt(as.numeric(g$vi)), 4), g$length))
set.seed(20261224); v <- runif(20, .01, .1); x <- round(rnorm(20), 3); sets[[3]] <- list("20 simulated studies, R2 0.6", round(.3 + .4 * x + rnorm(20, 0, sqrt(.1 + v)), 4), round(sqrt(v), 4), x)
v <- runif(8, .01, .1); x <- 1:8; sets[[4]] <- list("8 simulated studies, no effect of the moderator", round(rnorm(8, .3, sqrt(.1 + v)), 4), round(sqrt(v), 4), x)
num <- function(a) paste(format(a, digits = 15, trim = TRUE), collapse = ",")
out <- vapply(sets, function(s) { y <- s[[2]]; v <- s[[3]]^2; x <- s[[4]]; r <- r2ci(y, v, x); d <- data.frame(y, v, x); m <- rma(y, v, mods = ~ x, data = d)
  st <- function(d, i) { r <- try(suppressWarnings(rma(y, v, mods = ~ x, data = d[i, ])), silent = TRUE); if (inherits(r, "try-error") || is.null(r$R2)) NA else r$R2 }
  set.seed(1234); B <- boot(d, st, R = 1000); ci <- NULL; invisible(capture.output(ci <- lapply(c("perc", "bca"), function(t) suppressWarnings(tryCatch({ q <- boot.ci(B, type = t); unname(q[[4]][4:5]) / 100 }, error = function(e) c(NA, NA))))))
  cat(sprintf("%-68s k=%2d R2 %.1f%% | page %.1f to %.1f | percentile %.1f to %.1f | BCa %.1f to %.1f\n", s[[1]], length(y), m$R2, 100 * r[1], 100 * r[2], 100 * ci[[1]][1], 100 * ci[[1]][2], 100 * ci[[2]][1], 100 * ci[[2]][2]))
  sprintf('{"name":"%s","y":[%s],"se":[%s],"x":[%s],"lo":%s,"hi":%s,"metaforR2":%s,"perc":[%s],"bca":[%s]}', s[[1]], num(y), num(s[[3]]), num(x), num(r[1]), num(r[2]), num(m$R2 / 100), gsub("NA", "null", num(ci[[1]])), gsub("NA", "null", num(ci[[2]]))) }, "")
f <- sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))
writeLines(paste0('{"made":"reference.R, R ', getRversion(), ", metafor ", packageVersion("metafor"), ", boot ", packageVersion("boot"), '","sets":[\n', paste(gsub(" +", " ", out), collapse = ",\n"), "\n]}"), file.path(dirname(normalizePath(f)), "reference.json"))
