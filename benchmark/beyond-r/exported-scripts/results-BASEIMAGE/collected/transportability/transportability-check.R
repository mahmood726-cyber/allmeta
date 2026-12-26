# Transportability (effect-modifier standardisation) - independent R check of the allmeta transportability page.
# Generated from the page's CURRENT trials and target. Needs: metafor.
# Model: random-effects meta-regression yi ~ 1 + modifier, Paule-Mandel tau^2 (metafor::rma),
# Knapp-Hartung t_{k-2} intervals with the HKSJ floor q = max(1, RSS/(k-2)) (written out below),
# mean effect predicted at the target modifier value.
TOL <- 1e-6   # the page displays 3-4 decimals (half a unit = 5e-4 or 5e-5), so this is tighter;
              # applied in the units of each quantity (tol_in below), never looser than this absolute bound up to 1000 units
suppressPackageStartupMessages(library(metafor))

dat <- data.frame(
  label = c("STEP-1 semaglutide", "STEP-3 semaglutide", "SURMOUNT-1 tirzepatide", "SCALE liraglutide", "PIONEER oral-sema", "AWARD dulaglutide", "Pilot low-BMI cohort", "Trial high-dose"),
  yi    = c(-12.4, -10.3, -17.8, -5.4, -4.2, -3, -2.1, -15),
  sei   = c(0.6, 0.9, 0.7, 0.5, 0.6, 0.7, 1, 1.1),
  x     = c(37.9, 38, 38, 38.3, 32.9, 33.5, 30.5, 41)
)
target <- 31   # baseline BMI
log_scale <- FALSE   # TRUE: effects are log ratios and the page displays exp()

# page values (full precision, as computed by the page; analysis scale)
page <- list(trans_est = -1.7378249824512748, trans_lo = -8.118019984117925, trans_hi = 4.6423700192153765,
  mean_x = 36.25677978522927, at_est = -8.754922330987544, at_lo = -12.134022317629867, at_hi = -5.375822344345219,
  shift = 7.017097348536269, slope = -1.3348661414832743, slope_p = 0.019253256872272216, tau2 = 14.642011669090952, q = 1.0000000000000004,
  k = 8, bias_to_null = 0)

.n <- 0L; .bad <- 0L
chk <- function(what, page, r, tol = TOL) {
  d <- abs(page - r)
  ok <- isTRUE(d <= tol)
  .n <<- .n + 1L; if (!ok) .bad <<- .bad + 1L
  cat(sprintf("%-46s page=%-18.12g R=%-18.12g |diff|=%.1e %s\n", what, page, r, d, if (ok) "ok" else "<-- MISMATCH"))
}

# Tolerances relative to the units of each quantity. An absolute 1e-6 is vacuous once the effects are small
# (effects and SEs x 1e-8: every effect-scale value is ~1e-8, so any error passed). tol_in(u) = TOL * min(1, u)
# for a quantity whose natural unit is u: tighter below unit scale, the absolute TOL above it,
# and 1e-9 of u where that is larger (u > 1000): at x1e8 an absolute 1e-6 is below double precision.
S_EFF <- max(abs(dat$yi), dat$sei)            # unit of the effects (largest |effect| or SE)
S_X <- max(abs(c(dat$x, target)))             # unit of the modifier
tol_in <- function(u) max(TOL * min(1, u), 1e-9 * u)

k <- nrow(dat)
# metafor's PM iteration uses absolute tolerances, so it is run on the effects in units of S_EFF and every
# result is scaled back (estimates x S_EFF, (X'WX)^-1 and tau^2 x S_EFF^2): the same model, unit-free.
fit <- rma(yi / S_EFF, sei = sei / S_EFF, mods = ~ x, data = dat, method = "PM", test = "z",
           control = list(tol = 1e-12, maxiter = 1000))
b <- unname(coef(fit)) * S_EFF; V <- unname(vcov(fit)) * S_EFF^2   # (X'WX)^-1 at the PM tau^2 (unscaled)
tau2 <- fit$tau2 * S_EFF^2
wt <- 1 / (dat$sei^2 + tau2)
rss <- sum(wt * (dat$yi - b[1] - b[2] * dat$x)^2)
q <- max(1, rss / (k - 2))                  # HKSJ scaling with the floor at 1
tcrit <- qt(0.975, k - 2)
pred <- function(xs) { est <- b[1] + b[2] * xs; se <- sqrt(q * (V[1, 1] + 2 * xs * V[1, 2] + xs^2 * V[2, 2]))
  c(est = est, lo = est - tcrit * se, hi = est + tcrit * se) }
xbar <- sum(wt * dat$x) / sum(wt)
tr <- pred(target); at <- pred(xbar)
slope_se <- sqrt(q * V[2, 2]); slope_p <- 2 * pt(-abs(b[2] / slope_se), k - 2)
shift <- b[2] * (target - xbar)
near <- if (abs(tr[["lo"]]) < abs(tr[["hi"]])) tr[["lo"]] else tr[["hi"]]
bias <- if (tr[["lo"]] > 0 || tr[["hi"]] < 0) abs(near) else 0

cat("Transportability check - k =", k, "trials, target modifier =", target, "\n")
cat(R.version.string, "| metafor", as.character(packageVersion("metafor")), "\n")
cat(sprintf("metafor rma(PM): intercept %.6f  slope %.6f  tau2 %.6f\n\n", b[1], b[2], tau2))
TE <- tol_in(S_EFF)                          # effect units
chk("transported effect", page$trans_est, tr[["est"]], TE)
chk("transported 95% CI lower", page$trans_lo, tr[["lo"]], TE)
chk("transported 95% CI upper", page$trans_hi, tr[["hi"]], TE)
chk("trials' (weighted) mean modifier", page$mean_x, xbar, tol_in(S_X))
chk("effect at trials' mean modifier", page$at_est, at[["est"]], TE)
chk("  CI lower", page$at_lo, at[["lo"]], TE)
chk("  CI upper", page$at_hi, at[["hi"]], TE)
chk("transport shift (analysis scale)", page$shift, shift, TE)
chk("effect-modification slope", page$slope, b[2], tol_in(if (S_X > 0) S_EFF / S_X else 1))
chk("slope p-value (t, k-2 df)", page$slope_p, slope_p)
chk("residual tau^2 (Paule-Mandel)", page$tau2, tau2, tol_in(S_EFF^2))
chk("HKSJ q (floored)", page$q, q)
chk("k", page$k, k, 0)
chk("unmeasured-modifier shift to the null", page$bias_to_null, bias, TE)
if (log_scale) {   # the page shows these back-transformed, to 3 decimals
  XT <- function(v) min(5e-4, TOL * max(1, exp(v)))   # relative 1e-6, never looser than half the displayed 3rd decimal
  chk("exp(transported effect)", exp(page$trans_est), exp(tr[["est"]]), XT(tr[["est"]]))
  chk("exp(transported CI lower)", exp(page$trans_lo), exp(tr[["lo"]]), XT(tr[["lo"]]))
  chk("exp(transported CI upper)", exp(page$trans_hi), exp(tr[["hi"]]), XT(tr[["hi"]]))
  chk("transport shift (ratio)", exp(page$shift), exp(shift), XT(shift))
  chk("exp(effect at trials' mean modifier)", exp(page$at_est), exp(at[["est"]]), XT(at[["est"]]))
  chk("exp(  CI lower)", exp(page$at_lo), exp(at[["lo"]]), XT(at[["lo"]]))
  chk("exp(  CI upper)", exp(page$at_hi), exp(at[["hi"]]), XT(at[["hi"]]))
}
cat(if (.bad == 0L) sprintf("MATCH %d/%d\n", .n, .n) else sprintf("MISMATCH %d of %d checks differ\n", .bad, .n))
