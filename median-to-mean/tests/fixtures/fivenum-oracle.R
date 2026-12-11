## Oracle for median-to-mean/tests/fivenum-*.test.cjs: metafor::conv.fivenum, run with Rscript (metafor 4.4.0 here).
## For each case: the Shi et al. (2023) skewness test (attributes tval, crit, sig) on the raw scale with dist = "norm",
## and the log-normal estimates of Shi et al. (2020b) (dist = "lnorm", transf = TRUE, test = FALSE) with the test on the
## log scale. App scenario C1 = metafor case 3 (min, q1, median, q3, max); C2 = case 1 (min, median, max); C3 = case 2.
## Usage: Rscript fivenum-oracle.R > fivenum-oracle.json
suppressMessages(library(metafor)); library(jsonlite)
cases <- list(
  list(id = "C1-default", scenario = "C1", n = 50, a = 2.1, q1 = 3.5, m = 4.8, q3 = 6.1, b = 9.9),
  list(id = "C1-skewed", scenario = "C1", n = 1000, a = 1, q1 = 3, m = 4, q3 = 6, b = 30),
  list(id = "C1-small", scenario = "C1", n = 12, a = 0.5, q1 = 1.2, m = 2, q3 = 3.1, b = 7.4),
  list(id = "C2-skewed", scenario = "C2", n = 7, a = 1, m = 3, b = 20),
  list(id = "C2-symmetric", scenario = "C2", n = 300, a = 0.5, m = 4, b = 9),
  list(id = "C3-symmetric", scenario = "C3", n = 10, q1 = 2, m = 3, q3 = 7),
  list(id = "C3-skewed", scenario = "C3", n = 100, q1 = 2, m = 2.5, q3 = 6),
  list(id = "C3-large", scenario = "C3", n = 400, q1 = 2, m = 3, q3 = 4.2))
get <- function(x, k) if (is.null(x[[k]])) NA_real_ else x[[k]]
out <- lapply(cases, function(x) {
  f <- function(dist, test) conv.fivenum(min = get(x, "a"), q1 = get(x, "q1"), median = get(x, "m"), q3 = get(x, "q3"),
                                         max = get(x, "b"), n = x$n, dist = dist, test = test)
  nt <- f("norm", TRUE); nf <- f("norm", FALSE); ln <- f("lnorm", FALSE); lt <- f("lnorm", TRUE)
  list(id = x$id, scenario = x$scenario, n = x$n, a = get(x, "a"), q1 = get(x, "q1"), m = get(x, "m"), q3 = get(x, "q3"), b = get(x, "b"),
       norm = list(tval = attr(nf$mean, "tval"), crit = attr(nf$mean, "crit"), sig = attr(nf$mean, "sig"),
                   mean = nf$mean[1], sd = nf$sd[1], excluded_by_default = is.na(nt$mean[1])),
       lnorm = list(tval = attr(ln$mean, "tval"), crit = attr(ln$mean, "crit"), sig = attr(ln$mean, "sig"),
                    mean = ln$mean[1], sd = ln$sd[1], excluded_by_default = is.na(lt$mean[1])))
})
## A non-positive quantile: conv.fivenum refuses a log-normal fit (its error message is stored).
nonpos <- tryCatch({ conv.fivenum(min = 0, q1 = 1, median = 2, q3 = 3, max = 9, n = 40, dist = "lnorm"); "no error" },
                   error = function(e) conditionMessage(e))
cat(toJSON(list(source = sprintf("R %s, metafor %s, conv.fivenum", getRversion(), packageVersion("metafor")), cases = out,
                lnorm_nonpositive = list(scenario = "C1", n = 40, a = 0, q1 = 1, m = 2, q3 = 3, b = 9, error = nonpos)),
           digits = I(17), auto_unbox = TRUE, pretty = TRUE, na = "null"), "\n")
