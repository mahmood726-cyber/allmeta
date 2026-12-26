# Rscript check.R   bootstrap.cjs against metafor + boot: same data, same resamples, same intervals (percent of R^2 / 100).
suppressWarnings(suppressMessages({ library(metafor); library(boot) }))
f <- sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)); here <- dirname(normalizePath(f)); ok <- TRUE; js <- NULL; R <- NULL
for (i in 1:8) { set.seed(500 + i); k <- c(20, 30)[1 + i %% 2]; v <- runif(k, .01, .08); x <- rnorm(k); y <- .3 + c(.3, .6)[1 + (i %/% 2) %% 2] * x + rnorm(k, 0, sqrt(.15 + v)); d <- data.frame(y, v, x)
  st <- function(d, i) { r <- try(suppressWarnings(rma(y, v, mods = ~ x, data = d[i, ], control = list(maxiter = 1000, threshold = 1e-10))), silent = TRUE); if (inherits(r, "try-error")) NA else r$R2 / 100 }
  set.seed(i); b <- boot(d, st, R = 399); I <- boot.array(b, indices = TRUE); ci <- NULL
  invisible(capture.output({ p <- suppressWarnings(tryCatch(boot.ci(b, type = "perc")$percent[4:5], error = function(e) c(NA, NA))); q <- suppressWarnings(tryCatch(boot.ci(b, type = "bca")$bca[4:5], error = function(e) c(NA, NA))) }))
  if (is.null(p)) p <- c(NA, NA); if (is.null(q)) q <- c(NA, NA)
  R <- rbind(R, c(b$t0, p, q)); num <- function(a) paste0("[", paste(format(a, digits = 17, trim = TRUE), collapse = ","), "]")
  js <- c(js, sprintf('{"y":%s,"x":%s,"v":%s,"I":[%s]}', num(y), num(x), num(v), paste(apply(I - 1, 1, function(r) paste0("[", paste(r, collapse = ","), "]")), collapse = ",")))
}
tmp <- tempfile(fileext = ".json"); writeLines(paste0("[", paste(js, collapse = ","), "]"), tmp)
J <- as.matrix(read.table(text = system2("node", c(shQuote(file.path(here, "bootstrap.cjs")), shQuote(tmp)), stdout = TRUE)))
print(round(cbind(R, J), 4)); same <- all(is.na(R) == is.na(J)); gap <- max(abs(R - J), na.rm = TRUE)
cat("columns 1-5 metafor + boot (R2, perc, bca), 6-10 bootstrap.cjs; same missing:", same, " largest gap:", format(gap), " metafor", format(packageVersion("metafor")), " boot", format(packageVersion("boot")), "\n")
if (!same || gap > .005) quit(status = 1)
