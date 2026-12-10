# Generates copas-input-fixture.json: R reference values for shared/copas-input.js
# (study-data conversions, the copas() summary block, the unadjusted random-effects row).
#   "C:\Program Files\R\R-4.6.0\bin\Rscript.exe" --vanilla copas/tests/fixtures/gen-copas-input-fixture.R
# Run from the repo root. Needs metasens 1.5-3, meta 8.5-0, metafor 5.0-1, jsonlite.
options(warn = 1)
# Optional private library holding the pinned metafor: set ALM_RLIB to its path.
if (nzchar(Sys.getenv("ALM_RLIB"))) .libPaths(c(Sys.getenv("ALM_RLIB"), .libPaths()))
suppressMessages({ library(meta); library(metasens); library(jsonlite) })
stopifnot(as.character(packageVersion("metasens")) == "1.5.3", as.character(packageVersion("meta")) == "8.5.0",
          as.character(packageVersion("metafor")) == "5.0.1")
enc <- function(x) lapply(as.numeric(x), function(y) if (is.na(y)) "NaN" else if (is.infinite(y)) (if (y > 0) "Inf" else "-Inf") else y)
data(Fleiss1993bin, package = "meta"); data(Fleiss1993cont, package = "meta")
B <- list(a = c(Fleiss1993bin$d.asp, 0, 0, 1, 20, 2.5), n1 = c(Fleiss1993bin$n.asp, 20, 15, 30, 20, 30),
          c = c(Fleiss1993bin$d.plac, 2, 0, 30, 22, 4), n2 = c(Fleiss1993bin$n.plac, 22, 15, 30, 22, 31))
C <- list(n1 = c(Fleiss1993cont$n.psyc, 1, 1, 10, 10, 10), m1 = c(Fleiss1993cont$mean.psyc, 5, 5, 5, 5, -5),
          s1 = c(Fleiss1993cont$sd.psyc, 1, 1, 0, 0, 1), n2 = c(Fleiss1993cont$n.cont, 5, 1, 12, 12, 12),
          m2 = c(Fleiss1993cont$mean.cont, 4, 4, 4, 4, 4), s2 = c(Fleiss1993cont$sd.cont, 1.2, 1.2, 1.2, 0, 1.2))
out <- list(binary = list(input = B), continuous = list(input = C))
for (sm in c("OR", "RR", "RD", "ASD")) {
  x <- metabin(B$a, B$n1, B$c, B$n2, sm = sm, method = "Inverse", incr = 0.5, method.incr = "only0", allstudies = FALSE)
  out$binary[[sm]] <- list(TE = enc(x$TE), seTE = enc(x$seTE))
}
for (sm in c("MD", "SMD", "ROM")) {
  x <- suppressWarnings(metacont(C$n1, C$m1, C$s1, C$n2, C$m2, C$s2, sm = sm, pooledvar = FALSE, method.smd = "Hedges", exact.smd = TRUE))
  out$continuous[[sm]] <- list(TE = enc(x$TE), seTE = enc(x$seTE))
}
CI <- list(te = c(0.2, 0.4, 0.1, NA, 0.3), lo = c(0.05, 0.1, -0.2, 0, 0.3), up = c(0.35, 0.7, 0.4, 0.5, 0.3))
out$ci <- list(input = CI)
for (L in c(0.95, 0.9)) {
  x <- metagen(CI$te, lower = CI$lo, upper = CI$up, level.ci = L)
  out$ci[[paste0("log", L)]] <- list(TE = enc(x$TE), seTE = enc(x$seTE))
  y <- metagen(exp(CI$te), lower = exp(CI$lo), upper = exp(CI$up), level.ci = L, sm = "OR", transf = FALSE)
  out$ci[[paste0("ratio", L)]] <- list(TE = enc(y$TE), seTE = enc(y$seTE))
}
# summary block and unadjusted row: the page's default data, DL start, ngrid 10, level 0.9
TE <- c(.25, .18, .40, .30, .12, .55, .22, .32, .45, .28); se <- c(.08, .10, .15, .09, .07, .20, .08, .12, .17, .10)
r <- copas(metagen(TE, se, method.tau = "DL", level.ma = 0.9), ngrid = 10, level.ma = 0.9, warn = -1)
out$fit <- list(TE = TE, seTE = se, ngrid = 10, level = 0.9, gamma0_range = enc(r$gamma0.range), gamma1_range = enc(r$gamma1.range),
                seTE_max = enc(max(r$seTE)), publprob_range = enc(range(pnorm(r$gamma0 + r$gamma1 / max(r$seTE)))),
                TE_random = enc(r$TE.random), seTE_random = enc(r$seTE.random), tau = enc(r$tau),
                lower_random = enc(r$lower.random), upper_random = enc(r$upper.random),
                statistic_random = enc(r$statistic.random), pval_random = enc(r$pval.random))
out$versions <- list(R = paste(R.version$major, R.version$minor, sep = "."), metasens = as.character(packageVersion("metasens")),
                     meta = as.character(packageVersion("meta")), metafor = as.character(packageVersion("metafor")))
writeLines(toJSON(out, auto_unbox = TRUE, digits = I(17), pretty = TRUE), "copas/tests/fixtures/copas-input-fixture.json")
