# Rscript bayes.R   requires the Bayesian intervals of bayes.cjs to equal bayesmeta::bmr (needs reference.json from check.R)
suppressWarnings(suppressMessages(library(bayesmeta)))
f <- sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)); here <- dirname(normalizePath(f))
ref <- jsonlite::fromJSON(file.path(here, "reference.json"), simplifyVector = FALSE)$sets[1:4]; n <- function(a) as.numeric(unlist(a))
tmp <- tempfile(fileext = ".json"); jsonlite::write_json(lapply(ref, function(s) list(y = n(s$y), v = n(s$se)^2, x = n(s$x), x0 = jsonlite::unbox(s$x0))), tmp, digits = NA)
J <- as.matrix(read.table(text = system2("node", c(shQuote(file.path(here, "bayes.cjs")), "one", shQuote(tmp)), stdout = TRUE)))
gap <- 0   # mean = FALSE: the interval for a new study, not for the mean
for (i in seq_along(ref)) { s <- ref[[i]]; b <- bmr(n(s$y), n(s$se), X = cbind(1, n(s$x)), tau.prior = "uniform")
  q <- b$qpred(c(.025, .975), x = c(1, s$x0), mean = FALSE); gap <- max(gap, abs(q - J[i, ]) / diff(q))
  cat(sprintf("%-46s bmr %.4f to %.4f | bayes.cjs %.4f to %.4f\n", s$name, q[1], q[2], J[i, 1], J[i, 2])) }
cat("bayesmeta", format(packageVersion("bayesmeta")), " largest gap, share of the width:", format(gap), "\n"); if (gap > .01) quit(status = 1)
