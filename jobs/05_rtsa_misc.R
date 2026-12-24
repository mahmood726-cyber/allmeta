source(file.path(Sys.getenv("TDBENCH_JOBS", "."), "common.R"))
if (!exists("LOCAL_SRC")) suppressPackageStartupMessages({library(RTSA); library(powerSurvEpi); library(TrialSize); library(pwr)})
say("RTSA %s ; powerSurvEpi %s ; TrialSize %s ; pwr %s ; %s", ver("RTSA"), ver("powerSurvEpi"), ver("TrialSize"), ver("pwr"), R.version.string)
bd <- function(label, timing, ...) {
  w <- character(0)
  r <- tryCatch(withCallingHandlers(if (exists("LOCAL_SRC")) boundaries(timing = timing, ...) else RTSA::boundaries(timing = timing, ...), warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  if (inherits(r, "error")) { say("%-44s ERROR: %s", label, substr(conditionMessage(r), 1, 110)); return(invisible(NULL)) }
  tm <- r$inf_frac; b <- r$alpha_ubound; two <- !is.null(r$alpha_lbound) && !all(is.na(r$alpha_lbound))
  e <- exact_gs(tm, pmin(b, 40), if (two) -pmin(b, 40) else rep(-Inf, length(tm)))
  say("%-44s bounds %s | exact alpha (efficacy only) %.6f nominal %.4f | root %s%s", label, paste(formatC(head(b, 6), format = "f", digits = 4), collapse = " "), sum(e$up) + sum(e$lo), r$alpha, format(r$root, digits = 6), if (length(w)) paste(" | warn:", substr(w[1], 1, 60)) else "")
  invisible(r)
}
blk("RTSA boundaries: standard", { bd("OF 2-sided K=4", (1:4) / 4); bd("Poc 2-sided K=4", (1:4) / 4, es_alpha = "esPoc"); bd("OF 1-sided K=4 a=.025", (1:4) / 4, side = 1, alpha = .025); bd("Poc 1-sided K=4 a=.025", (1:4) / 4, side = 1, alpha = .025, es_alpha = "esPoc") })
blk("RTSA boundaries: close looks (grid r = 18)", {
  for (gap in c(.05, .01, .005, .002, .001, .0005, .0001)) { bd(sprintf("OF .5,.5+%g,1", gap), c(.5, .5 + gap, 1)); bd(sprintf("Poc .5,.5+%g,1", gap), c(.5, .5 + gap, 1), es_alpha = "esPoc"); bd(sprintf("Poc analysis .5,.5+%g (R=1)", gap), c(.5, .5 + gap), es_alpha = "esPoc", type = "analysis", design_R = 1) }
})
blk("RTSA boundaries: many looks / inflation bracket", {
  for (k in c(5, 10, 20, 30)) { bd(sprintf("Poc 1-sided K=%d", k), (1:k) / k, side = 1, alpha = .025, es_alpha = "esPoc"); bd(sprintf("Poc 2-sided K=%d", k), (1:k) / k, es_alpha = "esPoc"); bd(sprintf("OF 2-sided K=%d", k), (1:k) / k) }
  for (be in c(.01, .2, .5)) { bd(sprintf("Poc 1-sided K=5 beta=%g", be), (1:5) / 5, side = 1, alpha = .025, beta = be, es_alpha = "esPoc"); bd(sprintf("Poc 2-sided K=5 beta=%g", be), (1:5) / 5, beta = be, es_alpha = "esPoc") }
})
blk("RTSA boundaries: other spending names and futility", {
  bd("HSDC", (1:4) / 4, es_alpha = "HSDC"); bd("rho", (1:4) / 4, es_alpha = "rho")
  bd("OF nonbinding fut 2-sided", (1:4) / 4, futility = "non-binding", es_beta = "esOF"); bd("OF binding fut 1-sided", (1:4) / 4, side = 1, alpha = .025, futility = "binding", es_beta = "esOF")
  bd("Poc nonbinding fut 2-sided K=8", (1:8) / 8, futility = "non-binding", es_alpha = "esPoc", es_beta = "esPoc"); bd("OF binding fut 2-sided", (1:4) / 4, futility = "binding", es_beta = "esOF")
})
blk("RTSA HSDC helper with gamma = 0", { f <- if (exists("LOCAL_SRC")) HSDC else RTSA:::HSDC; print(f(0.025, c(.25, .5, .75, 1), 0)); print(f(0.025, c(.25, .5, .75, 1), 1e-8)) })
blk("powerSurvEpi Welch sample size", {
  for (cs in list(c(1, .5, 1, 1), c(1, .2, 1, 1), c(2, .5, 1, 2), c(1, 1, 1, 1), c(.5, .3, 1, 3))) {
    r <- try1(ssizeWelchT(ratioN2toN1 = cs[1], meanDiff = cs[2], sd1 = cs[3], sd2 = cs[4], power = .8)); if (is.null(r)) next
    pw <- powerWelchT(r$n1, r$n2, cs[2], cs[3], cs[4])
    # smallest n1 that reaches 0.8 by direct search
    n1 <- 3; while (powerWelchT(n1, ceiling(n1 * cs[1]), cs[2], cs[3], cs[4]) < .8 && n1 < 1e5) n1 <- n1 + 1
    say("ratio %.1f diff %.2f sd %.0f/%.0f : ssizeWelchT n1=%d n2=%d power there %.4f | direct search n1=%d n2=%d", cs[1], cs[2], cs[3], cs[4], as.integer(r$n1), as.integer(r$n2), pw, n1, as.integer(ceiling(n1 * cs[1])))
  }
  say("powerWelchT sign of meanDiff: %+.6f vs %+.6f ; n=2,2: %s", powerWelchT(20, 20, .5, 1, 1), powerWelchT(20, 20, -.5, 1, 1), format(try1(powerWelchT(2, 2, 1, 1, 1))))
  say("powerCT.default RR 0.7 vs 1/0.7 (nE=nC=200,pE=.2/.3,pC=.3/.2): %.6f %.6f ; RR=1: %s", powerCT.default(200, 200, .2, .3, .7), powerCT.default(200, 200, .3, .2, 1 / .7), format(powerCT.default(200, 200, .3, .3, 1)))
  print(try1(ssizeCT.default(power = .8, k = 1, pE = .2, pC = .3, RR = .7))); print(try1(ssizeCT.default(power = .8, k = 1, pE = .3, pC = .3, RR = 1)))
})
blk("TrialSize survival with uniform accrual (gamma = 0) and lam = gamma", {
  r <- try1(TwoSampleSurvival.Equality(alpha = .05, beta = .2, lam1 = 1, lam2 = 2, k = 1, ttotal = 3, taccrual = 1, gamma = 0)); print(r)
  r <- try1(TwoSampleSurvival.Equality(alpha = .05, beta = .2, lam1 = 1, lam2 = 2, k = 1, ttotal = 3, taccrual = 1, gamma = 1e-6)); print(r)
  r <- try1(TwoSampleSurvival.Equality(alpha = .05, beta = .2, lam1 = 1, lam2 = 2, k = 1, ttotal = 3, taccrual = 1, gamma = 1)); print(r)
  r <- try1(TwoSampleSurvival.Equality(alpha = .05, beta = .2, lam1 = 1, lam2 = 2, k = 1, ttotal = 3, taccrual = 1, gamma = 1.000001)); print(r)
  cat("visible return of Nonpara.Two.Sample:", withVisible(Nonpara.Two.Sample(.05, .2, 1, .7, .8, .8))$visible, "\n")
})
blk("pwr t-test vs exact noncentral t", {
  for (d in c(0, .01, .05, .2, .8)) say("d=%.2f n=20: pwr %.8f exact two-tailed %.8f", d, pwr.t.test(n = 20, d = d)$power, { nu <- 38; q <- qt(.975, nu); ncp <- d * sqrt(10); pt(q, nu, ncp, lower.tail = FALSE) + pt(-q, nu, ncp) })
  say("pwr.t.test negative d two-sided: %.6f ; greater with d<0: %.6g ; less with d<0: %.6f", pwr.t.test(n = 20, d = -.5)$power, pwr.t.test(n = 20, d = -.5, alternative = "greater")$power, pwr.t.test(n = 20, d = -.5, alternative = "less")$power)
  for (e in list(quote(pwr.t.test(d = 5, power = .8)$n), quote(pwr.t.test(d = .001, power = .8)$n), quote(pwr.t.test(d = 1e-5, power = .8)$n), quote(pwr.2p.test(h = 3, power = .99)$n), quote(pwr.t.test(d = .5, power = .04)$n), quote(pwr.t.test(d = -.5, power = .8, alternative = "greater")$n), quote(pwr.t.test(d = -.5, power = .8)$n), quote(pwr.2p2n.test(h = .3, n1 = 50, power = .99)$n2), quote(pwr.t2n.test(n1 = 10, n2 = 1e6, d = .5)$power), quote(pwr.r.test(r = .99, power = .8)$n), quote(pwr.norm.test(d = 0, n = 10)$power), quote(pwr.p.test(h = .2, power = .8, alternative = "less")$n))) { cat(deparse(e), " -> "); r <- try1(eval(e)); if (!is.null(r)) cat(format(r, digits = 10), "\n") }
})
blk("RTSA documented es_alpha choices", { if (!exists("LOCAL_SRC")) { rd <- utils:::.getHelpFile(help("boundaries", package = "RTSA")); txt <- paste(capture.output(tools::Rd2txt(rd)), collapse = "\n"); m <- regmatches(txt, regexpr("es_alpha[^\n]*\n[^\n]*\n[^\n]*", txt)); cat(m, "\n") } })
cat("\nDONE\n")
