## Independent base-R reference for median-to-mean/fivenum-estmeansd.js: the three estmeansd methods that
## metafor::conv.fivenum calls for method = "qe", "bc" and "mln", written from the published definitions
## (McGrath et al. 2020 QE and BC, Cai et al. 2021 MLN), NOT from the estmeansd source (unreachable in the cloud,
## and estmeansd is not installed in webR). Every optimum is found with several starts and tight tolerances, so the
## fixture records the best fit under each definition; estmeansd's own optimiser (one start each) can stop elsewhere.
## tests/estmeansd-pc2-check.R checks this fixture against the real estmeansd and metafor on a machine that has them.
##
## Definitions used (each states the reading taken where the papers leave a choice):
##  Scenario S1 = min/median/max, S2 = q1/median/q3, S3 = all five. Checks: 3 <= n <= 1e6, values non-decreasing,
##  first and last supplied value differ.
##  QE  (McGrath 2020): for each candidate family F(.; theta) minimise S(theta) = sum_j (F^-1(p_j; theta) - x_j)^2 with
##      p = 1/n, 0.25, 0.5, 0.75, 1 - 1/n for min, q1, median, q3, max. Families and box constraints (qe.fit.control
##      defaults as documented): normal (sigma >= 1e-3), log-normal (sigma >= 1e-3), gamma (shape, rate in [1e-3, 40]),
##      Weibull (shape, scale in [1e-3, 50]), beta (shape1, shape2 in [1e-3, 40]). Normal only if any value < 0;
##      beta only if every value lies in [0, 1]. The family with the smallest S is selected; mean and SD are that
##      distribution's moments.
##  BC  (McGrath 2020): lambda = optimize(symmetry criterion, c(-2, 3))$minimum (default tol), floored at 0;
##      location/scale = Luo mean and Wan SD of the Box-Cox transformed quantiles; mean/SD = moments of the inverse
##      Box-Cox transform of N(location, scale^2) truncated symmetrically at +-|location + 1/lambda|/scale
##      (estmeansd avoid.mc = TRUE, preserve.tail = FALSE), or log-normal moments when lambda < 0.01.
##      This matches estmeansd 1.0.1 output already stored in boxcox-oracle.json (checked below).
##  MLN (Cai et al. 2021): joint maximum likelihood of (mu, sigma, lambda), lambda in [0, 3], from the likelihood of the
##      reported order statistics of a sample of size n from a Box-Cox-normal distribution (Jacobian included).
##      Ranks: min 1, q1 floor(n/4)+1, median floor(n/2)+1, q3 floor(3n/4)+1, max n. Mean/SD as for BC.
##
## Run (cloud): cd median-to-mean/tests/fixtures && NODE_PATH=~/rh/stub node ~/rh/run.js estmeansd-ref.R
## or Rscript estmeansd-ref.R. Writes estmeansd-ref.json. Base R only.

source("estmeansd-ref-functions.R")

## ---------------- studies (realistic clinical summaries, a grid over n, and edge cases)
S <- list()
add <- function(id, n, min = NA, q1 = NA, median = NA, q3 = NA, max = NA)
  S[[length(S) + 1]] <<- list(id = id, n = n, min = min, q1 = q1, median = median, q3 = q3, max = max)
add("los-days", 84, min = 1, q1 = 3, median = 5, q3 = 9, max = 41)
add("los-days-S1", 84, min = 1, median = 5, max = 41)
add("los-days-S2", 84, q1 = 3, median = 5, q3 = 9)
add("crp", 212, q1 = 4.2, median = 11.5, q3 = 38.0)
add("age", 57, min = 19, median = 46, max = 79)
add("age-S3", 57, min = 19, q1 = 35, median = 46, q3 = 58, max = 79)
add("bmi", 1340, min = 16.2, q1 = 23.1, median = 26.4, q3 = 30.2, max = 51.7)
add("hba1c", 33, q1 = 6.8, median = 7.4, q3 = 8.3)
add("hba1c-S1", 33, min = 5.6, median = 7.4, max = 11.9)
add("ldl-mmol", 410, min = 1.1, q1 = 2.4, median = 3.0, q3 = 3.7, max = 6.9)
add("troponin", 96, min = 3, q1 = 12, median = 41, q3 = 160, max = 2400)
add("troponin-S2", 96, q1 = 12, median = 41, q3 = 160)
add("ef-fraction", 120, min = 0.18, q1 = 0.35, median = 0.45, q3 = 0.55, max = 0.72)
add("ef-fraction-S2", 120, q1 = 0.35, median = 0.45, q3 = 0.55)
add("prop-S1", 40, min = 0.02, median = 0.21, max = 0.64)
add("negative-change", 48, min = -12.5, q1 = -4.1, median = -1.0, q3 = 2.2, max = 9.8)
add("negative-S2", 48, q1 = -4.1, median = -1.0, q3 = 2.2)
add("large-scale", 150, min = 1200, q1 = 2500, median = 3100, q3 = 3800, max = 7900)
add("small-n", 8, min = 2.1, median = 4.0, max = 9.5)
add("small-n-S3", 7, min = 2.1, q1 = 3.0, median = 4.0, q3 = 5.6, max = 9.5)
add("symmetric", 100, q1 = 3, median = 4, q3 = 5)
add("left-skew", 60, min = 10, q1 = 52, median = 61, q3 = 66, max = 70)
for (n in c(10, 30, 100, 1000)) {
  add(sprintf("grid-S1-n%g", n), n, min = 1, median = 3, max = 12)
  add(sprintf("grid-S2-n%g", n), n, q1 = 2, median = 3, q3 = 5)
  add(sprintf("grid-S3-n%g", n), n, min = 1, q1 = 2, median = 3, q3 = 5, max = 12)
}
add("err-unordered", 50, q1 = 5, median = 4, q3 = 6)
add("err-tied", 50, q1 = 4, median = 4, q3 = 4)
add("err-n2", 2, q1 = 3, median = 4, q3 = 5)
add("err-nocase", 50, q1 = 3, median = 4, max = 9)

res <- function(f, s) tryCatch(f(s), error = function(e) list(error = conditionMessage(e)))
out <- character(0)
for (s in S) {
  q <- res(qe, s); b <- res(bc, s); m <- res(mln, s)
  fq <- if (!is.null(q$error)) sprintf("{\"error\":%s}", jstr(q$error)) else
    sprintf("{\"mean\":%s,\"sd\":%s,\"dist\":%s,\"S\":{%s}}", jnum(q$mean), jnum(q$sd), jstr(q$dist),
            paste(sprintf("%s:%s", jstr(names(q$values)), jnum(q$values)), collapse = ","))
  fb <- if (!is.null(b$error)) sprintf("{\"error\":%s}", jstr(b$error)) else
    sprintf("{\"mean\":%s,\"sd\":%s,\"location\":%s,\"scale\":%s,\"shape\":%s}", jnum(b$mean), jnum(b$sd), jnum(b$location), jnum(b$scale), jnum(b$shape))
  fm <- if (!is.null(m$error)) sprintf("{\"error\":%s}", jstr(m$error)) else
    sprintf("{\"mean\":%s,\"sd\":%s,\"location\":%s,\"scale\":%s,\"shape\":%s,\"nll\":%s}", jnum(m$mean), jnum(m$sd), jnum(m$location), jnum(m$scale), jnum(m$shape), jnum(m$nll))
  out <- c(out, sprintf("{\"id\":%s,\"n\":%s,\"min\":%s,\"q1\":%s,\"median\":%s,\"q3\":%s,\"max\":%s,\"qe\":%s,\"bc\":%s,\"mln\":%s}",
    jstr(s$id), jnum(s$n), jnum(s$min), jnum(s$q1), jnum(s$median), jnum(s$q3), jnum(s$max), fq, fb, fm))
}

## ---------------- cross-check of the BC definition against estmeansd 1.0.1 output already in the repo
bo <- readLines("boxcox-oracle.json")
## minimal parser for that file's flat structure: pull the numbers we need with regexes
txt <- paste(bo, collapse = "\n")
blocks <- strsplit(txt, "\\{\\s*\"id\":")[[1]][-1]
num1 <- function(b, k) { m <- regmatches(b, regexpr(paste0("\"", k, "\": *[-0-9.eE+]+"), b)); if (!length(m)) NA else as.numeric(sub(".*: *", "", m)) }
maxrel <- 0; nchk <- 0
for (b in blocks) {
  if (grepl("\"error\"", b)) next
  s <- list(n = num1(b, "n"), min = num1(b, "min.val"), q1 = num1(b, "q1.val"), median = num1(b, "med.val"),
            q3 = num1(b, "q3.val"), max = num1(b, "max.val"))
  r <- bc(s)
  for (k in c("est.mean", "est.sd")) {
    w <- num1(b, k); g <- if (k == "est.mean") r$mean else r$sd
    maxrel <- max(maxrel, abs(g - w) / abs(w)); nchk <- nchk + 1
  }
}
cat(sprintf("BC reference vs estmeansd 1.0.1 (boxcox-oracle.json, avoid.mc=TRUE): %d values, max relative diff %.3g\n", nchk, maxrel))

## ---------------- metafor::conv.fivenum's own control flow around estmeansd (test switching, refusals, NA on error,
## the 'dist' attribute). estmeansd is not installed here, so conv.fivenum is copied from metafor with every
## estmeansd::<m>.mean.sd call pointed at the reference functions above (and the requireNamespace() check removed).
## Everything else is metafor's code, run as is.
suppressPackageStartupMessages(library(metafor))
src <- deparse(metafor::conv.fivenum)
src <- gsub("estmeansd::", "stub.", src, fixed = TRUE)
src <- gsub("!requireNamespace(\"estmeansd\", quietly = TRUE)", "FALSE", src, fixed = TRUE)
cf <- eval(parse(text = src)); environment(cf) <- asNamespace("metafor")
stub <- function(f) function(min.val = NA, q1.val = NA, med.val = NA, q3.val = NA, max.val = NA, n) {
  r <- f(list(n = n, min = min.val, q1 = q1.val, median = med.val, q3 = q3.val, max = max.val))
  list(est.mean = r$mean, est.sd = r$sd, selected.dist = r$dist)
}
assign("stub.qe.mean.sd", stub(qe), envir = globalenv())
assign("stub.bc.mean.sd", stub(bc), envir = globalenv())
assign("stub.mln.mean.sd", stub(mln), envir = globalenv())
environment(cf) <- local({ e <- new.env(parent = asNamespace("metafor")); e$stub.qe.mean.sd <- stub(qe)
  e$stub.bc.mean.sd <- stub(bc); e$stub.mln.mean.sd <- stub(mln); e })
D <- list(
  mixed = data.frame(id = c("los-days", "crp", "age", "n4", "no-case", "c1-skew", "no-median", "prop"),
    n = c(84, 212, 57, 4, 50, 10, 40, 40), min = c(1, NA, 19, 1, NA, 0.4, 1, 0.02), q1 = c(3, 4.2, NA, 2, 2, NA, NA, NA),
    median = c(5, 11.5, 46, 3, 3, NA, NA, 0.21)[c(1, 2, 3, 4, 5, 6, 7, 8)], q3 = c(9, 38, NA, 4, NA, NA, NA, NA),
    max = c(41, NA, 79, 5, 9, 19.5, 6, 0.64)),
  negative = data.frame(id = c("neg-skew", "pos-skew-a", "sym", "pos-skew-b", "neg-sym"),
    n = c(20, 10, 30, 10, 30), min = c(-10, 0.4, 1.2, 0.4, -9), q1 = NA, median = c(-8, 2.2, 5.1, 2.2, 0.1), q3 = NA,
    max = c(30, 19.5, 9.3, 19.5, 9.4)))
D$mixed$median[6] <- 2.2
conv <- character(0)
for (dn in names(D)) for (m in c("qe", "bc", "mln")) for (tst in c(TRUE, FALSE)) {
  d <- D[[dn]]
  r <- tryCatch(cf(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, data = d, method = m, test = tst, append = FALSE),
                error = function(e) conditionMessage(e))
  if (is.character(r)) {
    conv <- c(conv, sprintf("{\"data\":%s,\"method\":%s,\"test\":%s,\"error\":%s}", jstr(dn), jstr(m), tolower(tst), jstr(r)))
    next
  }
  rows <- sprintf("{\"id\":%s,\"mean\":%s,\"sd\":%s,\"tval\":%s,\"crit\":%s,\"sig\":%s,\"dist\":%s}", jstr(d$id), jnum(r$mean), jnum(r$sd),
    jnum(attr(r$mean, "tval")), jnum(attr(r$mean, "crit")), ifelse(is.na(attr(r$mean, "sig")), "null", tolower(attr(r$mean, "sig"))),
    jstr(attr(r$mean, "dist")))
  conv <- c(conv, sprintf("{\"data\":%s,\"method\":%s,\"test\":%s,\"rows\":[%s]}", jstr(dn), jstr(m), tolower(tst), paste(rows, collapse = ",")))
}
errs <- c(
  mismatch = tryCatch({ cf(min = 1, median = 3, max = 9, n = 20, method = c("qe", "luo/wan/shi")); NA }, error = function(e) conditionMessage(e)),
  nonpositive = tryCatch({ cf(min = c(1, 0), median = c(3, 4), max = c(9, 9), n = c(20, 20), method = "bc"); NA }, error = function(e) conditionMessage(e)))
cat("conv.fivenum runs:", length(conv), "\n")

writeLines(paste0("{\n\"source\":", jstr(sprintf("R %s base-R reference (estmeansd-ref.R; conv.fivenum control flow from metafor %s); not estmeansd", getRversion(), packageVersion("metafor"))),
  ",\n\"bcVsEstmeansd101MaxRel\":", jnum(maxrel),
  ",\n\"studies\":[\n", paste(out, collapse = ",\n"), "\n],\n\"conv\":[\n", paste(conv, collapse = ",\n"),
  "\n],\n\"convErrors\":{", paste(sprintf("%s:%s", jstr(names(errs)), jstr(errs)), collapse = ","), "}\n}\n"), "estmeansd-ref.json")
cat("wrote estmeansd-ref.json:", length(S), "studies\n")
