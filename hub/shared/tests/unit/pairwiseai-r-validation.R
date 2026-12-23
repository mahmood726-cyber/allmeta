# Stored metafor run behind Pairwiseai/METAFOR_COMPARISON.md (written 2026-12-23).
# R 4.6.0, metafor 5.2.1. Data: dat.bcg (13 trials, log RR) and arm-level synthetic inputs for the effect-size rows.
#   Rscript pairwiseai-r-validation.R  ->  pairwiseai-r-validation.json     (run from hub/shared/tests/unit)
suppressMessages({library(metafor); library(jsonlite)})
out <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")))
d <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
yi <- as.numeric(d$yi); vi <- as.numeric(d$vi); k <- length(yi)
out$bcg <- list(yi = yi, vi = vi, year = dat.bcg$year, ablat = dat.bcg$ablat,
                tpos = dat.bcg$tpos, tneg = dat.bcg$tneg, cpos = dat.bcg$cpos, cneg = dat.bcg$cneg)
f <- function(x) as.numeric(x)
# tau2 estimators and the pooled estimate each gives
est <- list()
for (m in c("DL", "REML", "ML", "PM", "HS", "HSk", "SJ", "HE", "EB")) {
  r <- try(rma(yi, vi, method = m), silent = TRUE)
  if (inherits(r, "try-error")) { est[[m]] <- list(error = as.character(r)); next }
  rk <- rma(yi, vi, method = m, test = "knha"); ra <- rma(yi, vi, method = m, test = "adhoc")
  pk <- predict(rk)
  est[[m]] <- list(tau2 = f(r$tau2), b = f(r$b), se = r$se, ci_lb = r$ci.lb, ci_ub = r$ci.ub, zval = r$zval, pval = r$pval,
    knha_se = rk$se, knha_ci = c(rk$ci.lb, rk$ci.ub), knha_t = rk$zval, knha_p = rk$pval,
    adhoc_se = ra$se, adhoc_ci = c(ra$ci.lb, ra$ci.ub), pi_knha = c(pk$pi.lb, pk$pi.ub),
    QE = r$QE, QEp = r$QEp, I2 = r$I2, H2 = r$H2)
}
out$estimators <- est
# heterogeneity CI for tau2 / I2 (Q-profile, metafor's default confint)
ci <- confint(rma(yi, vi, method = "REML")); ci_dl <- confint(rma(yi, vi, method = "DL"))
out$confint <- list(REML = as.list(as.data.frame(t(ci$random))), DL = as.list(as.data.frame(t(ci_dl$random))))
out$confint <- list(REML = f(ci$random), DL = f(ci_dl$random))   # rows tau2, tau, I2, H2: columns estimate, ci.lb, ci.ub
# Mantel-Haenszel and Peto on the counts
mhor <- rma.mh(ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg, measure = "OR")
mhrr <- rma.mh(ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg, measure = "RR")
pet <- rma.peto(ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
out$mh <- list(OR = list(logOR = f(mhor$b), se = mhor$se, ci = c(mhor$ci.lb, mhor$ci.ub), exp = exp(f(mhor$b)), QE = mhor$QE, I2 = mhor$I2),
               RR = list(logRR = f(mhrr$b), se = mhrr$se, ci = c(mhrr$ci.lb, mhrr$ci.ub), exp = exp(f(mhrr$b)), QE = mhrr$QE, I2 = mhrr$I2))
out$peto <- list(logOR = f(pet$b), se = pet$se, ci = c(pet$ci.lb, pet$ci.ub), exp = exp(f(pet$b)), QE = pet$QE, I2 = pet$I2, pval = pet$pval)
# publication bias
fr <- rma(yi, vi, method = "REML")
rt <- regtest(fr, model = "lm"); rk <- ranktest(fr); fs <- fsn(yi, vi, type = "Rosenthal"); fo <- fsn(yi, vi, type = "Orwin")
out$bias <- list(egger_lm = list(t = rt$zval, p = rt$pval, df = k - 2), begg = list(tau = rk$tau, p = rk$pval),
                 fsn_rosenthal = fs$fsnum, fsn_orwin = fo$fsnum)
# influence (REML, as the page's cookDistance uses the supplied tau2)
inf <- influence(fr)
out$influence <- list(cook = f(inf$inf$cook.d), hat = f(inf$inf$hat), rstudent = f(inf$inf$rstudent), dffits = f(inf$inf$dffits),
                      dfbs = f(inf$dfbs$intrcpt), loo_b = f(leave1out(fr)$estimate), loo_tau2 = f(leave1out(fr)$tau2), loo_I2 = f(leave1out(fr)$I2))
out$influence$tau2_used <- f(fr$tau2)
# the same diagnostics with tau2 held at the full-data value in every leave-one-out refit (a variant, to say which definition a page uses)
fx <- lapply(seq_len(k), function(i) { r <- rma(yi[-i], vi[-i], tau2 = fr$tau2); w <- 1/(vi + fr$tau2); h <- w[i]/sum(w)
  list(b_i = f(r$b), cook = (f(fr$b) - f(r$b))^2 / (fr$se^2) , hat = h) })
out$influence_fixedtau2 <- list(b_i = sapply(fx, function(z) z$b_i), cook = sapply(fx, function(z) z$cook), hat = sapply(fx, function(z) z$hat))
# claim-table numbers on the log-OR scale (the table does not say which measure BCG was analysed on)
dor <- escalc("OR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
out$logOR <- list(DL_tau2 = rma(dor$yi, dor$vi, method = "DL")$tau2, REML_tau2 = rma(dor$yi, dor$vi, method = "REML")$tau2,
                  egger_lm_p = regtest(rma(dor$yi, dor$vi, method = "REML"), model = "lm")$pval)
# meta-regression (REML) on year and absolute latitude
mr <- list()
for (mod in c("year", "ablat")) {
  x <- dat.bcg[[mod]]; r <- rma(yi, vi, mods = x, method = "REML"); r2 <- rma(yi, vi, mods = x, method = "DL")
  mr[[mod]] <- list(REML = list(intercept = f(r$beta[1]), slope = f(r$beta[2]), se = r$se, tau2 = r$tau2, QM = r$QM, QMp = r$QMp, R2 = r$R2, QE = r$QE),
                    DL = list(intercept = f(r2$beta[1]), slope = f(r2$beta[2]), se = r2$se, tau2 = r2$tau2, QM = r2$QM, QMp = r2$QMp))
}
# variant: the moderator slope with tau2 held at the tau2 of the model WITHOUT the moderator (REML), to say which model a page fits
for (mod in c("year", "ablat")) { r <- rma(yi, vi, mods = dat.bcg[[mod]], tau2 = fr$tau2)
  mr[[mod]]$fixed_total_tau2 <- list(intercept = f(r$beta[1]), slope = f(r$beta[2]), se = r$se[2], QE = r$QE) }
out$metareg <- mr
# cumulative meta-analysis by year (DL, the page's default): rma() refitted on each prefix of the year-ordered studies
# (metafor's cumul(order=) was not used: for this order it returned estimates that are not those of the prefix fits)
o <- order(dat.bcg$year, seq_len(k)); cl <- lapply(seq_len(k), function(j) rma(yi[o[1:j]], vi[o[1:j]], method = "DL"))
out$cumul_DL <- list(order = o, estimate = sapply(cl, function(r) f(r$b)), se = sapply(cl, function(r) r$se), tau2 = sapply(cl, function(r) r$tau2),
                     ci_lb = sapply(cl, function(r) r$ci.lb), ci_ub = sapply(cl, function(r) r$ci.ub))
# effect sizes from arm-level inputs (single-study spot checks and a 5-row set)
ar <- data.frame(ai = c(15, 3, 20, 0, 8), bi = c(85, 47, 130, 40, 12), ci = c(25, 6, 28, 4, 15), di = c(75, 44, 122, 36, 5))
es <- list()
for (m in c("OR", "RR", "RD")) { e <- escalc(m, ai = ai, bi = bi, ci = ci, di = di, data = ar, add = 0.5, to = "only0"); es[[m]] <- list(yi = f(e$yi), vi = f(e$vi)) }
ct <- data.frame(m1 = c(10, 12.5, 30), sd1 = c(2, 3.1, 8), n1 = c(20, 35, 60), m2 = c(12, 11.0, 26), sd2 = c(3, 2.8, 9), n2 = c(20, 40, 55))
for (m in c("SMD", "MD", "ROM")) { e <- escalc(m, m1i = m1, sd1i = sd1, n1i = n1, m2i = m2, sd2i = sd2, n2i = n2, data = ct); es[[m]] <- list(yi = f(e$yi), vi = f(e$vi)) }
out$escalc <- list(arms = as.list(ar), cont = as.list(ct), res = es)
writeLines(toJSON(out, auto_unbox = TRUE, digits = I(15), na = "null"), "pairwiseai-r-validation.json")
cat("ok\n")
