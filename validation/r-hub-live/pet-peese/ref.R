# Live R reference: lm() WLS fits (PET: yi ~ sei; PEESE: yi ~ vi; weights 1/vi; t with k-2 df), metafor FE pool,
# one-sided PET intercept p in the FE direction, trimfill(FE model, estimator L0/R0/Q0).
suppressPackageStartupMessages({library(metafor); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/pet-peese/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s metafor %s\n", getRversion(), packageVersion("metafor")), file = stderr())
out <- list()
for (cs in cases) {
  yi <- unlist(cs$yi); sei <- unlist(cs$sei); vi <- sei^2; k <- length(yi)
  fe <- rma.uni(yi, vi, method = "FE")
  pet <- lm(yi ~ sei, weights = 1/vi); peese <- lm(yi ~ vi, weights = 1/vi)
  sp <- summary(pet)$coefficients; se <- summary(peese)$coefficients
  cp <- confint(pet); ce <- confint(peese)
  tpet <- sp[1, 3]; dir <- sign(coef(fe)[1])
  p1 <- pt(dir * tpet, k - 2, lower.tail = FALSE)
  for (est in c("L0", "R0", "Q0")) {
    tf <- tryCatch(suppressWarnings(trimfill(fe, estimator = est)), error = function(e) NULL)
    o <- list(fe_mu = unname(coef(fe)[1]), fe_se = fe$se, fe_ci_lb = fe$ci.lb, fe_ci_ub = fe$ci.ub, fe_p = fe$pval,
      pet_b0 = sp[1, 1], pet_se_b0 = sp[1, 2], pet_b1 = sp[2, 1], pet_p = sp[1, 4],
      peese_b0 = se[1, 1], peese_se_b0 = se[1, 2], peese_b1 = se[2, 1], peese_p = se[1, 4],
      pet_ci_lb = cp[1, 1], pet_ci_ub = cp[1, 2], peese_ci_lb = ce[1, 1], peese_ci_ub = ce[1, 2],
      pet_onesided_p = p1, conditional_estimator = if (p1 < 0.10) "PEESE" else "PET")
    if (is.null(tf)) o$trimfill_refused <- TRUE
    else o <- c(o, list(trimfill_k0 = tf$k0, trimfill_mu = unname(coef(tf)[1]), trimfill_se = tf$se,
                        trimfill_ci_lb = tf$ci.lb, trimfill_ci_ub = tf$ci.ub, trimfill_p = tf$pval))
    out[[paste0(cs$name, "|", est)]] <- o
  }
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
