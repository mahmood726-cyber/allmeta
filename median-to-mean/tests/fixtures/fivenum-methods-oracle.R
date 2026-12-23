## Oracle for median-to-mean/tests/fivenum-methods.test.cjs: metafor::conv.fivenum (metafor 4.8-0) over a grid of
## studies (its case 1 = min/median/max, case 2 = q1/median/q3, case 3 = all five; n < 5; tied quantiles; patterns
## with no case) and settings (every method the page implements, dist = "norm"/"lnorm", test = TRUE/FALSE,
## transf = FALSE), plus integrate() for the Walter-Yao expected range on a dense grid of n.
## Base R + metafor only (no jsonlite): JSON is written by hand with 17 significant digits.
## Run (cloud): cd median-to-mean/tests/fixtures && NODE_PATH=~/rh/stub node ~/rh/run.js fivenum-methods-oracle.R
## or with a local R:  Rscript fivenum-methods-oracle.R   (writes fivenum-methods-oracle.json next to this file)
suppressPackageStartupMessages(library(metafor))

jnum <- function(x) ifelse(is.na(x), "null", ifelse(is.infinite(x), ifelse(x > 0, "\"Inf\"", "\"-Inf\""), sprintf("%.17g", x)))
jlgl <- function(x) ifelse(is.na(x), "null", ifelse(x, "true", "false"))
jstr <- function(x) ifelse(is.na(x), "null", paste0("\"", gsub("\"", "\\\\\"", x), "\""))
jarr <- function(v) paste0("[", paste(v, collapse = ","), "]")

## ---- studies (columns as conv.fivenum arguments)
S <- list()
add <- function(id, n, min = NA, q1 = NA, median = NA, q3 = NA, max = NA)
  S[[length(S) + 1]] <<- data.frame(id = id, n = n, min = min, q1 = q1, median = median, q3 = q3, max = max)
ns <- c(5, 6, 10, 15, 16, 25, 26, 40, 70, 71, 100, 300, 1000, 1e4, 1e5)
for (n in ns) {
  add(sprintf("c1-sym-n%g", n), n, min = 1.2, median = 5.1, max = 9.3)
  add(sprintf("c1-skew-n%g", n), n, min = 0.4, median = 2.2, max = 19.5)
  add(sprintf("c2-sym-n%g", n), n, q1 = 3.4, median = 4.9, q3 = 6.5)
  add(sprintf("c2-skew-n%g", n), n, q1 = 1.1, median = 1.6, q3 = 5.8)
  add(sprintf("c3-sym-n%g", n), n, min = 1.0, q1 = 3.6, median = 5.0, q3 = 6.3, max = 9.1)
  add(sprintf("c3-skew-n%g", n), n, min = 0.3, q1 = 1.5, median = 2.4, q3 = 4.9, max = 22.0)
}
## realistic clinical summaries
add("los-days", 84, min = 1, q1 = 3, median = 5, q3 = 9, max = 41)
add("crp", 212, q1 = 4.2, median = 11.5, q3 = 38.0)
add("age", 57, min = 19, median = 46, max = 79)
add("bmi", 1340, min = 16.2, q1 = 23.1, median = 26.4, q3 = 30.2, max = 51.7)
add("hba1c", 33, q1 = 6.8, median = 7.4, q3 = 8.3)
add("negative-values", 48, min = -12.5, q1 = -4.1, median = -1.0, q3 = 2.2, max = 9.8)
add("large-scale", 150, min = 1200, q1 = 2500, median = 3100, q3 = 3800, max = 7900)
## edge cases
add("c3-q1-eq-median", 40, min = 1, q1 = 3, median = 3, q3 = 6, max = 12)
add("c2-q1-eq-median", 40, q1 = 3, median = 3, q3 = 6)
add("c2-median-eq-q3", 30, q1 = 2, median = 5, q3 = 5)
add("c1-min-eq-median", 20, min = 2, median = 2, max = 8)
add("c2-all-tied", 25, q1 = 4, median = 4, q3 = 4)            # T = NaN
add("c1-all-tied", 25, min = 4, median = 4, max = 4)
add("c3-min-eq-q1", 60, min = 2, q1 = 2, median = 4, q3 = 7, max = 15)
add("c3-iqr-tied", 60, min = 1, q1 = 4, median = 4, q3 = 4, max = 9)
add("n-below-5", 4, min = 1, q1 = 2, median = 3, q3 = 4, max = 5)
add("n-exactly-5", 5, min = 1, q1 = 2, median = 3, q3 = 4, max = 5)
add("no-case-min-q1-q3", 50, min = 1, q1 = 2, median = 3, q3 = 4)   # min with q1/q3 but no max: no case
add("no-case-q1-max", 50, q1 = 2, median = 3, max = 9)
add("median-missing-c2", 50, q1 = 2, q3 = 6)
add("fractional-n", 37.5, q1 = 2, median = 3, q3 = 5)
studies <- do.call(rbind, S)

## ---- settings
settings <- list(
  list(id = "default",            method = "default",                     dist = "norm",  test = TRUE,  transf = TRUE),
  list(id = "default-notest",     method = "default",                     dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "hozo2005",           method = "hozo2005",                    dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "wan2014",            method = "wan2014",                     dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "walter2007",         method = "walter2007",                  dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "bland2015",          method = "bland2015",                   dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "luo2016-shi2020",    method = c("luo2016", "shi2020"),        dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "hozo-walter",        method = c("hozo2005", "walter2007"),    dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "walter-hozo",        method = c("walter2007", "hozo2005"),    dist = "norm",  test = FALSE, transf = TRUE),
  list(id = "wan2014-test",       method = "wan2014",                     dist = "norm",  test = TRUE,  transf = TRUE),
  list(id = "lnorm",              method = "default",                     dist = "lnorm", test = FALSE, transf = TRUE),
  list(id = "lnorm-test",         method = "default",                     dist = "lnorm", test = TRUE,  transf = TRUE),
  list(id = "lnorm-notransf",     method = "default",                     dist = "lnorm", test = FALSE, transf = FALSE),
  list(id = "lnorm-hozo-switch",  method = "hozo2005",                    dist = "lnorm", test = FALSE, transf = TRUE))

pos <- with(studies, (is.na(min) | min > 0) & (is.na(q1) | q1 > 0) & (is.na(median) | median > 0) &
                     (is.na(q3) | q3 > 0) & (is.na(max) | max > 0))
runs <- character(0)
for (s in settings) {
  d <- if (s$dist == "lnorm") studies[pos, ] else studies
  warn <- character(0)
  r <- withCallingHandlers(
    conv.fivenum(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, data = d,
                 method = s$method, dist = s$dist, test = s$test, transf = s$transf, append = FALSE),
    warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  rows <- sprintf("{\"id\":%s,\"mean\":%s,\"sd\":%s,\"tval\":%s,\"crit\":%s,\"sig\":%s}",
                  jstr(d$id), jnum(r$mean), jnum(r$sd), jnum(attr(r$mean, "tval")), jnum(attr(r$mean, "crit")),
                  jlgl(attr(r$mean, "sig")))
  runs <- c(runs, sprintf("{\"id\":%s,\"method\":%s,\"dist\":%s,\"test\":%s,\"transf\":%s,\"warnings\":%s,\"rows\":%s}",
                          jstr(s$id), jarr(jstr(s$method)), jstr(s$dist), jlgl(s$test), jlgl(s$transf),
                          jarr(jstr(warn)), jarr(rows)))
}

## ---- per-study dist vector (mixed norm / lnorm in one call)
mixd <- studies[pos, ][1:12, ]
mixdist <- rep(c("norm", "lnorm"), length.out = nrow(mixd))
rm <- conv.fivenum(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, data = mixd, dist = mixdist,
                   test = FALSE, append = FALSE)
mixed <- sprintf("{\"studies\":%s,\"dist\":%s,\"mean\":%s,\"sd\":%s,\"tval\":%s}", jarr(jstr(mixd$id)), jarr(jstr(mixdist)),
                 jarr(jnum(rm$mean)), jarr(jnum(rm$sd)), jarr(jnum(attr(rm$mean, "tval"))))

## ---- errors (R stops the whole call)
err <- function(expr) tryCatch({ force(expr); NA_character_ }, error = function(e) conditionMessage(e))
errors <- c(
  sprintf("{\"id\":\"unordered\",\"message\":%s}", jstr(err(conv.fivenum(min = c(1, 1), q1 = c(2, 5), median = c(3, 4),
    q3 = c(4, 6), max = c(5, 9), n = c(20, 20))))),
  sprintf("{\"id\":\"lnorm-nonpositive\",\"message\":%s}", jstr(err(conv.fivenum(min = c(1, 0), median = c(3, 4),
    max = c(5, 9), n = c(20, 20), dist = "lnorm")))))

## ---- Walter-Yao expected range: integrate() as conv.fivenum calls it (NA where integrate() stops)
intfun <- function(x, n) { alpha <- pnorm(x); 1 - (1 - alpha)^n - alpha^n }
wn <- c(5:400, 450, 500, 750, 1000, 2500, 5000, 7500, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 1e7, 37.5, 12.25)
wv <- sapply(wn, function(n) tryCatch(integrate(intfun, lower = -Inf, upper = Inf, n = n)$value, error = function(e) NA_real_))

json <- paste0("{\n\"source\":", jstr(sprintf("R %s, metafor %s, conv.fivenum", getRversion(), packageVersion("metafor"))),
  ",\n\"studies\":[", paste(sprintf("{\"id\":%s,\"n\":%s,\"min\":%s,\"q1\":%s,\"median\":%s,\"q3\":%s,\"max\":%s}",
    jstr(studies$id), jnum(studies$n), jnum(studies$min), jnum(studies$q1), jnum(studies$median), jnum(studies$q3),
    jnum(studies$max)), collapse = ",\n"), "],\n\"runs\":[", paste(runs, collapse = ",\n"), "],\n\"mixed\":", mixed,
  ",\n\"errors\":[", paste(errors, collapse = ","), "],\n\"walter\":{\"n\":", jarr(jnum(wn)), ",\"value\":", jarr(jnum(wv)),
  "}\n}\n")
writeLines(json, "fivenum-methods-oracle.json")
cat("wrote fivenum-methods-oracle.json:", nrow(studies), "studies,", length(settings), "settings\n")
