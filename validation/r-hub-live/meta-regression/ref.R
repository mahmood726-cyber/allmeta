# Live R reference: metafor::rma(yi, vi, mods = ~ x, method = "PM", test = "adhoc") (Paule-Mandel tau2, Knapp-Hartung with the
# max(1, q) floor, t with k-2 df), the no-moderator PM tau2 for R2, and predict() at the mean moderator.
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/meta-regression/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metafor %s\n", getRversion(), packageVersion("metafor")), file = stderr())
out <- list()
for (cs in cases) {
  yi <- unlist(cs$yi); vi <- unlist(cs$vi); x <- unlist(cs$x)
  control <- list(tol = 1e-12, tau2.max = 100 * max(var(yi), vi))
  m <- rma(yi = yi, vi = vi, mods = ~ x, method = "PM", test = "adhoc", control = control)
  n0 <- rma(yi = yi, vi = vi, method = "PM", test = "adhoc", control = control)
  pr <- predict(m, newmods = mean(x))
  out[[cs$name]] <- list(k = m$k, intercept = unname(m$b[1]), intercept_se = m$se[1], intercept_ci_lb = m$ci.lb[1], intercept_ci_ub = m$ci.ub[1],
    slope = unname(m$b[2]), slope_se = m$se[2], slope_ci_lb = m$ci.lb[2], slope_ci_ub = m$ci.ub[2],
    slope_t = m$zval[2], slope_p = m$pval[2], pred = pr$pred, pi_lb = pr$pi.lb, pi_ub = pr$pi.ub,
    tau2_pm = m$tau2, R2_tau2 = if (n0$tau2 > 0) max(0, 1 - m$tau2 / n0$tau2) else 0, QE = m$QE, QE_df = m$k - m$p, QE_p = m$QEp)
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
