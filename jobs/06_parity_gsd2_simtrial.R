source(file.path(Sys.getenv("TDBENCH_JOBS", "."), "common.R"))
suppressPackageStartupMessages({library(gsDesign); library(rpact)})
say("gsDesign %s ; rpact %s ; gsDesign2 %s ; simtrial %s ; %s", ver("gsDesign"), ver("rpact"), ver("gsDesign2"), ver("simtrial"), R.version.string)
run <- function(js, call) { r <- tryCatch({ x <- eval(call); b <- x$upper$bound; sprintf("R ok: n.I[k]=%.5f upper %s", x$n.I[x$k], paste(formatC(b, format = "f", digits = 4), collapse = " ")) }, error = function(e) paste("R ERROR:", substr(conditionMessage(e), 1, 70)))
  say("allmeta: %-42s | %s | %s", js, r, substr(paste(deparse(call), collapse = ""), 10, 190)) }
blk("parity: designs where the allmeta engine stops; same call in gsDesign", {
run("f() values at end points not of opposite", quote(gsDesign(k = 10, test.type = 3, alpha = 0.1, beta = 0.2, timing = c(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1), sfu = sfHSD, sfupar = -8, sfl = sfLDPocock, sflpar = NULL)))
run("False positive rates not achieved", quote(gsDesign(k = 10, test.type = 3, alpha = 0.001, beta = 0.2, timing = c(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1), sfu = sfHSD, sfupar = -4, sfl = sfLDPocock, sflpar = NULL)))
run("False positive rates not achieved", quote(gsDesign(k = 10, test.type = 3, alpha = 0.001, beta = 0.1, timing = c(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1), sfu = sfHSD, sfupar = -4, sfl = sfLDPocock, sflpar = NULL)))
run("False positive rates not achieved", quote(gsDesign(k = 10, test.type = 3, alpha = 0.025, beta = 0.1, timing = c(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1), sfu = sfHSD, sfupar = -4, sfl = sfLDOF, sflpar = 1)))
run("False negative rates not achieved", quote(gsDesign(k = 10, test.type = 4, alpha = 0.025, beta = 0.1, timing = c(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1), sfu = sfHSD, sfupar = 4, sfl = sfLDPocock, sflpar = NULL)))
run("f() values at end points not of opposite", quote(gsDesign(k = 2, test.type = 1, alpha = 0.025, beta = 0.1, timing = c(0.1, 1), sfu = sfLDOF, sfupar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 2, test.type = 2, alpha = 0.0125, beta = 0.1, timing = c(0.1, 1), sfu = sfLDOF, sfupar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 2, test.type = 2, alpha = 0.0125, beta = 0.1, timing = c(0.2, 1), sfu = sfLDOF, sfupar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 2, test.type = 1, alpha = 0.025, beta = 0.1, timing = c(0.05, 1), sfu = sfLDOF, sfupar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 2, test.type = 2, alpha = 0.0125, beta = 0.1, timing = c(0.05, 1), sfu = sfLDOF, sfupar = 1)))
run("False positive rates not achieved", quote(gsDesign(k = 2, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.9, 1), sfu = sfHSD, sfupar = -4, sfl = sfLDOF, sflpar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 3, test.type = 1, alpha = 0.025, beta = 0.1, timing = c(0.05, 0.1, 1), sfu = sfLDOF, sfupar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 3, test.type = 2, alpha = 0.0125, beta = 0.1, timing = c(0.05, 0.1, 1), sfu = sfLDOF, sfupar = 1)))
run("False positive rates not achieved", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.3, 0.35, 0.9, 1), sfu = sfHSD, sfupar = -4, sfl = sfLDOF, sflpar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfLDOF, sfupar = 1, sfl = sfLDOF, sflpar = 1)))
run("False positive rates not achieved", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfLDPocock, sfupar = NULL, sfl = sfLDOF, sflpar = 1)))
run("False positive rates not achieved", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfPower, sfupar = 0.5, sfl = sfLDOF, sflpar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfPower, sfupar = 1, sfl = sfLDOF, sflpar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfPower, sfupar = 3, sfl = sfLDOF, sflpar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfHSD, sfupar = -8, sfl = sfLDOF, sflpar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfHSD, sfupar = -4, sfl = sfLDOF, sflpar = 1)))
run("f() values at end points not of opposite", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfHSD, sfupar = 0, sfl = sfLDOF, sflpar = 1)))
run("False positive rates not achieved", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfHSD, sfupar = 1, sfl = sfLDOF, sflpar = 1)))
run("False positive rates not achieved", quote(gsDesign(k = 4, test.type = 3, alpha = 0.025, beta = 0.2, timing = c(0.01, 0.5, 0.99, 1), sfu = sfHSD, sfupar = 4, sfl = sfLDOF, sflpar = 1)))
})
blk("G13 ssrCP for one-sided design", {
  for (tt in c(1, 4)) { x <- gsDesign(k = 2, n.fix = 100, timing = .5, test.type = tt); z1 <- seq(0, 3, .25)
    r <- try1(ssrCP(x = x, z1 = z1)); if (is.null(r)) next
    cat("test.type", tt, " n2 by z1:", paste(round(r$dat$n2, 2), collapse = " "), "\n"); cat("   CP:", paste(round(r$dat$CP, 3), collapse = " "), "\n")
    cat("   Power.ssrCP:", tryCatch({ p <- Power.ssrCP(r); paste(round(p$Power[1:3], 4), collapse = " ") }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n") }
})
blk("R14 conditional power plot for two-arm rates without pi2", {
  pdf(NULL); d <- getDesignInverseNormal(kMax = 2); ds <- getDataset(n1 = 30, n2 = 30, events1 = 12, events2 = 8); sr <- getStageResults(d, ds, stage = 1)
  cat("getConditionalPower:", tryCatch(paste(format(suppressWarnings(getConditionalPower(sr, nPlanned = 30))$conditionalPower), collapse = " "), error = function(e) paste("ERROR:", conditionMessage(e))), "\n")
  cat("plot:", tryCatch({ p <- suppressWarnings(plot(sr, nPlanned = 30, piTreatmentRange = c(.1, .9))); "ok" }, error = function(e) paste("ERROR:", conditionMessage(e))), "\n")
})
blk("own: gsDesign k = 2, early first look, sweep (does sizing fail when inflation is about 1?)", {
  for (sf in c("sfLDOF", "sfLDPocock")) for (t1 in c(.3, .25, .2, .15, .12, .1, .08, .05, .02)) for (tt in 1:2)
    say("%s test.type=%d timing=(%g,1): %s", sf, tt, t1, tryCatch({ x <- gsDesign(k = 2, test.type = tt, timing = c(t1, 1), sfu = get(sf)); sprintf("ok inflation %.9f", x$n.I[2]) }, error = function(e) paste("ERROR:", conditionMessage(e))))
})
blk("own: gsDesign2 spending bounds with close looks vs exact", {
  suppressPackageStartupMessages(library(gsDesign2))
  for (gap in c(.05, .01, .005, .002, .001, .0005, .0001)) for (sf in c("sfLDOF", "sfLDPocock")) { info <- c(.5, .5 + gap, 1) * 40
    r <- tryCatch({ x <- gs_power_npe(theta = 0, info = info, upper = gs_spending_bound, upar = list(sf = get(sf), total_spend = 0.025, param = NULL, timing = NULL), lower = gs_b, lpar = rep(-Inf, 3)); x <- as.data.frame(x); b <- x$z[x$bound == "upper"]
      sprintf("bounds %s cumulative prob reported %.6f exact alpha %.6f", paste(formatC(b, format = "f", digits = 4), collapse = " "), max(x$probability[x$bound == "upper"]), sum(exact_gs(info, b)$up)) }, error = function(e) paste("ERROR:", substr(conditionMessage(e), 1, 100)))
    say("gs_power_npe %s gap=%g : %s", sf, gap, r) }
  for (k in c(10, 20, 30)) { info <- (1:k) / k * 40; r <- tryCatch({ x <- as.data.frame(gs_power_npe(theta = 0, info = info, upper = gs_spending_bound, upar = list(sf = sfLDPocock, total_spend = 0.025, param = NULL, timing = NULL), lower = gs_b, lpar = rep(-Inf, k))); b <- x$z[x$bound == "upper"]; sprintf("exact alpha %.6f", sum(exact_gs(info, b)$up)) }, error = function(e) paste("ERROR:", substr(conditionMessage(e), 1, 100))); say("gs_power_npe Pocock k=%d : %s", k, r) }
  r <- try1(gs_design_npe(theta = .1, info = (1:3) / 3 * 40, beta = .1, upper = gs_spending_bound, upar = list(sf = sfLDOF, total_spend = 0.025, param = NULL, timing = NULL), lower = gs_spending_bound, lpar = list(sf = sfHSD, total_spend = .1, param = -2, timing = NULL), binding = FALSE)); if (!is.null(r)) { r <- as.data.frame(r); print(r)
    b <- r$z[r$bound == "upper"]; a <- r$z[r$bound == "lower"]; inf <- unique(r$info); say("gs_design_npe: exact non-binding alpha %.6f ; exact power %.6f (target .9)", sum(exact_gs(inf, b)$up), sum(exact_gs(inf, b, a, theta = .1)$up)) }
})
blk("own: simtrial fixed-design type I error and power, log-rank (direction, ratio)", {
  suppressPackageStartupMessages(library(simtrial)); set.seed(20261224)
  one <- function(hr, ratio, n = 400, nsim = 4000) { rej_lo <- rej_hi <- 0
    for (i in seq_len(nsim)) { d <- sim_pw_surv(n = n, block = c(rep("control", 1), rep("experimental", ratio)), enroll_rate = data.frame(rate = n / 12, duration = 12),
        fail_rate = data.frame(stratum = "All", period = 1, treatment = c("control", "experimental"), duration = 100, rate = log(2) / c(12, 12 / hr)), dropout_rate = data.frame(stratum = "All", period = 1, treatment = c("control", "experimental"), duration = 100, rate = .001))
      z <- wlr(cut_data_by_event(d, 250), weight = fh(rho = 0, gamma = 0))$z; rej_lo <- rej_lo + (z < -1.96); rej_hi <- rej_hi + (z > 1.96) }
    ev <- 250; th <- (qnorm(.975)); pw <- pnorm(abs(log(hr)) * sqrt(ev * ratio / (1 + ratio)^2) - 1.96)
    say("hr=%.2f ratio=%d : reject low-z %.4f, high-z %.4f (nsim %d; Schoenfeld power %.4f, MC se %.4f)", hr, ratio, rej_lo / nsim, rej_hi / nsim, nsim, if (hr == 1) .025 else pw, sqrt(.025 * .975 / nsim)) }
  try1(one(1, 1)); try1(one(1, 2)); try1(one(.7, 1, nsim = 1500)); try1(one(1 / .7, 1, nsim = 1500)); try1(one(.7, 2, nsim = 1500))
})
cat("\nDONE\n")
