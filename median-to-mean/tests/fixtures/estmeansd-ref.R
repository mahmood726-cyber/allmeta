## Base-R reference for median-to-mean/fivenum-estmeansd.js: a port of estmeansd 1.0.1's qe.mean.sd, bc.mean.sd and
## mln.mean.sd (estmeansd-ref-functions.R), written from the estmeansd 1.0.1 / metaBLUE 1.0.0 source deparsed on pc2
## (9 Dec 2026). estmeansd itself is not installed in webR; this port reproduces every deterministic number that the
## real package gave on pc2 for the four reference rows (QE values, failures and selection; BC avoid.mc = TRUE;
## MLN lambda and Nelder-Mead location/scale, all to the 12 digits printed) -- checked at the end of this script.
##
## What each method records:
##  QE : estmeansd's own fit: optim(L-BFGS-B) per family with estmeansd's starts and bounds; NA (null) where
##       optim() errors (or, for beta, warns). Selected family, mean, SD. Deterministic: the page must match.
##  BC : bc.mean.sd(avoid.mc = TRUE) (deterministic), plus mc.mean/mc.sd = the expectation of the default Monte Carlo.
##  MLN: lambda from optimize(c(0, 10), tol = 0.001, maximum = TRUE) and location/scale = estmeansd's own Nelder-Mead
##       fit (both deterministic; the page ports R's nmmin); mean/SD = the expectation (integral) of estmeansd's
##       10,000-draw Monte Carlo at that fit.
## Zero quantiles: BC and MLN estimate (checked against the real package on pc2, rows zero-min / zero-min-S3 below);
## metafor's conv.fivenum refuses them before calling estmeansd.
##
## Run (cloud): cd median-to-mean/tests/fixtures && NODE_PATH=~/rh/stub node ~/rh/run.js estmeansd-ref.R
## or Rscript estmeansd-ref.R. Writes estmeansd-ref.json. Base R (+ metafor for the conv.fivenum control flow).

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
add("pc2-q345", 100, q1 = 3, median = 4, q3 = 5)
add("pc2-wide-negative", 100, q1 = -100, median = 1, q3 = 100)
add("pc2-S1", 50, min = 1, median = 5, max = 20)
add("pc2-S3", 80, min = 2, q1 = 4, median = 5, q3 = 7, max = 15)
## round 4 (pc2): QE Weibull start falls back to start.val (nlminb warns), BC lambda floored to 0, MLN degenerate fit
add("pc2-r4-skew-S1", 100, min = 0.0122, median = 1.22, max = 1190)
add("pc2-r4-mln-degenerate", 20, q1 = 0.1, median = 0.2, q3 = 0.4)
add("tied-q1-median", 60, q1 = 4, median = 4, q3 = 9)
add("tied-S3", 40, min = 1, q1 = 2, median = 2, q3 = 5, max = 11)
add("zero-min", 45, min = 0, median = 3, max = 14)
add("zero-min-S3", 45, min = 0, q1 = 1, median = 3, q3 = 6, max = 14)
add("tied-all", 50, q1 = 4, median = 4, q3 = 4)
add("err-unordered", 50, q1 = 5, median = 4, q3 = 6)
add("err-n2", 2, q1 = 3, median = 4, q3 = 5)
add("err-nocase", 50, q1 = 3, median = 4, max = 9)

res <- function(f, s) tryCatch(f(s), error = function(e) list(error = conditionMessage(e)))
out <- character(0)
for (s in S) {
  q <- res(qe, s); b <- res(bc, s); m <- res(mln, s)
  fq <- if (!is.null(q$error)) sprintf("{\"error\":%s}", jstr(q$error)) else
    sprintf("{\"mean\":%s,\"sd\":%s,\"dist\":%s,\"tied\":%s,\"S\":{%s}}", jnum(q$mean), jnum(q$sd), jstr(q$dist), tolower(q$tied),
            paste(sprintf("%s:%s", jstr(names(q$values)), jnum(q$values)), collapse = ","))
  fb <- if (!is.null(b$error)) sprintf("{\"error\":%s}", jstr(b$error)) else
    sprintf("{\"mean\":%s,\"sd\":%s,\"location\":%s,\"scale\":%s,\"shape\":%s,\"mc.mean\":%s,\"mc.sd\":%s}", jnum(b$mean), jnum(b$sd), jnum(b$location), jnum(b$scale), jnum(b$shape), jnum(b$mc.mean), jnum(b$mc.sd))
  fm <- if (!is.null(m$error)) sprintf("{\"error\":%s}", jstr(m$error)) else
    sprintf("{\"mean\":%s,\"sd\":%s,\"location\":%s,\"scale\":%s,\"shape\":%s,\"nll\":%s,\"nm.location\":%s,\"nm.scale\":%s}", jnum(m$mean), jnum(m$sd), jnum(m$location), jnum(m$scale), jnum(m$shape), jnum(m$nll), jnum(m$nm.location), jnum(m$nm.scale))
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
## ---------------- the port against the real estmeansd 1.0.1 numbers from pc2 (deterministic parts only)
pc2 <- list(
  list(s = list(n = 100, q1 = 3, median = 4, q3 = 5), qe = c(4, 1.48260221851), qv = c(0, 0.0103073845409, 0.00471502682508, 4.22205519242e-05, 50),
       bc = c(3.99999991691, 1.45674416769, 3.00000110619, 1.50441072965, 1.00000041995), mln = c(1.35879521684, 0.373440768697, 0.000661069613519)),
  list(s = list(n = 100, q1 = -100, median = 1, q3 = 100), qe = c(0.333333333191, 50), qv = 8785.55377834),
  list(s = list(n = 50, min = 1, median = 5, max = 20), qe = c(6.19776322498, 4.79538490907), qv = c(20.166666666667, 0.050052389162, 0.281177607423, NA, NA),
       bc = c(6.05072829849, 4.19944098966, 1.74595183004, 0.778289442484, 0.0998342417631), mln = c(1.57636713726, 0.668739337039, 0.000661069613519)),
  list(s = list(n = 80, min = 2, q1 = 4, median = 5, q3 = 7, max = 15), qe = c(5.80899307375, 2.89442995771), qv = c(12.581339619416, 0.146605404771, 1.298140006476, NA, NA),
       bc = c(5.69939518423, 2.50009365796, 1.65236674082, 0.419507616995, 0), mln = c(1.6465902195, 0.415465079732, 0.000661069613519)),
  ## zero quantile rows (second pc2 run, estmeansd 1.0.1, R 4.6.0): BC avoid.mc = TRUE and MLN estimate them
  list(s = list(n = 45, min = 0, median = 3, max = 14),
       bc = c(3.70081957864, 2.95525013051, 1.4210011162, 1.65414962736, 0.449953205559), mln = c(1.39827330051, 1.64612088187, 0.438136292322)),
  list(s = list(n = 45, min = 0, q1 = 1, median = 3, q3 = 6, max = 14),
       bc = c(3.74616956937, 3.12222287844, 1.40316512124, 1.8887827724, 0.454858911626), mln = c(1.28514329657, 1.74719771834, 0.393188882978)),
  ## round 4 (pc2, estmeansd 1.0.1, 10 Dec 2026): Weibull start = start.val because nlminb warns; selected Weibull
  list(s = list(n = 100, min = 0.0122, median = 1.22, max = 1190), qe = c(63.789533831068, 485.760827645748),
       qv = c(693317.017065378, 1.58705084801631, 1.28753314708406, 0.348439917935987, NA),
       bc = c(19.4763987037058, 272.908811283704, 0.326729017533307, 2.29890164735999, 0)),
  list(s = list(n = 20, q1 = 0.1, median = 0.2, q3 = 0.4), mln = c(-0.10000264653419, 7.86947246653597e-06, 9.99933893038648)))
pc2rel <- 0
rd <- function(a, b) ifelse(is.na(a) & is.na(b), 0, ifelse(b == 0, abs(a), abs(a - b) / abs(b)))
pc2r4.mean <- 0.353994294588452   # pc2 round 4: exact integral at estmeansd's own MLN fit (package MC 0.35415)
pc2rel <- max(pc2rel, abs(mln(list(n = 20, q1 = 0.1, median = 0.2, q3 = 0.4))$mean / pc2r4.mean - 1))
for (r in pc2) {
  if (!is.null(r$qe)) { q <- qe(r$s); pc2rel <- max(pc2rel, rd(c(q$mean, q$sd), r$qe), rd(unname(q$values), r$qv)) }
  if (!is.null(r$bc)) { b <- bc(r$s); pc2rel <- max(pc2rel, rd(c(b$mean, b$sd, b$location, b$scale, b$shape), r$bc)) }
  if (!is.null(r$mln)) { m <- mln(r$s); pc2rel <- max(pc2rel, rd(c(m$nm.location, m$nm.scale, m$shape), r$mln)) }
}
## 1e-8: pc2 printed 12 digits, and the gamma fit value differs by 3e-9 (R 4.6.0 x86-64 long-double sum() vs webR)
if (!is.finite(pc2rel) || pc2rel > 1e-8) stop("the port no longer reproduces estmeansd 1.0.1 on pc2: max rel ", pc2rel)
cat(sprintf("port vs estmeansd 1.0.1 on pc2 (QE, BC avoid.mc, MLN lambda + Nelder-Mead): max relative diff %.3g\n", pc2rel))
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

## ---------------- QE on skewed inputs whose Weibull start depends on estmeansd's nlminb outcome (warn -> start.val,
## root, start.val + 1): 240 pseudo-random S1/S3 rows with SD/mean between ~1 and ~14, for fivenum-weibull-start.js.
set.seed(20261210)
wb <- character(0)
for (i in 1:240) {
  n <- round(exp(runif(1, log(20), log(3000)))); md <- exp(runif(1, -1, 3)); mn <- md * exp(-runif(1, 1, 6)); mx <- md * exp(runif(1, 2, 9))
  s <- if (i %% 3 == 0) list(n = n, min = mn, q1 = md * exp(-runif(1, 0.2, 1)), median = md, q3 = md * exp(runif(1, 0.3, 2)), max = mx)
       else list(n = n, min = mn, median = md, max = mx)
  s <- lapply(s, function(v) signif(v, 4)); s$n <- n
  q <- res(qe, s)
  wb <- c(wb, sprintf("{\"n\":%s,\"min\":%s,\"q1\":%s,\"median\":%s,\"q3\":%s,\"max\":%s,\"qe\":%s}", jnum(s$n), jnum(s$min),
    jnum(if (is.null(s$q1)) NA else s$q1), jnum(s$median), jnum(if (is.null(s$q3)) NA else s$q3), jnum(s$max),
    if (!is.null(q$error)) sprintf("{\"error\":%s}", jstr(q$error)) else sprintf("{\"mean\":%s,\"sd\":%s,\"dist\":%s,\"ks\":%s}", jnum(q$mean), jnum(q$sd), jstr(q$dist), jnum(q$weibull.start))))
}
cat("weibull-start rows:", length(wb), "\n")

writeLines(paste0("{\n\"source\":", jstr(sprintf("R %s base-R port of estmeansd 1.0.1 (estmeansd-ref.R; conv.fivenum control flow from metafor %s)", getRversion(), packageVersion("metafor"))),
  ",\n\"bcVsEstmeansd101MaxRel\":", jnum(maxrel), ",\n\"portVsPc2MaxRel\":", jnum(pc2rel),
  ",\n\"studies\":[\n", paste(out, collapse = ",\n"), "\n],\n\"conv\":[\n", paste(conv, collapse = ",\n"),
  "\n],\n\"weibullStart\":[\n", paste(wb, collapse = ",\n"), "\n],\n\"convErrors\":{", paste(sprintf("%s:%s", jstr(names(errs)), jstr(errs)), collapse = ","), "}\n}\n"), "estmeansd-ref.json")
cat("wrote estmeansd-ref.json:", length(S), "studies\n")
