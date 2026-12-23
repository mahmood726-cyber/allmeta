## Oracle for effect-size-converter/tests/test_ci_level_b8.py: metafor::conv.wald, run with Rscript.
## The SE recovered from a confidence interval of a stated level (conv.wald's `level` argument; transf = log for a
## ratio whose interval is given on the ratio scale). sei = sqrt(vi).
## Usage: Rscript ci-level-oracle.R > ci-level-oracle.json
suppressMessages(library(metafor)); library(jsonlite)
cases <- list(
  list(type = "OR", est = 2,    lo = 1.5,  hi = 2.7,  level = 90),
  list(type = "OR", est = 2,    lo = 1.5,  hi = 2.7,  level = 95),
  list(type = "RR", est = 0.8,  lo = 0.61, hi = 1.05, level = 99),
  list(type = "MD", est = -3.2, lo = -5.9, hi = -0.5, level = 90),
  list(type = "MD", est = -3.2, lo = -5.9, hi = -0.5, level = 99.5))
out <- lapply(cases, function(x) {
  ratio <- x$type %in% c("OR", "RR", "HR", "IRR")
  r <- suppressWarnings(if (ratio) conv.wald(out = x$est, ci.lb = x$lo, ci.ub = x$hi, level = x$level, transf = log, check = FALSE)
                        else conv.wald(out = x$est, ci.lb = x$lo, ci.ub = x$hi, level = x$level, check = FALSE))
  c(x, list(yi = r$yi, sei = sqrt(r$vi)))
})
cat(toJSON(list(source = sprintf("R %s, metafor %s, conv.wald", getRversion(), packageVersion("metafor")), cases = out),
           digits = I(17), auto_unbox = TRUE, pretty = TRUE), "\n")
