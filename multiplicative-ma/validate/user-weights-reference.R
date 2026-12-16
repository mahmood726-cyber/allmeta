# Reference values for the "Weights of your own choosing" panel (multiplicative-ma/user-weights.js).
# metafor: rma(yi, vi, weights = a, method = , test = ), predict(), weights(), robust().
# Run with R >= 4.3 and metafor >= 4.8-0:  Rscript user-weights-reference.R > uw.out
# then:  node user-weights-reference-build.mjs uw.out
suppressMessages(library(metafor))
num <- function(x) paste(vapply(as.numeric(x), function(v) if (is.na(v)) "null" else sprintf("%.17g", v), ""), collapse = ",")
str1 <- function(x) paste0("\"", gsub("[\r\n]+", " ", gsub("\"", "'", x)), "\"")
strs <- function(x) paste(vapply(as.character(x), str1, ""), collapse = ",")
ctl <- list(tol = 1e-13, threshold = 1e-12, maxiter = 10000)

sets <- list()
add <- function(name, yi, vi, ni = NULL, cw = NULL, labels = NULL, note = "") {
  k <- length(yi)
  if (is.null(labels)) labels <- paste("Study", seq_len(k))
  ok <- !is.na(yi) & !is.na(vi) & (if (is.null(ni)) TRUE else !is.na(ni)) & (if (is.null(cw)) TRUE else !is.na(cw))   # complete rows only
  yi <- yi[ok]; vi <- vi[ok]; labels <- labels[ok]
  if (!is.null(ni)) ni <- ni[ok]
  if (!is.null(cw)) cw <- cw[ok]
  sets[[name]] <<- list(name = name, yi = as.numeric(yi), vi = as.numeric(vi), ni = if (is.null(ni)) NULL else as.numeric(ni),
                        cw = if (is.null(cw)) NULL else as.numeric(cw), labels = as.character(labels), note = note)
}
set.seed(20261216)
rw <- function(k) round(runif(k, 0.2, 5), 2)

d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
nb <- with(dat.bcg, tpos + tneg + cpos + cneg)
add("bcg", d$yi, d$vi, nb, rw(13), paste(dat.bcg$author, dat.bcg$year), "BCG vaccine trials, log risk ratio (metadat dat.bcg)")
d <- escalc(measure = "RR", ai = x.a, n1i = n.a, ci = x.p, n2i = n.p, data = dat.dorn2007)
add("dorn2007", d$yi, d$vi, d$n.a + d$n.p, d$jadad, paste(d$study, d$year), "Acupuncture for irritable bowel syndrome and similar trials, log risk ratio, quality = Jadad score (metadat dat.dorn2007)")
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.molloy2014)
add("molloy2014", d$yi, d$vi, d$ni, d$quality, paste(d$authors, d$year), "Conscientiousness and medication adherence, Fisher z, quality score 1 to 4 (metadat dat.molloy2014)")
d <- escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999)
add("normand1999", d$yi, d$vi, d$n1i + d$n2i, rw(nrow(d)), d$source, "Stroke units, length of stay, SMD (metadat dat.normand1999)")
d <- dat.raudenbush1985
add("raudenbush1985", d$yi, d$vi, d$n1i + d$n2i, rw(nrow(d)), paste(d$author, d$year), "Teacher expectancy (metadat dat.raudenbush1985)")
d <- dat.bangertdrowns2004
add("bangertdrowns2004", d$yi, d$vi, d$ni, rw(nrow(d)), paste(d$author, d$year), "Writing to learn (metadat dat.bangertdrowns2004)")
d <- dat.hackshaw1998
add("hackshaw1998", d$yi, d$vi, NULL, rw(nrow(d)), paste(d$author, d$year), "Passive smoking and lung cancer, log odds ratio (metadat dat.hackshaw1998)")
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.li2007)
add("li2007", d$yi, d$vi, d$n1i + d$n2i, rw(nrow(d)), d$study, "Magnesium in myocardial infarction, log odds ratio (metadat dat.li2007)")
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.yusuf1985, subset = table == "6")
add("yusuf1985", d$yi, d$vi, d$n1i + d$n2i, rw(nrow(d)), d$trial, "Beta blockers, table 6 (metadat dat.yusuf1985)")
d <- dat.konstantopoulos2011
add("konstantopoulos2011", d$yi, d$vi, NULL, rw(nrow(d)), paste("Study", d$study, "district", d$district), "School calendar (metadat dat.konstantopoulos2011)")
d <- escalc(measure = "IRR", x1i = x1i, t1i = t1i, x2i = x2i, t2i = t2i, data = dat.hart1999)
add("hart1999", d$yi, d$vi, d$n1i + d$n2i, rw(nrow(d)), paste(d$study, d$year), "Warfarin and stroke, log rate ratio (metadat dat.hart1999)")
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.nielweise2007)
add("nielweise2007", d$yi, d$vi, d$n1i + d$n2i, rw(nrow(d)), d$author, "Catheter infections, log odds ratio (metadat dat.nielweise2007)")
d <- dat.pignon2000
add("pignon2000", d$OmE / d$V, 1 / d$V, NULL, rw(nrow(d)), d$trial, "Chemotherapy in head and neck cancer, log hazard ratio (metadat dat.pignon2000)")
d <- escalc(measure = "RR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.lee2004)
add("lee2004", d$yi, d$vi, d$n1i + d$n2i, rw(nrow(d)), d$study, "Acupressure and nausea, log risk ratio (metadat dat.lee2004)")

# constructed sets (seed 20261216)
b <- sets$bcg
add("bcg_tiny", b$yi * 1e-4, b$vi * 1e-8, b$ni, b$cw, b$labels, "bcg with effects times 1e-4")
add("bcg_huge", b$yi * 1e4, b$vi * 1e8, b$ni, b$cw, b$labels, "bcg with effects times 1e4")
add("bcg_zero_w", b$yi, b$vi, b$ni, ifelse(seq_along(b$yi) %% 3 == 0, 0, b$cw), b$labels, "bcg, every third study given weight 0")
add("bcg_one_big", b$yi, b$vi, b$ni, c(1e6, rep(1, 12)), b$labels, "bcg, the smallest study given almost all the weight")
add("k2", b$yi[1:2], b$vi[1:2], b$ni[1:2], c(1, 3), b$labels[1:2], "two studies")
add("k3", b$yi[c(4, 8, 12)], b$vi[c(4, 8, 12)], b$ni[c(4, 8, 12)], c(2, 1, 5), b$labels[c(4, 8, 12)], "three studies")
k <- 9; v <- round(runif(k, 0.01, 0.2), 4)
add("homog", round(rnorm(k, 0.3, sqrt(v) * 0.5), 4), v, round(4 / v), rw(k), NULL, "simulated, less spread than chance (tau2 = 0)")
k <- 40; v <- round(runif(k, 0.005, 0.5), 4)
add("sim40", round(rnorm(k, 0.2, sqrt(v + 0.09)), 4), v, round(4 / v), rw(k), NULL, "simulated, 40 studies, tau2 = 0.09")
k <- 12; v <- round(runif(k, 0.02, 0.1), 4); n <- round(runif(k, 20, 2000))
add("n_unrelated", round(rnorm(k, -0.5, sqrt(v + 0.3)), 4), v, n, rw(k), NULL, "simulated, sample sizes unrelated to the variances")
add("equal_y", rep(0.25, 5), c(0.04, 0.09, 0.01, 0.16, 0.0625), c(100, 44, 400, 25, 64), c(1, 2, 3, 4, 5), NULL, "five studies with the same effect")

methods <- c("DL", "REML", "ML", "PM", "EB", "HE", "HS", "SJ", "GENQ", "FE")
tests <- c("z", "t", "knha", "adhoc")
fitone <- function(s, a, m, tt, level = 95, tau2 = NULL) {
  args <- list(yi = s$yi, vi = s$vi, weights = a, method = m, test = tt, level = level, control = ctl)
  if (!is.null(tau2)) args$tau2 <- tau2
  w <- character(0)
  r <- withCallingHandlers(try(do.call(rma, args), silent = TRUE), warning = function(e) { w <<- c(w, conditionMessage(e)); invokeRestart("muffleWarning") })
  if (inherits(r, "try-error")) {
    args$control$stepadj <- 0.5
    r <- withCallingHandlers(try(do.call(rma, args), silent = TRUE), warning = function(e) { w <<- c(w, conditionMessage(e)); invokeRestart("muffleWarning") })
  }
  list(r = r, w = unique(w))
}
for (s in sets) {
  k <- length(s$yi)
  cat(sprintf("SET {\"name\":%s,\"note\":%s,\"k\":%d,\"yi\":[%s],\"vi\":[%s],\"ni\":%s,\"cw\":%s,\"labels\":[%s]}\n", str1(s$name), str1(s$note), k,
              num(s$yi), num(s$vi), if (is.null(s$ni)) "null" else paste0("[", num(s$ni), "]"), if (is.null(s$cw)) "null" else paste0("[", num(s$cw), "]"), strs(s$labels)))
  schemes <- list(iv = 1 / s$vi, unit = rep(1, k))
  if (!is.null(s$ni)) schemes$n <- s$ni
  if (!is.null(s$cw)) schemes$custom <- s$cw
  for (sc in names(schemes)) {
    a <- schemes[[sc]]
    for (m in methods) for (tt in tests) {
      levels <- if (m == "DL" && tt %in% c("z", "knha")) c(95, 90, 99) else 95
      for (lv in levels) {
        f <- fitone(s, a, m, tt, lv); r <- f$r
        head <- sprintf("\"set\":%s,\"scheme\":\"%s\",\"method\":\"%s\",\"test\":\"%s\",\"level\":%s", str1(s$name), sc, m, tt, num(lv / 100))
        if (inherits(r, "try-error")) { cat(sprintf("FIT {%s,\"error\":%s}\n", head, str1(conditionMessage(attr(r, "condition"))))); next }
        p <- predict(r)
        cat(sprintf("FIT {%s,\"v\":[%s],\"h\":[%s],\"pi\":[%s],\"warn\":[%s]}\n", head,
                    num(c(r$beta, r$se, r$zval, r$pval, r$ci.lb, r$ci.ub, r$s2w)), num(c(r$tau2, r$I2, r$H2, r$QE, r$QEp)),
                    if (is.null(p$pi.lb)) "null,null" else num(c(p$pi.lb, p$pi.ub)), strs(f$w)))
      }
    }
    # weights() and the sandwich variance (they do not depend on the tau2 estimator)
    r <- fitone(s, a, "DL", "z")$r
    rb <- try(robust(r, cluster = seq_len(k)), silent = TRUE)
    cat(sprintf("ROB {\"set\":%s,\"scheme\":\"%s\",\"weights\":[%s],\"rob\":%s}\n", str1(s$name), sc, num(weights(r)),
                if (inherits(rb, "try-error")) paste0("{\"error\":", str1(conditionMessage(attr(rb, "condition"))), "}")
                else sprintf("[%s]", num(c(rb$se, rb$zval, rb$pval, rb$ci.lb, rb$ci.ub, rb$dfs)))))
    # a fixed, user-supplied tau2
    for (t2 in c(0, 0.05)) {
      f <- fitone(s, a, "DL", "z", 95, t2 * mean(s$vi) / 0.05); r <- f$r
      if (!inherits(r, "try-error"))
        cat(sprintf("FIX {\"set\":%s,\"scheme\":\"%s\",\"tau2\":%s,\"v\":[%s]}\n", str1(s$name), sc, num(r$tau2), num(c(r$beta, r$se, r$zval, r$pval, r$ci.lb, r$ci.ub))))
    }
  }
}
cat("DONE\n")
