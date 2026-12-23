# Reference values for hub/shared/tests/cumulative-subgroup-e2e.spec.mjs (the constants R_PM_CUM, R_PM_SUB, R_PM_PI,
# R_REML_HK_13, R_SGT, R_ML_STEP6 and the comparison of every panel export reported in the PR).
# Run on 2026-12-15 in the repo's bundled webR: R 4.5.1, metafor 4.8-0, meta 8.3-0, metadat. Two parts, run as two
# scripts; the output lines are "TAG value value ...".
# Data: dat.bcg, log risk ratios, yi and sqrt(vi) rounded to 6 decimals (the numbers the spec pastes into the page).

# ---- part 1: main view (Paule-Mandel), cumulative panel, subgroup-difference panel ----
suppressMessages({library(metafor); library(meta); library(metadat)})
options(digits=15, width=250)
d <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
yi <- round(d$yi, 6); sei <- round(sqrt(d$vi), 6); vi <- sei^2; year <- d$year; g <- d$alloc
p <- function(tag, x) cat(tag, paste(format(x, digits=12), collapse=" "), "\n")
# main view: PM cumulative by year
res <- rma(yi, sei=sei, method="PM", control=list(tol=1e-12)); cu <- cumul(res, order=year)
p("MAIN_CUM_est", cu$estimate); p("MAIN_CUM_lb", cu$ci.lb); p("MAIN_CUM_ub", cu$ci.ub); p("MAIN_CUM_tau2", cu$tau2); p("MAIN_QE", res$QE)
# PI t(k-1)
p("MAIN_PI", c(res$beta - qt(.975, res$k-1)*sqrt(res$se^2+res$tau2), res$beta + qt(.975, res$k-1)*sqrt(res$se^2+res$tau2)))
# main subgroup view = metagen PM separate
m <- metagen(yi, sei, subgroup=g, method.tau="PM", tau.common=FALSE, method.random.ci="classic", control=list(tol=1e-12))
p("MAIN_SUB_TE", m$TE.random.w); p("MAIN_SUB_lo", m$lower.random.w); p("MAIN_SUB_hi", m$upper.random.w); p("MAIN_SUB_Qb", c(m$Q.b.random, m$pval.Q.b.random))
# cme
for (cfg in list(c("REML","classic"), c("REML","HK"), c("SJ","HK"), c("PM","classic"), c("ML","HK"), c("HE","classic"), c("EB","HK"))) {
  mm <- metagen(yi, sei, method.tau=cfg[1], method.random.ci=cfg[2], common=FALSE, prediction=TRUE)
  mc <- metacum(mm, sortvar=year)
  tag <- paste0("CME_", cfg[1], "_", cfg[2], "_year")
  p(paste0(tag, "_est"), mc$TE); p(paste0(tag, "_lo"), mc$lower); p(paste0(tag, "_hi"), mc$upper); p(paste0(tag,"_tau2"), mc$tau2); p(paste0(tag,"_I2"), mc$I2)
  p(paste0(tag,"_pilo"), mc$lower.predict); p(paste0(tag,"_pihi"), mc$upper.predict); p(paste0(tag,"_p"), mc$pval)
  rr <- cumul(rma(yi, sei=sei, method=cfg[1], test=ifelse(cfg[2]=="HK","knha","z")), order=year)
  p(paste0(tag, "_mf_est"), rr$estimate); p(paste0(tag, "_mf_lb"), rr$ci.lb); p(paste0(tag, "_mf_I2"), rr$I2); p(paste0(tag, "_mf_Q"), rr$QE)
}
for (cfg in list(c("DL","HK"), c("HS","classic"))) {
  mm <- metagen(yi, sei, method.tau=cfg[1], method.random.ci=cfg[2], common=FALSE, prediction=TRUE); mc <- metacum(mm)
  tag <- paste0("CME_", cfg[1], "_", cfg[2], "_row")
  p(paste0(tag, "_est"), mc$TE); p(paste0(tag, "_lo"), mc$lower); p(paste0(tag, "_hi"), mc$upper); p(paste0(tag,"_tau2"), mc$tau2); p(paste0(tag,"_pilo"), mc$lower.predict)
}
mm <- metagen(yi, sei, common=TRUE, random=FALSE); mc <- metacum(mm, pooled="common", sortvar=year)
p("CME_EE_classic_year_est", mc$TE); p("CME_EE_classic_year_lo", mc$lower); p("CME_EE_classic_year_hi", mc$upper)
# sgt
ctl <- list(threshold=1e-12, tol=1e-12, maxiter=10000)
for (cfg in list(c("REML","TRUE","classic"), c("REML","TRUE","HK"), c("REML","FALSE","HK"), c("PM","FALSE","classic"), c("DL","TRUE","HK"), c("SJ","FALSE","classic"), c("ML","TRUE","classic"), c("HE","FALSE","HK"), c("EB","TRUE","HK"), c("HS","TRUE","classic"))) {
  m <- metagen(yi, sei, subgroup=g, method.tau=cfg[1], tau.common=as.logical(cfg[2]), method.random.ci=cfg[3], control=ctl)
  tag <- paste0("SGT_", cfg[1], "_", ifelse(cfg[2]=="TRUE","common","separate"), "_", cfg[3])
  p(paste0(tag,"_est"), m$TE.random.w); p(paste0(tag,"_se"), m$seTE.random.w); p(paste0(tag,"_lo"), m$lower.random.w); p(paste0(tag,"_hi"), m$upper.random.w)
  p(paste0(tag,"_Qb"), c(m$Q.b.random, m$pval.Q.b.random)); p(paste0(tag,"_tau2"), if (cfg[2]=="TRUE") m$tau2.resid else m$tau2.w)
  if (cfg[2]=="TRUE") { r <- rma(yi, vi, mods=~factor(g), method=cfg[1], test=ifelse(cfg[3]=="HK","knha","z"), control=ctl); p(paste0(tag,"_mf"), c(r$tau2, r$QM, r$QMp, r$QE, r$QEp)) }
}
r <- rma(yi, vi, mods=~factor(g), method="HSk"); p("SGT_HSk_common_classic_mf", c(r$tau2, r$QM, r$QMp, r$QE, r$QEp))
m <- metagen(yi, sei, subgroup=g, common=TRUE, random=FALSE); p("SGT_EE_common_classic_est", m$TE.common.w); p("SGT_EE_common_classic_Qb", c(m$Q.b.common, m$pval.Q.b.common))
m <- metagen(yi, sei, subgroup=g, tau.preset=0, tau.common=TRUE, method.random.ci="HK"); p("SGT_EE_separate_HK_est", m$TE.random.w); p("SGT_EE_separate_HK_se", m$seTE.random.w); p("SGT_EE_separate_HK_Qb", c(m$Q.b.random, m$pval.Q.b.random))

# ---- part 2: maximum likelihood, studies 1..6 by year: two maxima of the likelihood ----
suppressMessages({library(metafor); library(meta); library(metadat)})
options(digits=10)
d <- escalc(measure="RR", ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat.bcg)
yi <- round(d$yi, 6); sei <- round(sqrt(d$vi), 6); year <- d$year
o <- order(year)
for (init in c(0, 1e-10, 0.059646853)) { j <- o[seq_len(6)]
  f <- rma(yi[j], sei = sei[j], method = "ML", test = "knha", control = list(tau2.init = init))
  cat("init", init, "tau2", f$tau2, "est", coef(f), "ci", f$ci.lb, f$ci.ub, "logLik", logLik(f), "\n") }
f <- rma(yi[o[1:6]], sei = sei[o[1:6]], method = "ML", test="knha"); cat("default tau2", f$tau2, "est", coef(f), "ci", f$ci.lb, f$ci.ub, "logLik", logLik(f), "\n")
m <- metacum(metagen(yi, sei, method.tau="ML", method.random.ci="HK", common=FALSE), sortvar=year); cat("metacum step6", m$TE[6], m$lower[6], m$upper[6], m$tau2[6], "\n")
# REML
cu <- cumul(rma(yi, sei=sei, method="REML"), order=year); cat("REML tau2", cu$tau2, "\n")
