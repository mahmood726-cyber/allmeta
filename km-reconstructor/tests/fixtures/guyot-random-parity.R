## guyot-random-parity.R - reference fixture for km-reconstructor/tests/guyot_random_parity.test.cjs
##
## The Guyot method on the km-reconstructor page is a line-by-line port of R IPDfromKM 0.1.10 (preprocess + getIPD).
## tests/guyot_parity.test.cjs holds 4 hand-picked cases. This file adds 120 random configurations: Kaplan-Meier
## curves of simulated trials (Weibull events, staggered censoring), "digitised" at 8-120 points with click noise
## (including non-monotone clicks, repeated times, isolated jumps and values above the scale), on the 0-1 or the
## percent scale, with an at-risk table of 2-8 entries or only the total number of patients, with and without a
## reported total number of events. Each is reconstructed with IPDfromKM's own code, sourced from the CRAN source
## (IPDFROMKM_SRC, default /host/cran/ipdfromkm/R); an input IPDfromKM stops on is recorded as refused.
##
## survival::survfit is compiled and not in the bundled WebR. getIPD() calls it only AFTER the pseudo-IPD is built
## The pseudo-IPD is stored run-length encoded: consecutive identical (time, status) rows as one entry with a count.
## (for its accuracy summary), so a plain product-limit stand-in is defined here; it does not touch the IPD.
## Run (bundled WebR 4.5.1, needs dplyr): node <webR runner> guyot-random-parity.R > guyot-random-parity.json
suppressPackageStartupMessages(library(dplyr))
g <- function(x) sprintf("%.15g", x)
arr <- function(x) paste0("[", paste(g(x), collapse = ","), "]")
Surv <- function(time, status) list(time = time, status = status)
survfit <- function(formula, ...) { s <- eval(formula[[2]], parent.frame()); ut <- sort(unique(s$time))
  nr <- vapply(ut, function(t) sum(s$time >= t), 0); ne <- vapply(ut, function(t) sum(s$time == t & s$status == 1), 0)
  list(time = ut, surv = cumprod(1 - ne / nr)) }
src <- Sys.getenv("IPDFROMKM_SRC", "/host/cran/ipdfromkm/R")
source(file.path(src, "preprocess.R")); source(file.path(src, "getIPD.R"))
set.seed(4545)
out <- character(0)
for (i in 1:120) {
  n <- sample(c(25, 60, 150, 400), 1); fu <- sample(c(12, 36, 60, 120), 1)
  t <- rweibull(n, runif(1, .6, 2), runif(1, .3, 1.5) * fu); cz <- pmin(runif(n, fu * runif(1, .2, .9), fu), rexp(n, runif(1, .001, .05) * 12 / fu))
  time <- pmin(t, cz); status <- as.integer(t <= cz)
  ut <- sort(unique(time)); surv <- cumprod(1 - vapply(ut, function(u) sum(time == u & status == 1), 0) / vapply(ut, function(u) sum(time >= u), 0))
  S <- function(u) vapply(u, function(x) { j <- which(ut <= x); if (length(j)) surv[max(j)] else 1 }, 0)
  m <- sample(c(8, 15, 30, 60, 120), 1)
  ct <- sort(c(0, runif(m - 1, 0, max(time))))
  if (i %% 4 == 0) ct <- round(ct, 1)                                  # repeated click times
  cs <- S(ct) + rnorm(m, 0, sample(c(0, 0.002, 0.01), 1))               # click noise, may be non-monotone
  if (i %% 7 == 0) cs[sample(2:m, 1)] <- cs[2] + 0.3                    # an isolated jump
  if (i %% 11 == 0) cs[1] <- 1.02                                       # a click above the scale
  cs[1] <- if (i %% 11 == 0) cs[1] else 1
  maxy <- sample(c(1, 100), 1); cs <- round(cs * maxy, if (maxy == 100) 1 else 3)
  ct <- round(ct, 3)
  nint <- sample(c(1, 1, 2, 3, 4, 6, 8), 1)
  trisk <- if (nint == 1) 0 else round(seq(0, max(time) * runif(1, .6, 1.05), length.out = nint), 2)
  nrisk <- vapply(trisk, function(u) sum(time >= u), 0)
  te <- if (runif(1) < 0.5) sum(status) else NULL
  r <- tryCatch({
    p <- if (nint == 1) preprocess(data.frame(ct, cs), totalpts = n, maxy = maxy) else preprocess(data.frame(ct, cs), trisk = trisk, nrisk = nrisk, maxy = maxy)
    ipd <- suppressWarnings(getIPD(p, armID = 1, tot.events = te))$IPD
    rl <- rle(paste(g(ipd$time), ipd$status)); first <- cumsum(c(1, head(rl$lengths, -1)))
    sprintf("\"refused\":false,\"n\":%d,\"time\":%s,\"status\":%s,\"count\":%s", nrow(ipd), arr(ipd$time[first]), arr(ipd$status[first]), arr(rl$lengths))
  }, error = function(e) sprintf("\"refused\":true,\"error\":\"%s\"", gsub("[\"\\\\\n]", " ", conditionMessage(e))))
  out <- c(out, sprintf("{\"id\":\"r%03d_n%d_m%d_int%d_maxy%d%s\",\"t\":%s,\"s\":%s,\"maxy\":%d,\"trisk\":%s,\"nrisk\":%s,\"tot_events\":%s,%s}",
    i, n, m, nint, maxy, if (is.null(te)) "" else "_te", arr(ct), arr(cs), maxy, arr(trisk), arr(nrisk), if (is.null(te)) "null" else g(te), r))
}
cat(sprintf("{\"meta\":{\"R\":\"%s\",\"IPDfromKM\":\"0.1.10 (CRAN source)\",\"seed\":4545},\"cases\":[\n%s]}\n", R.version.string, paste(out, collapse = ",\n")))
