# R check of the allmeta Surrogate validation page (surrogate-validation).
# Generated 2026-12-23T21:35:21.015Z from http://localhost:61764/surrogate-validation/index.html.
# Data = the trials the page analysed when this script was made; page values are copied at full precision.
# metafor::rma(FE) for slope/intercept/Q/I2; base-R weighted lm for naive and leave-one-out R2 (the pack's oracle,
# Surrogate::TrialLevelMA with weights 1/SE^2, gives the same weighted R2 but is not available in WebR);
# moment-corrected R2 (final-side variance subtraction as printed on the page), its refusal rule and STE are the page's
# printed formulas written in base R -- there is no package oracle for them.
d <- data.frame(
  label = c("Trial A", "Trial B", "Trial C", "Trial D", "Trial E", "Trial F"),
  s     = c(-9.4, -4.3, -8.7, -7, -11, -2.3),   # surrogate effect
  f     = c(-0.21, -0.26, -0.3, -0.18, -0.34, -0.13),   # final-outcome effect
  se    = c(0.06, 0.11, 0.18, 0.09, 0.14, 0.07),   # SE of the final effect
  stringsAsFactors = FALSE)
## ---- values the page displayed (full precision) ----
page <- list(k = 6, slope = 0.012571058045683052, intercept = -0.11780652245342553, Q = 2.6814185455411526, df = 5, i2 = 0,
  r2_naive = 0.44372510008209787, pearson = 0.697603463308602, refused = TRUE, r2_adj = NA, ste = 9.37124958180276,
  loo = c(0.6320933205218258, 0.6958848636413717, 0.4438610635372142, 0.46670825116578596, 0.35996659162290523, 0.02223343084558904), loo_min = 0.02223343084558904, loo_max = 0.6958848636413717)
suppressPackageStartupMessages(library(metafor))
k <- nrow(d); allEq <- function(x) length(unique(x)) == 1
wlsR2 <- function(dd) {   # weighted R^2 of f ~ s, weights 1/SE^2; NA where the page reports none
  if (allEq(dd$s) || allEq(dd$f)) return(NA_real_)
  summary(lm(f ~ s, data = dd, weights = 1 / dd$se^2))$r.squared }
fe0 <- rma(yi = f, sei = se, data = d, method = "FE")
fe1 <- if (allEq(d$s)) NULL else rma(yi = f, sei = se, mods = ~ s, data = d, method = "FE")
slope <- if (is.null(fe1)) NA_real_ else unname(coef(fe1)[2]); intercept <- if (is.null(fe1)) NA_real_ else unname(coef(fe1)[1])
Q <- fe0$QE; df <- fe0$k - 1; I2 <- fe0$I2 / 100
r2n <- wlsR2(d); pear <- if (allEq(d$s) || allEq(d$f)) NA_real_ else cor(d$s, d$f)
varFadj <- var(d$f) - mean(d$se^2)
refused <- (Q <= df) || (varFadj <= 0.25 * var(d$f)) || allEq(d$s) || var(d$s) <= 0
r2adj <- if (refused) NA_real_ else min(cov(d$s, d$f)^2 / (var(d$s) * varFadj), 1)
ste <- if (is.na(slope) || abs(slope) <= 1e-12) NA_real_ else -intercept / slope
loo <- sapply(seq_len(k), function(i) wlsR2(d[-i, ]))
## ---- comparison (tolerance 1e-6 relative to max(1,|page|): tighter than the page's 2-3 decimal display) ----
.q <- character(0); .p <- numeric(0); .r <- numeric(0); .e <- logical(0)
# est = FALSE marks a flag or count (fitted?, refused?, rows differing): agreement on it alone is not a check
.add <- function(q, page, r, est = TRUE) { .q <<- c(.q, q); .p <<- c(.p, page); .r <<- c(.r, if (length(r) == 1) r else NA_real_); .e <<- c(.e, est) }
.add("trials analysed (k)", page$k, k, est = FALSE)
.add("slope", page$slope, slope); .add("intercept", page$intercept, intercept)
.add("Q (final effects)", page$Q, Q); .add("df", page$df, df, est = FALSE); .add("I2 (final)", page$i2, I2)
.add("naive R2", page$r2_naive, r2n); .add("Pearson r", page$pearson, pear)
.add("adjusted R2 refused (1=yes)", as.numeric(page$refused), as.numeric(refused), est = FALSE)
.add("adjusted R2", page$r2_adj, r2adj); .add("STE", page$ste, ste)
for (i in seq_len(k)) .add(paste0("LOO R2 without ", d$label[i]), page$loo[i], loo[i])
.add("LOO R2 min", page$loo_min, if (all(is.na(loo))) NA_real_ else min(loo, na.rm = TRUE))
.add("LOO R2 max", page$loo_max, if (all(is.na(loo))) NA_real_ else max(loo, na.rm = TRUE))
.d <- abs(.p - .r)
.ok <- (!is.na(.d) & .d <= 1e-6 * pmax(1, abs(.p))) | (is.na(.p) & is.na(.r))
.ok[!.e] <- !is.na(.p[!.e]) & !is.na(.r[!.e]) & (.p[!.e] == .r[!.e])
for (i in seq_along(.q)) cat(sprintf("%-30s page=%15.10f  R=%15.10f  |diff|=%9.2e  %s\n", .q[i], .p[i], .r[i], .d[i], if (.ok[i]) "ok" else "DIFFERENT"))
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
.nEst <- sum(.e & !is.na(.p) & !is.na(.r))   # estimates computed on BOTH sides and compared
cat(if (length(.q) > 0 && !all(.ok)) sprintf("MISMATCH %d/%d\n", sum(.ok), length(.q)) else if (.nEst == 0) "NOT CHECKED: no estimate (nothing was estimated from these trials)\n" else sprintf("MATCH %d/%d\n", sum(.ok), length(.q)))
