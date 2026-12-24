source(file.path(Sys.getenv("TDBENCH_JOBS", "."), "common.R"))
suppressPackageStartupMessages({library(rpact); library(gsDesign)})
say("rpact %s ; gsDesign %s ; ggplot2 %s ; %s", ver("rpact"), ver("gsDesign"), ver("ggplot2"), R.version.string)
pdf(NULL)
blk("R9 enrichment means dataset: full-population SD must exceed subset SD", {
  S1 <- getDataset(sampleSize1 = 4, sampleSize2 = 4, mean1 = 5, mean2 = 5, stDev1 = sd(c(0, 10, 0, 10)), stDev2 = sd(c(0, 10, 0, 10)))
  x <- c(0, 10, 0, 10, rep(5, 8)); cat("full population values", x, " mean", mean(x), " SD", sd(x), "\n")
  Fd <- getDataset(sampleSize1 = 12, sampleSize2 = 12, mean1 = mean(x), mean2 = mean(x), stDev1 = sd(x), stDev2 = sd(x))
  r <- getDataset(S1 = S1, F = Fd); print(class(r))
})
blk("R10 enrichment survival, two subsets, stratified", {
  mk <- function(e, l) getDataset(events = e, logRanks = l)
  ds <- getDataset(S1 = mk(c(20, 40), c(1.2, 1.5)), S2 = mk(c(25, 45), c(0.8, 1.1)), S12 = mk(c(10, 20), c(1.0, 1.3)), R = mk(c(30, 55), c(0.5, 0.7)))
  print(class(ds))
  d <- getDesignInverseNormal(kMax = 2)
  r <- try1(getStageResults(d, ds, stage = 2)); cat("getStageResults class:", class(r)[1], "\n")
  r <- try1(getAnalysisResults(d, ds, stage = 2)); cat("getAnalysisResults class:", class(r)[1], "\n")
  cat("same layout, rates:\n")
  mr <- function(n, e) getDataset(sampleSize1 = n, sampleSize2 = n, events1 = e, events2 = e + 2)
  dr <- getDataset(S1 = mr(c(20, 20), c(5, 6)), S2 = mr(c(20, 20), c(4, 5)), S12 = mr(c(10, 10), c(2, 3)), R = mr(c(30, 30), c(8, 9)))
  r <- try1(getAnalysisResults(d, dr, stage = 2)); cat("rates getAnalysisResults class:", class(r)[1], "\n")
})
blk("R11 conditional Dunnett design plots", {
  d <- getDesignConditionalDunnett(); cat("available:", paste(try1(getAvailablePlotTypes(d)), collapse = " "), "\n")
  for (ty in list(NULL, 1, 3, 4, "all")) { r <- tryCatch({ p <- if (is.null(ty)) plot(d) else plot(d, type = ty); print(p); "ok" }, error = function(e) paste("ERROR:", conditionMessage(e))); cat("plot type", if (is.null(ty)) "default" else ty, ":", r, "\n") }
})
blk("R12 plot(design, type = 'all') without nMax", {
  d <- getDesignGroupSequential(); r <- tryCatch({ p <- plot(d, type = "all"); "ok" }, error = function(e) paste("ERROR:", conditionMessage(e))); cat(r, "\n")
  r <- tryCatch({ p <- plot(d, type = "all", nMax = 100); "ok" }, error = function(e) paste("ERROR:", conditionMessage(e))); cat("with nMax:", r, "\n")
})
blk("R13 multi-arm rates, zero events everywhere, Fisher design", {
  ds <- getDataset(n1 = c(10, 10), n2 = c(10, 10), n3 = c(10, 10), events1 = c(0, 0), events2 = c(0, 0), events3 = c(0, 0))
  for (dn in c("Fisher", "InverseNormal")) { d <- if (dn == "Fisher") getDesignFisher(kMax = 2) else getDesignInverseNormal(kMax = 2)
    r <- tryCatch({ a <- suppressWarnings(getAnalysisResults(d, ds, stage = 2, intersectionTest = "Simes")); paste("ok", class(a)[1]) }, error = function(e) paste("ERROR:", conditionMessage(e))); cat(dn, ":", substr(r, 1, 200), "\n") }
})
blk("G8 gsDesign(k = 1)", { for (tt in 1:6) cat("test.type", tt, ":", tryCatch({ x <- gsDesign(k = 1, test.type = tt); paste("ok bound", x$upper$bound) }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n") })
blk("G9 gsCPOS / gsBoundSummary(POS = TRUE) for one-sided design", {
  for (tt in c(1, 4)) { x <- gsDesign(k = 3, test.type = tt); pr <- normalGrid(mu = x$delta / 2, sigma = x$delta)
    cat("test.type", tt, "gsCPOS:", tryCatch(format(gsCPOS(i = 1, x = x, theta = pr$z, wgts = pr$wgts)), error = function(e) paste("ERROR:", conditionMessage(e))), "\n")
    cat("test.type", tt, "gsBoundSummary POS:", tryCatch({ s <- gsBoundSummary(x, POS = TRUE, prior = pr); paste("ok", nrow(s), "rows") }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n") }
})
blk("G10 power plot with a single theta", {
  x <- gsDesign(k = 3, test.type = 4)
  cat("ggplot:", tryCatch({ p <- plot(x, plottype = 2, theta = 1); print(p); "ok" }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n")
  cat("base:", tryCatch({ plot(x, plottype = 2, theta = 1, base = TRUE); "ok" }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n")
  y <- gsProbability(k = 3, theta = 1, n.I = x$n.I, a = x$lower$bound, b = x$upper$bound)
  cat("gsProbability one theta:", tryCatch({ p <- plot(y, plottype = 2); print(p); "ok" }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n")
})
blk("G11 as_table(gsBinomialExact) with a single theta", {
  for (th in list(.2, c(.1, .2))) cat("theta", th, ":", tryCatch({ z <- gsBinomialExact(k = 2, theta = th, n.I = c(10, 20), a = c(0, 2), b = c(4, 6)); t <- as_table(z); paste("ok", nrow(t), "rows") }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n")
})
blk("G12 xtable for a one-sided design", {
  for (tt in c(1, 4)) { cat("gsSurv test.type", tt, ":", tryCatch({ s <- gsSurv(k = 3, test.type = tt, lambdaC = log(2) / 6, hr = .6, eta = .01, R = 12, minfup = 12, T = 36); xt <- suppressWarnings(xtable::xtable(s)); paste("ok", class(xt)[1]) }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n") }
})
cat("\nDONE\n")
