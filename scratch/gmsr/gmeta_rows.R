source("common.R")
suppressMessages({library(gmeta); library(metafor)})
cat("gmeta", as.character(packageVersion("gmeta")), "metafor", as.character(packageVersion("metafor")), R.version.string, "\n")

# rare-event set: columns x_trt, n_trt, x_ctrl, n_ctrl
rare <- cbind(c(1, 0, 2, 1, 0, 1), c(120, 80, 150, 200, 90, 110), c(5, 3, 8, 6, 2, 7), c(118, 82, 149, 201, 88, 112))
row("G1 MH CI on raw OR scale", {
  mh <- gmeta(rare, gmi.type = "2x2", method = "MH", gmo.xgrid = seq(-5, 5, by = 0.01))
  show(gmeta_MH_mean = mh$combined.mean, gmeta_MH_ci = mh$combined.ci, gmeta_MH_sd = mh$combined.sd)
  m <- rma.mh(ai = rare[,1], n1i = rare[,2], ci = rare[,3], n2i = rare[,4], measure = "OR", add = 0, to = "none", drop00 = TRUE)
  show(metafor_OR = exp(m$beta[1]), metafor_ci = exp(c(m$ci.lb, m$ci.ub)), metafor_logOR = m$beta[1], metafor_se_log = m$se)
  cat("gmeta sd / gmeta mean (should equal metafor log-scale se if delta method on raw scale):", mh$combined.sd / mh$combined.mean, "\n")
  pe <- gmeta(rare, gmi.type = "2x2", method = "Peto", gmo.xgrid = seq(-5, 5, by = 0.01))
  show(gmeta_Peto_mean = pe$combined.mean, gmeta_Peto_ci = pe$combined.ci)
  mp <- rma.peto(ai = rare[,1], n1i = rare[,2], ci = rare[,3], n2i = rare[,4])
  show(metafor_peto_logOR = mp$beta[1], metafor_peto_ci_log = c(mp$ci.lb, mp$ci.ub))
  set.seed(1)
  e1 <- gmeta(rare, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-5, 5, by = 0.01))
  show(gmeta_exact1_mean = e1$combined.mean, gmeta_exact1_ci = e1$combined.ci)
  cat("summary() of MH object:\n"); print(summary(mh))
})

row("G2 exact2 ignores ci.level", {
  d2 <- cbind(c(3, 1, 4, 2, 0), c(100, 80, 120, 90, 60), c(1, 2, 1, 0, 0), c(100, 82, 118, 91, 60))
  for (lv in c(0.95, 0.5, 0.99)) {
    set.seed(11)
    e2 <- gmeta(d2, gmi.type = "2x2", method = "exact2", ci.level = lv, gmo.xgrid = seq(-0.2, 0.2, by = 0.002), mc.iteration = 2000)
    cat("ci.level", lv, " combined.ci:", format(e2$combined.ci, digits = 8), " mean:", e2$combined.mean, " median:", e2$combined.median, "\n")
  }
  set.seed(11); e2 <- gmeta(d2, gmi.type = "2x2", method = "exact2", ci.level = 0.5, gmo.xgrid = seq(-0.2, 0.2, by = 0.002), mc.iteration = 2000)
  cat("summary at ci.level 0.5:\n"); print(summary(e2))
  # same check for exact1 (should respond)
  for (lv in c(0.95, 0.5)) { e1 <- gmeta(d2, gmi.type = "2x2", method = "exact1", ci.level = lv, gmo.xgrid = seq(-5, 5, by = 0.01)); cat("exact1 ci.level", lv, ":", e1$combined.ci, "\n") }
})

row("G3 default grid -1..1", {
  set.seed(3)
  piv <- data.frame(mean = c(1.6, 1.9, 2.1, 1.7, 1.8), sd = c(0.20, 0.25, 0.30, 0.22, 0.18))
  truth <- sum(piv$mean / piv$sd^2) / sum(1 / piv$sd^2)
  for (meth in c("fixed-mle", "random-mm", "random-reml")) {
    a <- gmeta(piv, gmi.type = "pivot", method = meth)
    b <- gmeta(piv, gmi.type = "pivot", method = meth, gmo.xgrid = seq(0, 4, by = 0.001))
    cat(meth, " default grid: mean", a$combined.mean, "median", a$combined.median, "sd", a$combined.sd, "ci", a$combined.ci, "\n")
    cat(meth, " grid 0..4 : mean", b$combined.mean, "median", b$combined.median, "sd", b$combined.sd, "ci", b$combined.ci, "\n")
  }
  cat("inverse-variance fixed truth:", truth, " metafor FE:", rma(piv$mean, sei = piv$sd, method = "FE")$beta[1], "\n")
  a <- gmeta(piv, gmi.type = "pivot", method = "fixed-mle"); cat("summary default grid:\n"); print(summary(a))
  # 2x2 exact1 with log OR outside -1..1
  big <- cbind(c(30, 25, 40), c(100, 100, 100), c(3, 2, 5), c(100, 100, 100))
  e <- gmeta(big, gmi.type = "2x2", method = "exact1"); cat("exact1 default grid: mean", e$combined.mean, "median", e$combined.median, "sd", e$combined.sd, "ci", e$combined.ci, "\n")
  e <- gmeta(big, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-6, 6, by = 0.01)); cat("exact1 wide grid: mean", e$combined.mean, "median", e$combined.median, "sd", e$combined.sd, "ci", e$combined.ci, "\n")
})

row("G4 exact1 CI limits tolerance for small OR", {
  sm <- cbind(c(0, 1, 0, 0), c(200, 250, 180, 220), c(18, 25, 15, 22), c(200, 250, 180, 220))
  e <- gmeta(sm, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-10, 2, by = 0.01))
  show(gmeta_ci_log = e$combined.ci, gmeta_ci_OR = exp(e$combined.ci), gmeta_mean_log = e$combined.mean, p = e$pvalue)
  w <- e$weight; K <- nrow(sm); dm <- cbind(sm[,1], sm[,3], sm[,2], sm[,4], sm[,1] + sm[,3])
  cdf <- function(lt) { th <- exp(lt)
    ff <- sapply(1:K, function(j) gmeta:::midp.oddsratio(dm[j,1], dm[j,3], dm[j,4], dm[j,5], th))
    ff <- ifelse(ff < 1 - 1e-12, ff, 1 - 1e-12); as.numeric(pnorm(sum(w * qnorm(ff)) / sqrt(sum(w^2)))) }
  lo <- uniroot(function(l) cdf(l) - 0.025, c(-30, 5), tol = 1e-12)$root
  hi <- uniroot(function(l) cdf(l) - 0.975, c(-30, 5), tol = 1e-12)$root
  md <- uniroot(function(l) cdf(l) - 0.5, c(-30, 5), tol = 1e-12)$root
  show(same_CD_tight_ci_log = c(lo, hi), same_CD_tight_ci_OR = exp(c(lo, hi)), same_CD_median_log = md)
  cat("ratio gmeta lower OR / tight lower OR:", exp(e$combined.ci[1]) / exp(lo), "\n")
  cat("CD at gmeta limits:", cdf(e$combined.ci[1]), cdf(e$combined.ci[2]), "\n")
  # the rare set too
  e <- gmeta(rare, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-10, 2, by = 0.01))
  w <- e$weight; K <- nrow(rare); dm <- cbind(rare[,1], rare[,3], rare[,2], rare[,4], rare[,1] + rare[,3])
  lo <- uniroot(function(l) cdf(l) - 0.025, c(-30, 5), tol = 1e-12)$root; hi <- uniroot(function(l) cdf(l) - 0.975, c(-30, 5), tol = 1e-12)$root
  show(rare_gmeta_ci_OR = exp(e$combined.ci), rare_tight_ci_OR = exp(c(lo, hi)))
})

row("G5 REML is an approximation", {
  y <- c(0.10, 0.30, 0.35, 0.65, 0.45, 0.15, -0.05, 0.50); s <- c(0.05, 0.25, 0.10, 0.30, 0.08, 0.20, 0.12, 0.35)
  g <- gmeta(data.frame(y, s), gmi.type = "pivot", method = "random-reml", gmo.xgrid = seq(-1, 1.5, by = 0.001))
  r <- rma(y, sei = s, method = "REML", control = list(threshold = 1e-12, maxiter = 1000)); d <- rma(y, sei = s, method = "DL"); ml <- rma(y, sei = s, method = "ML")
  show(gmeta_tau2 = g$tau2, metafor_REML = r$tau2, metafor_DL = d$tau2, metafor_ML = ml$tau2, gmeta_mean = g$combined.mean, metafor_REML_mu = r$beta[1])
  cat("gmeta internal REML:", gmeta:::GtauREML2(y, s), " internal ML:", tryCatch(gmeta:::GtauML2(y, s), error = function(e) conditionMessage(e)), "\n")
  # equal variances: should agree
  s2 <- rep(0.2, 8); cat("equal variances gmeta:", gmeta:::GtauREML2(y, s2), " metafor:", rma(y, sei = s2, method = "REML")$tau2, "\n")
  data(dat.bcg, package = "metadat"); es <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
  cat("BCG gmeta REML:", gmeta:::GtauREML2(es$yi, sqrt(es$vi)), " metafor REML:", rma(es$yi, es$vi)$tau2, " gmeta ML fn:", gmeta:::GtauML2(es$yi, sqrt(es$vi)), " metafor ML:", rma(es$yi, es$vi, method = "ML")$tau2, "\n")
})

row("G6 Fisher underflow and weights ignored", {
  p <- c(1e-8, 1e-7, 1e-9, 1e-6, 1e-5)
  f <- gmeta(p, gmi.type = "pvalue", method = "fisher")
  show(gmeta_fisher = f$combined.pvalue, true_fisher = pchisq(-2 * sum(log(p)), 2 * length(p), lower.tail = FALSE))
  p2 <- c(0.04, 0.2, 0.01, 0.3)
  for (m in c("fisher", "normal", "stouffer", "min", "max", "sum")) {
    a <- gmeta(p2, gmi.type = "pvalue", method = m); b <- gmeta(p2, gmi.type = "pvalue", method = m, weight = c(100, 1, 1, 1))
    cat(m, " unweighted:", a$combined.pvalue, " weight=c(100,1,1,1):", b$combined.pvalue, " R formula:", gmeta:::R.pvalue.combine(p2, m), "\n")
  }
  for (pp in list(c(1e-5, 1e-6, 1e-4), c(1e-17, 0.5), c(1e-20, 1e-20))) cat("fisher", pp, "->", gmeta(pp, gmi.type = "pvalue", method = "fisher")$combined.pvalue, " true", pchisq(-2 * sum(log(pp)), 2 * length(pp), lower.tail = FALSE), "| normal ->", gmeta(pp, gmi.type = "pvalue", method = "normal")$combined.pvalue, " true", pnorm(sum(qnorm(pp)) / sqrt(length(pp))), "\n")
})

row("G7 row names overwritten", {
  d <- data.frame(mean = c(0.1, 0.2, 0.3), sd = c(0.1, 0.1, 0.1), row.names = c("Smith 2001", "Jones 2005", "Lee 2010"))
  g <- gmeta(d, gmi.type = "pivot", method = "fixed-mle"); print(g$study.names)
  g <- gmeta(d, gmi.type = "pivot", method = "fixed-mle", study.names = c("Smith 2001", "Jones 2005", "Lee 2010")); print(g$study.names)
  cat("length(unique(x) == 3) for 3 names:", length(unique(rownames(d)) == 3), "\n")
})

row("G8a exact1 single study", { gmeta(rare[1, , drop = FALSE], gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-5, 5, by = 0.01))$combined.ci })
row("G8b exact1 identical control rates", {
  idc <- cbind(c(2, 4, 1), c(100, 100, 100), c(10, 10, 10), c(100, 100, 100))
  print(gmeta(idc, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-5, 5, by = 0.01))$combined.ci) })
row("G8c exact1 identical control rates, different sizes", {
  idc <- cbind(c(2, 4, 1), c(100, 200, 50), c(10, 20, 5), c(100, 200, 50))
  print(gmeta(idc, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-5, 5, by = 0.01))$combined.ci) })
row("G8d exact1 identical arms in every study (OR 1)", {
  idc <- cbind(c(5, 5, 5), c(100, 100, 100), c(5, 5, 5), c(100, 100, 100))
  print(gmeta(idc, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-5, 5, by = 0.01))$combined.ci) })

row("G10 double-zero trials change exact1", {
  base <- cbind(c(1, 0, 2, 1, 0, 1), c(120, 80, 150, 200, 90, 110), c(5, 3, 8, 6, 2, 7), c(118, 82, 149, 201, 88, 112))
  dz <- cbind(rep(0, 10), rep(100, 10), rep(0, 10), rep(100, 10))
  a <- gmeta(base, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-8, 4, by = 0.01))
  b <- gmeta(rbind(base, dz), gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-8, 4, by = 0.01))
  show(p_without = a$pvalue, p_with10dz = b$pvalue, ci_without = a$combined.ci, ci_with = b$combined.ci, mean_without = a$combined.mean, mean_with = b$combined.mean, padj_without = a$pvalue.adj, padj_with = b$pvalue.adj)
  cat("weights with dz:", b$weight, "\n")
  # MH and Peto with double zeros
  for (m in c("MH", "Peto")) { x <- tryCatch(gmeta(rbind(base, dz), gmi.type = "2x2", method = m, gmo.xgrid = seq(-8, 4, by = 0.01)), error = function(e) e); cat(m, "with double-zero rows:", if (inherits(x, "error")) conditionMessage(x) else c(x$combined.mean, x$combined.ci), "\n") }
})

# extra probes (things the audit may have missed)
row("GX1 MH with a zero cell in one study (individual CIs)", {
  z <- cbind(c(0, 3, 2), c(50, 60, 55), c(4, 5, 6), c(50, 60, 55)); g <- gmeta(z, gmi.type = "2x2", method = "MH", gmo.xgrid = seq(-5, 5, by = 0.01))
  print(g$individual.cis); show(mean = g$combined.mean, ci = g$combined.ci, weight = g$weight) })
row("GX2 Peto estimate vs metafor on balanced ordinary data", {
  o <- cbind(c(12, 20, 15), c(100, 150, 120), c(18, 30, 25), c(100, 150, 120)); g <- gmeta(o, gmi.type = "2x2", method = "Peto", gmo.xgrid = seq(-5, 5, by = 0.01)); mp <- rma.peto(ai = o[,1], n1i = o[,2], ci = o[,3], n2i = o[,4])
  show(gmeta = c(g$combined.mean, g$combined.ci), metafor = c(mp$beta[1], mp$ci.lb, mp$ci.ub))
  g <- gmeta(o, gmi.type = "2x2", method = "MH", gmo.xgrid = seq(-5, 5, by = 0.01)); m <- rma.mh(ai = o[,1], n1i = o[,2], ci = o[,3], n2i = o[,4])
  show(gmeta_MH = c(g$combined.mean, g$combined.ci), metafor_MH_OR = exp(c(m$beta[1], m$ci.lb, m$ci.ub))) })
row("GX3 ci.level out of range silently reset", { d <- data.frame(mean = c(0.1, 0.2, 0.3), sd = c(0.1, 0.1, 0.1)); for (lv in c(0.9, 95, -1)) cat("ci.level", lv, "->", gmeta(d, gmi.type = "pivot", method = "fixed-mle", ci.level = lv)$combined.ci, "\n") })
row("GX4 pivot fixed vs random CI vs metafor (grid resolution)", {
  y <- c(0.10, 0.30, 0.35, 0.65, 0.45); s <- c(0.05, 0.25, 0.10, 0.30, 0.08)
  for (meth in c("fixed-mle", "random-mm")) { g <- gmeta(data.frame(y, s), gmi.type = "pivot", method = meth); m <- rma(y, sei = s, method = if (meth == "fixed-mle") "FE" else "DL"); cat(meth, "gmeta", g$combined.mean, g$combined.ci, " metafor", m$beta[1], m$ci.lb, m$ci.ub, "\n") }
  g <- gmeta(data.frame(y = y / 100, s = s / 100), gmi.type = "pivot", method = "fixed-mle"); m <- rma(y / 100, sei = s / 100, method = "FE"); cat("scaled /100 gmeta", g$combined.mean, g$combined.ci, " metafor", m$beta[1], m$ci.lb, m$ci.ub, "\n") })
row("GX5 exact1 p-value against no-effect data and zero-total-event study", {
  z <- cbind(c(0, 0, 1), c(100, 100, 100), c(0, 2, 1), c(100, 100, 100)); g <- gmeta(z, gmi.type = "2x2", method = "exact1", gmo.xgrid = seq(-8, 8, by = 0.01)); show(mean = g$combined.mean, ci = g$combined.ci, p = g$pvalue, w = g$weight) })
row("GX6 exact2 risk difference vs simple pooled RD; study order / seed dependence", {
  d2 <- cbind(c(3, 1, 4, 2, 0), c(100, 80, 120, 90, 60), c(1, 2, 1, 0, 0), c(100, 82, 118, 91, 60))
  for (sd in 1:3) { set.seed(sd); e2 <- gmeta(d2, gmi.type = "2x2", method = "exact2", gmo.xgrid = seq(-0.2, 0.2, by = 0.002), mc.iteration = 2000); cat("seed", sd, "ci", e2$combined.ci, "mean", e2$combined.mean, "\n") }
  m <- rma.mh(ai = d2[,1], n1i = d2[,2], ci = d2[,3], n2i = d2[,4], measure = "RD"); cat("metafor MH RD", m$beta[1], m$ci.lb, m$ci.ub, "\n")
  set.seed(1); e2 <- gmeta(d2, gmi.type = "2x2", method = "exact2", mc.iteration = 2000); cat("default grid ci", e2$combined.ci, "\n") })
sessionInfo()
