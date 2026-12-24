# Rscript check.R   Writes reference.json (the page's interval from an independent base R implementation, with metafor's beside it)
# and requires the metafor formulas of simulate.cjs to equal metafor::predict.
suppressWarnings(suppressMessages(library(metafor)))
f <- sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)); here <- dirname(normalizePath(f))
page <- function(y, v, x, x0, M = 200) { df <- length(y) - 2
  fit <- function(t) { w <- 1 / (v + t); X <- cbind(1, x); C <- solve(crossprod(X, w * X)); b <- C %*% crossprod(X, w * y); z <- c(1, x0); c(sum(z * b), c(t(z) %*% C %*% z), sum(w * (y - X %*% b)^2)) }
  up <- function(t) pchisq(fit(t)[3], df, lower.tail = FALSE); p0 <- up(0); u <- p0 + (1 - p0) * (seq_len(M) - .5) / M
  t2 <- c(0, vapply(u, function(q) { hi <- 1 / sum(1 / v); while (up(hi) < q) hi <- hi * 4; uniroot(function(t) up(t) - q, c(0, hi), tol = 1e-13 * hi, maxiter = 1e4)$root }, 0))
  g <- vapply(t2, fit, numeric(3)); w <- c(p0, rep((1 - p0) / M, M)); s <- sqrt(t2 + g[2, ])
  vapply(c(.025, .975), function(p) uniroot(function(q) sum(w * pnorm((q - g[1, ]) / s)) - p, range(g[1, ]) + c(-1, 1) * 10 * max(s), tol = 1e-12 * max(s), maxiter = 1e4)$root, 0) }
data(dat.bcg, package = "metadat"); b <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
sets <- list(list("BCG vaccine at latitude 20 (metadat dat.bcg)", round(as.numeric(b$yi), 4), round(sqrt(as.numeric(b$vi)), 4), b$ablat, 20),
  list("eight studies of the page's own test", c(.10, .30, .50, .20, .90, .40, 1.10, .05), c(.20, .25, .18, .30, .22, .28, .35, .15), 1:8, 4.5))
set.seed(20261224)
for (i in 1:6) { k <- c(5, 8, 12, 20, 6, 10)[i]; v <- runif(k, .01, .15); x <- round(rnorm(k), 3)
  sets[[i + 2]] <- list(sprintf("simulated, %d studies", k), round(.3 + .3 * x + rnorm(k, 0, sqrt(c(.1, .4, .02, .1, 0, .2)[i] + v)), 4), round(sqrt(v), 4), x, c(0, 1.5)[1 + i %% 2]) }
num <- function(a) paste(format(a, digits = 15, trim = TRUE), collapse = ","); R <- NULL; js <- NULL; out <- NULL
for (s in sets) { y <- s[[2]]; v <- s[[3]]^2; x <- s[[4]]; ct <- list(maxiter = 1000, threshold = 1e-12, stepadj = .5)
  m <- rma(y, v, mods = ~ x, test = "knha", control = ct); z <- rma(y, v, mods = ~ x, control = ct); lim <- function(p) c(p$pi.lb, p$pi.ub)
  a <- lim(predict(m, newmods = s[[5]])); r <- lim(predict(m, newmods = s[[5]], predtype = "riley")); d <- lim(predict(z, newmods = s[[5]])); p <- page(y, v, x, s[[5]])
  R <- rbind(R, c(a, r, d)); js <- c(js, sprintf('{"y":[%s],"x":[%s],"v":[%s],"x0":%s}', num(y), num(x), num(v), s[[5]]))
  cat(sprintf("%-46s k=%2d x0=%4.1f tau2 %.3f | page %.3f to %.3f | knha %.3f to %.3f | riley %.3f to %.3f | default %.3f to %.3f\n", s[[1]], length(y), s[[5]], m$tau2, p[1], p[2], a[1], a[2], r[1], r[2], d[1], d[2]))
  out <- c(out, sprintf('{"name":"%s","y":[%s],"se":[%s],"x":[%s],"x0":%s,"lo":%s,"hi":%s,"knha":[%s],"riley":[%s],"default":[%s]}', s[[1]], num(y), num(s[[3]]), num(x), s[[5]], num(p[1]), num(p[2]), num(a), num(r), num(d))) }
tmp <- tempfile(fileext = ".json"); writeLines(paste0("[", paste(js, collapse = ","), "]"), tmp)
J <- as.matrix(read.table(text = system2("node", c(shQuote(file.path(here, "simulate.cjs")), "one", shQuote(tmp)), stdout = TRUE)))
cat("metafor", format(packageVersion("metafor")), " largest gap between simulate.cjs and metafor over", length(R), "limits:", format(max(abs(R - J))), "\n")
writeLines(paste0('{"made":"check.R, R ', getRversion(), ", metafor ", packageVersion("metafor"), '","sets":[\n', paste(out, collapse = ",\n"), "\n]}"), file.path(here, "reference.json"))
if (max(abs(R - J)) > 1e-4) quit(status = 1)
