## Part 3 / mada: (h) SROC & AUC vs exact integration, (k) SummaryPts vs plug-in/delta, (l) option handling
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
PK <- "mada"
## ---- (h)
for (nm in names(MADA_DATA)) {
  d <- MADA_DATA[[nm]][, c("TP","FN","FP","TN")]
  fit <- suppressWarnings(reitsma(d)); s <- summary(fit)
  f <- sroc(fit, return_function = TRUE)
  ex_full <- integrate(f, 0, 1, rel.tol = 1e-10)$value
  fprr <- range(d$FP / (d$FP + d$TN)); lo <- max(.01, fprr[1]); hi <- min(.99, fprr[2])
  ex_part <- integrate(f, lo, hi, rel.tol = 1e-10)$value / (hi - lo)
  mu <- coef(fit); sens_at_mu <- f(expit(mu[2]))
  chk("h_auc", PK, "summary.reitsma", paste(nm, "AUC printed vs exact area under the same RG curve over (0,1)"), abs(s$AUC$AUC - ex_full) > 0.005, c(printed = s$AUC$AUC, exact = ex_full, diff = s$AUC$AUC - ex_full), "AUC.R:AUC.default / reitsma.R:AUC.reitsma", severity = "Medium")
  chk("h_auc", PK, "summary.reitsma", paste(nm, "pAUC printed vs exact normalised area over observed FPR range"), abs(s$AUC$pAUC - ex_part) > 0.005, c(printed = s$AUC$pAUC, exact = ex_part, diff = s$AUC$pAUC - ex_part), "reitsma.R:AUC.reitsma", severity = "Medium")
  chk("h_curve", PK, "sroc.reitsma", paste(nm, "RG curve passes through the summary point"), abs(sens_at_mu - expit(mu[1])) > 1e-8, c(curve = sens_at_mu, summary = expit(mu[1])), "reitsma.R:sroc.reitsma", severity = "High")
}
## ---- (h) the default plot draws the curve within the observed FPR range only: verify bounds logic
d <- AuditC; fit <- reitsma(d); fprr <- range(d$FP / (d$FP + d$TN)); sm <- sroc(fit)
inb <- sm[cut(sm[, 1], fprr, "withinbound") == "withinbound", 1]
chk("h_range", PK, "plot.reitsma", "SROC drawn only inside the observed FPR range by default", FALSE, c(observed = fprr, drawn = range(inb)))
## the cut() 'withinbound' drops points exactly at or below the lower bound (right-closed intervals)
sm2 <- cbind(fpr = c(fprr[1], (fprr[1]+fprr[2])/2, fprr[2]), s = 1); kept <- cut(sm2[,1], fprr, "withinbound") == "withinbound"
chk("h_range", PK, "plot.reitsma/phm/rsSROC", "cut(fpr, c(min,max), 'withinbound'): is a point exactly at the minimum observed FPR drawn?", is.na(kept[1]) || !kept[1], kept, "reitsma.R:plot.reitsma, phm.R:plot.phm, rsSROC.R", severity = "Low")
## ---- (k) SummaryPts
for (nm in names(MADA_DATA)) {
  d <- MADA_DATA[[nm]][, c("TP","FN","FP","TN")]; fit <- suppressWarnings(reitsma(d)); mu <- coef(fit)
  set.seed(1); sp <- SummaryPts(fit, n.iter = 2e6); q <- summary(sp, digits = 6)
  se <- expit(mu[1]); fpr <- expit(mu[2]); pl <- c(posLR = se / fpr, negLR = (1 - se) / (1 - fpr), DOR = se * (1 - fpr) / ((1 - se) * fpr))
  ## delta method on the logit scale for plug-in log LR+: var = V11/(1-se)^2 + V22/(1-fpr)^2 - 2 V12/((1-se)(1-fpr))
  V <- vcov(fit); a <- 1 - se; b <- 1 - fpr
  se_lnlrp <- sqrt(V[1, 1] * a^2 + V[2, 2] * b^2 - 2 * V[1, 2] * a * b)   # d ln(se/fpr)/d logit(se)= 1-se; d/dlogit(fpr)= -(1-fpr)
  mean_over_plugin <- q["posLR", "Mean"] / pl["posLR"]; med_over_plugin <- q["posLR", "Median"] / pl["posLR"]
  chk("k_LR", PK, "SummaryPts", paste(nm, "reported 'Mean' LR+ vs plug-in at summary point"), abs(mean_over_plugin - 1) > 0.05, c(mean = q["posLR", "Mean"], median = q["posLR", "Median"], plugin = pl["posLR"], delta_se_log = se_lnlrp), "SummaryPts.R: print.SummaryPts prints mean only", severity = "Medium", type = "methodology")
  chk("k_LR", PK, "SummaryPts", paste(nm, "DOR mean vs plug-in"), abs(q["DOR", "Mean"] / pl["DOR"] - 1) > 0.05, c(mean = q["DOR", "Mean"], median = q["DOR", "Median"], plugin = pl["DOR"]), "SummaryPts.R", severity = "Medium", type = "methodology")
  ## cross-check: median of the sampled LR+ against plug-in (should agree to MC error because ratio is monotone in nothing, but median of ln LR+ = plug-in when symmetric)
  chk("k_LR", PK, "SummaryPts", paste(nm, "median LR+ vs plug-in (symmetry check)"), abs(med_over_plugin - 1) > 0.02, c(med_over_plugin = med_over_plugin), "", severity = "Low", type = "methodology")
}
## no seed control / Monte Carlo noise
set.seed(10); a <- summary(SummaryPts(reitsma(AuditC), n.iter = 1e5)); set.seed(11); b <- summary(SummaryPts(reitsma(AuditC), n.iter = 1e5))
chk("k_LR", PK, "SummaryPts", "default n.iter=1e6: repeated calls differ in 3rd significant digit (Monte Carlo)", FALSE, max(abs(a - b) / abs(a)), severity = "Low")
## ---- (l) options
tf <- function(expr) try_(suppressWarnings(expr))
r <- tf(madad(AuditC, level = 95)); chk("l_options", PK, "madad", "level=95 (percent instead of 0.95)", !is_err(r), if (is_err(r)) unclass(r) else paste("accepted; sens.ci", paste(round(r$sens$sens.ci[1, ], 3), collapse = ",")), "madad.R", severity = "Low")
r <- tf(summary(reitsma(AuditC), level = 95)); chk("l_options", PK, "summary.reitsma", "level=95", !is_err(r), if (is_err(r)) unclass(r) else "accepted", "", severity = "Low")
r <- tf(madauni(AuditC, type = "dor")); chk("l_options", PK, "madauni", "type='dor' (lower-case): not validated, cryptic error", !is_err(r) || !grepl("type", unclass(r)), if (is_err(r)) unclass(r) else paste("returned", class(r), paste(names(r)[1:2], collapse = ",")), "madauni.R: switch(type, ...) falls through to NULL", severity = "Medium")
r <- tf(madauni(AuditC, type = "DORR")); chk("l_options", PK, "madauni", "type='DORR' (misspelt): not validated, cryptic error", !is_err(r) || !grepl("type", unclass(r)), if (is_err(r)) unclass(r) else "accepted", "madauni.R", severity = "Medium")
r <- tf(madauni(AuditC, method = "mh")); chk("l_options", PK, "madauni", "method='mh'", !is_err(r), if (is_err(r)) unclass(r) else "accepted", "", severity = "Low")
r <- tf(reitsma(AuditC, method = "REML")); chk("l_options", PK, "reitsma", "method='REML' upper case", !is_err(r), if (is_err(r)) unclass(r) else "accepted", "", severity = "Low")
r <- tf(madad(AuditC, method = "wald")); chk("l_options", PK, "madad", "CI method 'wald' ok", is_err(r), if (is_err(r)) unclass(r) else "ok", "", severity = "Low")
r <- tf(madad(AuditC, method = "xyz")); chk("l_options", PK, "madad", "CI method 'xyz' (invalid)", !is_err(r), if (is_err(r)) unclass(r) else "accepted", "", severity = "Medium")
r <- tf(madad(AuditC, method = "w")); chk("l_options", PK, "madad", "CI method partial 'w' silently Wilson although wald/witting also start with w", !is_err(r), if (is_err(r)) unclass(r) else paste("accepted; first CI", paste(round(r$sens$sens.ci[1, ], 4), collapse = ",")), "", severity = "Low")
r <- tf(madad(AuditC, correction.control = "ALL")); chk("l_options", PK, "madad", "correction.control='ALL' silently no correction (extends M26b)", FALSE, if (is_err(r)) unclass(r) else "accepted", "", severity = "Low")
r <- tf(reitsma(AuditC, alphasens = 3)); chk("l_options", PK, "reitsma", "alphasens=3 outside [0,2]", !is_err(r), if (is_err(r)) unclass(r) else "accepted", "", severity = "Low")
r <- tf(phm(AuditC, estimator = "foo")); chk("l_options", PK, "phm", "estimator='foo' (invalid)", !is_err(r), if (is_err(r)) unclass(r) else paste("accepted; estimator slot =", r$estimator), "phm.R: only 'APMLE' is ever handled", severity = "Low")
r <- tf(sroc(reitsma(AuditC), type = "RG")); chk("l_options", PK, "sroc.reitsma", "type='RG'", !is_err(r), if (is_err(r)) unclass(r) else "accepted", "", severity = "Low")
save_bat("mada_b"); cat("DONE\n")
