source(file.path(Sys.getenv("TDBENCH_JOBS", "."), "common.R"))
suppressPackageStartupMessages(library(gsDesign))
say("gsDesign %s ; %s", ver("gsDesign"), R.version.string)
blk("G1 testBinomial vector adj", {
  print(testBinomial(x1 = c(3, 3, 4), x2 = 3, n1 = 10, n2 = c(7, 7, 5), adj = c(0, 1, 1)), digits = 10)
  cat("scalar calls:", format(c(testBinomial(3, 3, 10, 7, adj = 0), testBinomial(3, 3, 10, 7, adj = 1), testBinomial(4, 3, 10, 5, adj = 1)), digits = 10), "\n")
})
blk("G2 nBinomial / nNormal power mode vs sample-size mode", {
  n <- nBinomial(p1 = .2, p2 = .3); cat("nBinomial(p1=.2,p2=.3) n =", n, "\n")
  cat("power back, sided 1:", format(nBinomial(p1 = .2, p2 = .3, n = n)), " sided 2:", format(nBinomial(p1 = .2, p2 = .3, n = n, sided = 2)), "\n")
  n2 <- nBinomial(p1 = .3, p2 = .2); cat("nBinomial(p1=.3,p2=.2) n =", n2, " power back:", format(nBinomial(p1 = .3, p2 = .2, n = n2)), "\n")
  m <- nNormal(delta1 = -1, sd = 2); cat("nNormal(delta1=-1, sd=2) n =", m, " power back:", format(nNormal(delta1 = -1, sd = 2, n = m)), " sided2:", format(try1(nNormal(delta1 = -1, sd = 2, n = m, sided = 2))), "\n")
  m <- nNormal(delta1 = 1, sd = 2); cat("nNormal(delta1=+1, sd=2) n =", m, " power back:", format(nNormal(delta1 = 1, sd = 2, n = m)), "\n")
  cat("nBinomial outtype=2/3, ratio:\n"); print(try1(nBinomial(p1 = .2, p2 = .3, ratio = 2, outtype = 3)))
  cat("scales RR/OR with p1<p2 power back:", format(try1(nBinomial(p1 = .2, p2 = .3, n = nBinomial(p1 = .2, p2 = .3, scale = "RR"), scale = "RR"))), format(try1(nBinomial(p1 = .2, p2 = .3, n = nBinomial(p1 = .2, p2 = .3, scale = "OR"), scale = "OR"))), "\n")
})
blk("G3 ciBinomial edge cases", {
  for (a in list(c(0, 10, 10, 10), c(10, 0, 10, 10), c(0, 5, 10, 10), c(5, 10, 10, 10), c(0, 0, 10, 10), c(10, 10, 10, 10))) for (sc in c("Difference", "RR", "OR")) {
    r <- try1(ciBinomial(x1 = a[1], x2 = a[2], n1 = a[3], n2 = a[4], scale = sc)); cat(sprintf("x1=%g x2=%g n1=%g n2=%g scale=%s : %s\n", a[1], a[2], a[3], a[4], sc, if (is.null(r)) "ERROR" else paste(format(unlist(r)), collapse = " ")))
  }
})
blk("G4 gsDesign convergence with many analyses", {
  for (tt in 3:6) for (k in c(10, 12, 15, 18, 20, 22, 25, 30, 40)) {
    r <- tryCatch({ x <- gsDesign(k = k, test.type = tt); sprintf("ok n.I[k]=%.5f", x$n.I[k]) }, error = function(e) paste("ERROR:", substr(conditionMessage(e), 1, 80)))
    r40 <- if (grepl("ERROR", r)) tryCatch({ x <- gsDesign(k = k, test.type = tt, r = 40); sprintf("r=40 ok n.I[k]=%.5f", x$n.I[k]) }, error = function(e) paste("r=40 ERROR:", substr(conditionMessage(e), 1, 60))) else ""
    say("test.type=%d k=%d : %s %s", tt, k, r, r40)
  }
})
blk("G5 near-coincident looks, default quadrature", {
  for (gap in c(.05, .01, .005, .002, .001, .0005, .0001, .00001)) {
    I <- c(.5, .5 + gap, 1); b <- c(2.5, 2.5, 2.0)
    p18 <- gsProbability(k = 3, theta = 0, n.I = I, a = rep(-20, 3), b = b)$upper$prob[, 1]
    p80 <- gsProbability(k = 3, theta = 0, n.I = I, a = rep(-20, 3), b = b, r = 80)$upper$prob[, 1]
    ex <- exact_gs(I, b)$up
    say("gap=%-7g sum upper: r=18 %.6f  r=80 %.6f  exact %.6f | by look r18: %s | exact: %s", gap, sum(p18), sum(p80), sum(ex), paste(formatC(p18, format = "g", digits = 5), collapse = " "), paste(formatC(ex, format = "g", digits = 5), collapse = " "))
  }
  for (gap in c(.05, .01, .005, .002, .001, .0005, .0001)) for (sf in c("sfLDOF", "sfLDPocock")) {
    tm <- c(.5, .5 + gap, 1)
    r <- tryCatch({ x <- gsDesign(k = 3, test.type = 1, alpha = .025, timing = tm, sfu = get(sf)); b <- x$upper$bound
      sprintf("bounds %s exact alpha %.6f", paste(formatC(b, format = "f", digits = 4), collapse = " "), sum(exact_gs(tm, b)$up)) }, error = function(e) paste("ERROR:", substr(conditionMessage(e), 1, 100)))
    say("gsDesign test.type=1 %s timing gap=%g : %s", sf, gap, r)
  }
  cat("register rpact cases through gsDesign:\n")
  for (cs in list(list(sfLDOF, c(.5, .51, 1)), list(sfLDOF, c(.5, .505, 1)), list(sfLDOF, c(.5, .75, .755, 1)), list("OF", c(.5, .75, .755, 1)), list(sfLDPocock, c(.7, .71, .72, 1)))) {
    r <- tryCatch({ x <- gsDesign(k = length(cs[[2]]), test.type = 1, alpha = .025, timing = cs[[2]], sfu = cs[[1]]); b <- x$upper$bound
      sprintf("bounds %s exact alpha %.6f", paste(formatC(b, format = "f", digits = 4), collapse = " "), sum(exact_gs(cs[[2]], b)$up)) }, error = function(e) paste("ERROR:", conditionMessage(e)))
    say("timing %s : %s", paste(cs[[2]], collapse = ","), r)
  }
  cat("quadrature option present? ", "gsDesign.quadrature" %in% names(options()), "\n")
})
blk("G6 testBinomial LNOR with zero cell", {
  for (sc in c("Difference", "RR", "OR", "LNOR")) cat(sc, format(try1(testBinomial(x1 = 10, x2 = 5, n1 = 10, n2 = 10, scale = sc))), format(try1(testBinomial(x1 = 0, x2 = 5, n1 = 10, n2 = 10, scale = sc))), "\n")
})
blk("G7 sfXG2 / sfXG3 negative t", {
  for (f in c("sfXG1", "sfXG2", "sfXG3", "sfLDOF", "sfLDPocock", "sfHSD", "sfPower", "sfExponential", "sfLogistic", "sfNormal", "sfCauchy", "sfBetaDist", "sfTDist")) {
    par <- switch(f, sfXG1 = 1, sfXG2 = .5, sfXG3 = .5, sfHSD = -4, sfPower = 2, sfExponential = .5, sfLogistic = c(.1, .9, .1, .9)[1:2], sfNormal = c(0, 1), sfCauchy = c(0, 1), sfBetaDist = c(1, 1), sfTDist = c(0, 1, 5), NULL)
    r <- tryCatch(paste(format(get(f)(0.025, c(-0.1, 0, 1.5), par)$spend), collapse = " "), error = function(e) paste("ERROR:", substr(conditionMessage(e), 1, 70)))
    say("%-14s t=(-0.1, 0, 1.5): %s", f, r)
  }
})
blk("own: gsDesign test.type 1-6 exact alpha/power check on standard designs", {
  for (tt in 1:6) for (k in c(2, 3, 5)) {
    x <- try1(gsDesign(k = k, test.type = tt, alpha = .025, beta = .1)); if (is.null(x)) next
    I <- x$n.I; th <- x$delta
    a <- if (tt == 1) rep(-Inf, k) else x$lower$bound
    e0 <- exact_gs(I, x$upper$bound, a, 0); e1 <- exact_gs(I, x$upper$bound, a, th); e0nb <- exact_gs(I, x$upper$bound, rep(-Inf, k), 0)
    say("tt=%d k=%d  exact upper alpha (with lower bound as binding)=%.6f  non-binding=%.6f  exact power=%.6f", tt, k, sum(e0$up), sum(e0nb$up), sum(e1$up))
  }
})
blk("own: extreme timing, alpha", {
  for (t1 in c(.1, .01, .001, 1e-4)) for (sf in c("sfLDOF", "sfLDPocock")) { tm <- c(t1, .5, 1)
    r <- tryCatch({ x <- gsDesign(k = 3, test.type = 1, timing = tm, sfu = get(sf)); b <- x$upper$bound; sprintf("bounds %s exact alpha %.6f", paste(formatC(b, format = "f", digits = 4), collapse = " "), sum(exact_gs(tm, b)$up)) }, error = function(e) paste("ERROR:", substr(conditionMessage(e), 1, 100)))
    say("%s t1=%g : %s", sf, t1, r) }
  for (al in c(1e-6, 1e-4, .2, .4, .49)) { r <- tryCatch({ x <- gsDesign(k = 3, test.type = 1, alpha = al, sfu = sfLDOF); b <- x$upper$bound; sprintf("bounds %s exact alpha %.8g", paste(formatC(b, format = "f", digits = 4), collapse = " "), sum(exact_gs(x$timing, b)$up)) }, error = function(e) paste("ERROR:", substr(conditionMessage(e), 1, 100)))
    say("alpha=%g : %s", al, r) }
})
blk("own: gsCP / gsBoundCP extreme interim", {
  x <- gsDesign(k = 3, test.type = 2)
  for (z in c(-10, -3, 0, 3, 10, 40)) { r <- try1(gsCP(x, i = 1, zi = z)); cat("zi =", z, " CP upper by look:", format(r$upper$prob[, 1], digits = 8), " lower:", format(r$lower$prob[, 1], digits = 8), "\n") }
  print(try1(condPower(z1 = 40, n2 = 100, z2 = z2NC, theta = NULL, x = x)))
})
blk("own: nSurv / nSurvival / nEvents direction and ratio", {
  for (hr in c(.6, 1 / .6)) for (ratio in c(1, 2, .5)) {
    e <- try1(nEvents(hr = hr, ratio = ratio, alpha = .025, beta = .1)); sch <- (qnorm(.975) + qnorm(.9))^2 * (1 + ratio)^2 / ratio / log(hr)^2
    pw <- try1(nEvents(hr = hr, ratio = ratio, alpha = .025, n = e))
    say("nEvents hr=%.4f ratio=%g : %.4f (Schoenfeld %.4f)  power back at that n: %s", hr, ratio, e, sch, format(pw))
  }
})
cat("\nDONE\n")
