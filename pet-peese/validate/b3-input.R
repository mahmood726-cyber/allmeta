# [B3] pet-peese B11/B12: R reference for the readable-input controls (the page's built-in example).
# PET   = lm(yi ~ sei, weights = 1/vi), PEESE = lm(yi ~ vi, weights = 1/vi): intercept, SE, confint (t, k-2).
# FE    = metafor::rma(yi, vi, method = "FE"): estimate, SE, z CI.
# Conditional rule: PEESE if the PET intercept's one-sided p (in the direction of the FE estimate,
# t with k-2 df) is below alpha, else PET. Run:
#   Rscript pet-peese/validate/b3-input.R > pet-peese/validate/b3-input-r.json
suppressMessages(library(metafor))
yi  <- c(0.18,0.22,0.30,0.27,0.15,0.45,0.10,0.35,0.22,0.40)
sei <- c(0.12,0.08,0.14,0.09,0.07,0.18,0.06,0.16,0.10,0.20)
vi <- sei^2; k <- length(yi)
pet <- lm(yi ~ sei, weights = 1/vi); peese <- lm(yi ~ vi, weights = 1/vi); fe <- rma(yi, vi, method = "FE")
row <- function(m) { s <- summary(m)$coefficients; ci <- confint(m)
  list(est = s[1, 1], se = s[1, 2], lo = ci[1, 1], hi = ci[1, 2], p = s[1, 4]) }
tpet <- summary(pet)$coefficients[1, 3]
p1 <- if (sign(coef(fe)) * tpet > 0) pt(abs(tpet), k - 2, lower.tail = FALSE) else 0.5
out <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")), yi = yi, sei = sei,
  pet = row(pet), peese = row(peese),
  fe = list(est = unname(coef(fe)), se = fe$se, lo = fe$ci.lb, hi = fe$ci.ub),
  pet_one_sided_p = p1,
  conditional_at_0_10 = if (p1 < 0.10) "PEESE (PET intercept one-sided p < 0.1)" else "PET (PET intercept one-sided p ≥ 0.1)")
cat(jsonlite::toJSON(out, digits = NA, auto_unbox = TRUE, pretty = TRUE), "\n")
