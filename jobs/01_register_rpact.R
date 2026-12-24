source(file.path(Sys.getenv("TDBENCH_JOBS", "."), "common.R"))
suppressPackageStartupMessages(library(rpact))
say("rpact %s ; mvtnorm %s ; %s", ver("rpact"), ver("mvtnorm"), R.version.string)
gsd <- function(type, rates, alpha = 0.025, sided = 1, ...) {
  w <- character(0)
  d <- tryCatch(withCallingHandlers(getDesignGroupSequential(typeOfDesign = type, informationRates = rates, alpha = alpha, sided = sided, ...),
    warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  list(d = d, w = w)
}
row <- function(type, rates, alpha = 0.025, sided = 1, ...) {
  r <- gsd(type, rates, alpha, sided, ...)
  if (inherits(r$d, "error")) { say("%-5s rates=%-28s ERROR: %s", type, paste(rates, collapse = ","), conditionMessage(r$d)); return(invisible(NULL)) }
  cv <- r$d$criticalValues
  ex <- if (sided == 1) sum(exact_gs(rates, cv)$up) else { e <- exact_gs(rates, cv, -cv); sum(e$up) + sum(e$lo) }
  mv <- if (sided == 1) mvt_alpha(rates, cv) else NA
  say("%-5s sided=%d rates=%-28s crit=%-40s exact_alpha=%.6f mvtnorm=%.6f nominal=%.4f warn=%s", type, sided, paste(rates, collapse = ","),
      paste(formatC(cv, format = "f", digits = 4), collapse = " "), ex, mv, alpha, if (length(r$w)) paste(unique(substr(r$w, 1, 90)), collapse = " | ") else "none")
}
blk("R1 register table", {
  row("asOF", c(.5, .51, 1)); row("asOF", c(.5, .505, 1)); row("asOF", c(.5, .75, .755, 1)); row("OF", c(.5, .75, .755, 1))
  row("asP", c(.7, .71, .72, 1)); row("asOF", c(.5, .501, 1)); row("asOF", c(.5, .5001, 1))
})
blk("R1 oracle sanity: standard designs (exact alpha should be 0.025)", {
  row("asOF", c(.25, .5, .75, 1)); row("asP", c(.25, .5, .75, 1)); row("OF", (1:5) / 5); row("P", (1:5) / 5); row("asOF", c(.25, .5, .75, 1), sided = 2)
})
blk("R1 gap scan (own extension): where does the error start?", {
  for (type in c("asOF", "asP", "OF", "P", "asKD", "asHSD", "WT")) for (gap in c(.1, .05, .03, .02, .015, .01, .0075, .005, .003, .002, .001)) {
    extra <- switch(type, asKD = list(gammaA = 2), asHSD = list(gammaA = -4), WT = list(deltaWT = 0.25), list())
    do.call(row, c(list(type, c(.5, .5 + gap, 1)), extra))
  }
})
blk("R1 gap scan, close pair late and early, 4-5 looks, two-sided", {
  for (gap in c(.05, .02, .01, .005, .002)) { row("asOF", c(.25, .5, .75, .75 + gap, 1)); row("asOF", c(.2, .2 + gap, .6, 1)); row("asOF", c(.5, 1 - gap, 1)); row("asP", c(.5, 1 - gap, 1)); row("asOF", c(.5, .5 + gap, 1), sided = 2); row("asOF", c(gap, .5, 1)); row("asP", c(gap, 2 * gap, 1)) }
})
blk("R1 small first information rates (own): t1 tiny", {
  for (t1 in c(.1, .05, .02, .01, .005, .001)) { row("asOF", c(t1, .5, 1)); row("asP", c(t1, .5, 1)); row("OF", c(t1, .5, 1)) }
})
blk("R1 other alpha (own)", { for (a in c(1e-4, .001, .01, .05, .1, .2, .4)) { row("asOF", c(.3, .6, 1), alpha = a); row("asP", c(.3, .6, 1), alpha = a); row("asOF", c(.5, .505, 1), alpha = a) } })
blk("R1 getGroupSequentialProbabilities negative probabilities", {
  for (rates in list(c(.5, .501, 1), c(.5, .5001, 1), c(.5, .51, 1), c(.5, .55, 1))) {
    dm <- matrix(c(-6, -6, -6, 2.5, 2.5, 2.0), nrow = 2, byrow = TRUE)
    p <- try1(getGroupSequentialProbabilities(dm, rates)); ex <- exact_gs(rates, c(2.5, 2.5, 2.0))
    cat("rates", rates, "\n"); print(p); cat("  exact upper-crossing by look:", formatC(ex$up, format = "g", digits = 8), "\n")
  }
})
blk("R1 beta-spending and power under close looks (own)", {
  for (gap in c(.05, .01, .005)) {
    r <- gsd("asOF", c(.5, .5 + gap, 1), typeBetaSpending = "bsOF", beta = 0.2)
    if (inherits(r$d, "error")) { say("gap %g ERROR %s", gap, conditionMessage(r$d)); next }
    d <- r$d; cv <- d$criticalValues; fu <- c(d$futilityBounds, cv[3])
    e0 <- exact_gs(c(.5, .5 + gap, 1), cv, c(d$futilityBounds, -Inf))
    say("gap=%g crit=%s fut=%s exact alpha (binding)=%.6f nonbinding=%.6f warn=%s", gap, paste(round(cv, 4), collapse = " "), paste(round(d$futilityBounds, 4), collapse = " "),
        sum(e0$up), sum(exact_gs(c(.5, .5 + gap, 1), cv)$up), paste(unique(substr(r$w, 1, 80)), collapse = "|"))
  }
})
blk("R3 as251Normal / as251StudentT error flag", {
  eq <- function(rho, n = 3) { S <- matrix(rho, n, n); diag(S) <- 1; S }
  for (rho in c(0.5, 0, -0.2)) {
    v <- try1(as251Normal(lower = -Inf, upper = 1, sigma = eq(rho))); set.seed(1)
    tr <- as.numeric(mvtnorm::pmvnorm(upper = rep(1, 3), sigma = eq(rho)))
    cat("normal equicorr rho =", rho, " as251Normal:", format(as.numeric(v), digits = 8), " iFault attr:", format(attr(v, "iFault")), " mvtnorm:", tr, "\n")
    v <- try1(as251StudentT(lower = -Inf, upper = 1, sigma = eq(rho), df = 10)); set.seed(1)
    tr <- as.numeric(mvtnorm::pmvt(upper = rep(1, 3), corr = eq(rho), df = 10))
    cat("t df=10 equicorr rho =", rho, " as251StudentT:", format(as.numeric(v), digits = 8), " iFault attr:", format(attr(v, "iFault")), " mvtnorm:", tr, "\n")
  }
  S <- matrix(c(1, .9, .1, .9, 1, .5, .1, .5, 1), 3); set.seed(1)
  v <- try1(as251Normal(lower = -Inf, upper = 1, sigma = S)); cat("non-product sigma: as251Normal", format(as.numeric(v)), "iFault", format(attr(v, "iFault")), " mvtnorm:", as.numeric(mvtnorm::pmvnorm(upper = rep(1, 3), sigma = S)), "\n")
  cat("vector limits:\n"); v <- try1(as251Normal(lower = c(-1, -2, -3), upper = c(1, 2, 3), sigma = eq(.5))); print(v)
  cat("1x1 sigma:\n"); v <- try1(as251Normal(lower = -Inf, upper = 1, sigma = matrix(1, 1, 1))); print(v)
})
blk("R4 rpact.multivar.dist.eps ignored for normal", {
  f <- rpact:::.getMultivariateDistribution; src <- deparse(f)
  cat(grep("eps", src, value = TRUE), sep = "\n")
})
blk("R5 getDataset events > n", { d <- getDataset(n = 10, events = 11); print(d$overallEvents / d$overallSampleSizes); print(class(d))
  r <- try1(getAnalysisResults(getDesignGroupSequential(kMax = 1), d)) })
blk("R6 getPowerMeans maxNumberOfSubjects = 2", {
  p <- getPowerMeans(getDesignGroupSequential(kMax = 1), alternative = 1, stDev = 1, maxNumberOfSubjects = 2, normalApproximation = FALSE); print(p$overallReject)
  p <- getPowerMeans(getDesignGroupSequential(kMax = 1), alternative = 1, stDev = 1, maxNumberOfSubjects = 3, normalApproximation = FALSE); print(p$overallReject)
})
blk("R7 conditional rejection probability negative", {
  d <- getDesignInverseNormal(kMax = 3)
  for (z in c(-3, -6, -8, -10, -20, -38)) { ds <- getDataset(n = 20, means = z * 1 / sqrt(20), stDevs = 1)
    sr <- try1(getStageResults(d, ds, stage = 1, normalApproximation = TRUE)); cr <- try1(getConditionalRejectionProbabilities(sr)); cat("z1 =", z, " CRP:", format(cr, digits = 17), "\n") }
  dg <- getDesignGroupSequential(kMax = 3)
  for (z in c(-6, -10, -20)) { ds <- getDataset(n = 20, means = z / sqrt(20), stDevs = 1); sr <- try1(getStageResults(dg, ds, stage = 1, normalApproximation = TRUE)); cat("GS z1 =", z, " CRP:", format(try1(getConditionalRejectionProbabilities(sr)), digits = 17), "\n") }
})
blk("own: conditional power with extreme interim values", {
  d <- getDesignGroupSequential(kMax = 3, typeOfDesign = "asOF")
  for (m in c(-5, 0, 0.2, 5, 50)) { ds <- getDataset(n = 50, means = m, stDevs = 1)
    sr <- try1(getStageResults(d, ds, stage = 1, normalApproximation = TRUE)); cp <- try1(getConditionalPower(sr, nPlanned = c(50, 50), thetaH1 = 0.2, assumedStDev = 1)); cat("mean1 =", m, " CP:", format(cp$conditionalPower, digits = 12), "\n") }
})
blk("own: sample size / power round trip, direction, allocation (rates, means, survival)", {
  d1 <- getDesignGroupSequential(kMax = 1, alpha = 0.025, beta = 0.1)
  for (al in c(1, 2, 0.5, 3)) for (pp in list(c(.3, .2), c(.2, .3))) {
    s <- try1(getSampleSizeRates(d1, pi1 = pp[1], pi2 = pp[2], allocationRatioPlanned = al)); if (is.null(s)) next
    n <- s$maxNumberOfSubjects
    p <- try1(getPowerRates(d1, pi1 = pp[1], pi2 = pp[2], maxNumberOfSubjects = n, allocationRatioPlanned = al, directionUpper = pp[1] > pp[2]))
    say("rates pi1=%.2f pi2=%.2f alloc=%.2f n=%.4f n1=%.4f n2=%.4f power back=%.6f", pp[1], pp[2], al, n, s$numberOfSubjects1[1], s$numberOfSubjects2[1], if (is.null(p)) NA else p$overallReject)
  }
  for (hr in c(.74, 1 / .74)) for (al in c(1, 2)) { s <- try1(getSampleSizeSurvival(d1, hazardRatio = hr, pi2 = 0.3, eventTime = 12, accrualTime = 12, followUpTime = 12, allocationRatioPlanned = al))
    if (!is.null(s)) say("survival hr=%.4f alloc=%g events=%.4f (Schoenfeld %.4f) subjects=%.3f", hr, al, s$maxNumberOfEvents, (qnorm(.975) + qnorm(.9))^2 * (1 + al)^2 / al / log(hr)^2, s$maxNumberOfSubjects) }
})
cat("\nDONE\n")
