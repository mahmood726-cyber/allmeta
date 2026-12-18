# Reference values for dta-sroc/uni-panel.js (univariate pooling of DOR, LR+ and LR-).
# Needs mada and metafor. Prints one line per item; build the JSON with
#   Rscript madauni-reference.R > out.txt && node madauni-reference-build.mjs out.txt
# For every dataset x continuity-correction rule x confidence level:
#   MADA  what mada::madauni() and its summary() return (DSL and MH; DOR, posLR, negLR)
#   MF    metafor on the same corrected tables: rma(method = "DL") with the Q-profile confint(), and rma.mh()
# The page's main numbers are checked against MF; its "mada prints ..." numbers against MADA.
suppressMessages({ library(mada); library(metafor) })
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("mada")), as.character(packageVersion("metafor")), "\n")
sets <- list()
for (n in c("AuditC", "Dementia", "IAQ", "SAQ", "skin_tests", "smoking")) { data(list = n, package = "mada"); d <- get(n)[, c("TP", "FN", "FP", "TN")]; sets[[n]] <- d
  sets[[paste0(n, ".head")]] <- d[seq_len(min(6, nrow(d) - 2)), ]; sets[[paste0(n, ".tail")]] <- d[seq(max(1, nrow(d) - 7), nrow(d)), ]
  nz <- d[rowSums(d == 0) == 0, ]; if (nrow(nz) < nrow(d) && nrow(nz) >= 3) sets[[paste0(n, ".nozero")]] <- nz }
for (id in names(sets)) {
  d <- sets[[id]]
  cat("ALMDATA", id, paste0('{"TP":', j(d$TP), ',"FN":', j(d$FN), ',"FP":', j(d$FP), ',"TN":', j(d$TN), '}'), "\n")
  for (ctl in c("all", "single", "none")) for (lev in c(0.95, 0.9)) {
    if (ctl == "none" && any(d == 0)) next
    add <- if (ctl == "all") { if (any(d == 0)) 0.5 else 0 } else if (ctl == "single") ifelse(rowSums(d == 0) > 0, 0.5, 0) else 0
    dc <- d + add
    for (ty in c("DOR", "posLR", "negLR")) {
      # mada
      m <- madauni(d, type = ty, method = "DSL", correction = 0.5, correction.control = ctl); s <- summary(m, level = lev)
      h <- madauni(d, type = ty, method = "MH", correction = 0.5, correction.control = ctl)
      cat("ALMMADA", id, ctl, lev, ty, paste0('{"dsl_coef":', f(coef(m)), ',"dsl_vcov":', f(m$vcov), ',"tau_sq":', f(m$tau_sq), ',"Q":', f(m$CQ[1]), ',"Qp":', f(m$CQ[2]), ',"Isq":', f(s$Isq),
        ',"ci":', j(s$CIcoef[2, 2:3]), ',"tau_sq_ci":', j(s$CIcoef[3, 2:3]), ',"mh_coef":', f(coef(h)), ',"mh_vcov":', f(h$vcov), ',"mh_Q":', f(h$CQ[1]), '}'), "\n")
      # metafor
      es <- if (ty == "DOR") escalc("OR", ai = TP, bi = FN, ci = FP, di = TN, data = dc, add = 0)
            else if (ty == "posLR") escalc("RR", ai = TP, bi = FN, ci = FP, di = TN, data = dc, add = 0)
            else escalc("RR", ai = FN, bi = TP, ci = TN, di = FP, data = dc, add = 0)
      r <- rma(yi, vi, data = es, method = "DL", level = 100 * lev)
      ci <- confint(r, control = list(tol = 1e-13, maxiter = 10000))$random
      mh <- if (ty == "DOR") rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = dc, measure = "OR", correct = FALSE, add = 0, level = 100 * lev)
            else if (ty == "posLR") rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = dc, measure = "RR", correct = FALSE, add = 0, level = 100 * lev)
            else rma.mh(ai = FN, bi = TP, ci = TN, di = FP, data = dc, measure = "RR", correct = FALSE, add = 0, level = 100 * lev)
      cat("ALMMF", id, ctl, lev, ty, paste0('{"yi":', j(es$yi), ',"vi":', j(es$vi), ',"beta":', f(r$beta), ',"se":', f(r$se), ',"ci":', j(c(r$ci.lb, r$ci.ub)), ',"zval":', f(r$zval), ',"pval":', f(r$pval),
        ',"tau2":', f(r$tau2), ',"tau2_ci":', j(ci[1, 2:3]), ',"I2":', f(r$I2), ',"I2_ci":', j(ci[3, 2:3]), ',"QE":', f(r$QE), ',"QEp":', f(r$QEp),
        ',"mh_beta":', f(mh$beta), ',"mh_se":', f(mh$se), ',"mh_ci":', j(c(mh$ci.lb, mh$ci.ub)), ',"mh_QE":', f(mh$QE), ',"mh_QEp":', f(mh$QEp), '}'), "\n")
    }
  }
}
cat("ALMEND\n")
