# Transportability (effect-modifier standardisation) - independent R check of the allmeta transportability page.
# Generated from the page's CURRENT trials and target. Needs: metafor.
# Model: random-effects meta-regression yi ~ 1 + modifier, Paule-Mandel tau^2 (metafor::rma),
# Knapp-Hartung t_{k-2} intervals with the HKSJ floor q = max(1, RSS/(k-2)) (written out below),
# mean effect predicted at the target modifier value.
TOL <- 1e-6   # absolute; the page displays 3-4 decimals (half a unit = 5e-4 or 5e-5), so this is tighter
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
page <- list(trans_est = -1.73782498245167, trans_lo = -8.118019984118195, trans_hi = 4.642370019214856,
  mean_x = 36.25677978522926, at_est = -8.754922330987561, at_lo = -12.134022317629885, at_hi = -5.375822344345239,
  shift = 7.0170973485358905, slope = -1.3348661414832037, slope_p = 0.01925325687227423, tau2 = 14.642011669090962, q = 1.0000000000000002,
  k = 8, bias_to_null = 0)

.n <- 0L; .bad <- 0L
chk <- function(what, page, r, tol = TOL) {
  d <- abs(page - r)
  ok <- isTRUE(d <= tol)
  .n <<- .n + 1L; if (!ok) .bad <<- .bad + 1L
  cat(sprintf("%-46s page=%-18.12g R=%-18.12g |diff|=%.1e %s\n", what, page, r, d, if (ok) "ok" else "<-- MISMATCH"))
}

k <- nrow(dat)
fit <- rma(yi, sei = sei, mods = ~ x, data = dat, method = "PM", test = "z",
           control = list(tol = 1e-12, maxiter = 1000))
b <- unname(coef(fit)); V <- unname(vcov(fit))   # (X'WX)^-1 at the PM tau^2 (unscaled)
tau2 <- fit$tau2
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
chk("transported effect", page$trans_est, tr[["est"]])
chk("transported 95% CI lower", page$trans_lo, tr[["lo"]])
chk("transported 95% CI upper", page$trans_hi, tr[["hi"]])
chk("trials' (weighted) mean modifier", page$mean_x, xbar)
chk("effect at trials' mean modifier", page$at_est, at[["est"]])
chk("  CI lower", page$at_lo, at[["lo"]])
chk("  CI upper", page$at_hi, at[["hi"]])
chk("transport shift (analysis scale)", page$shift, shift)
chk("effect-modification slope", page$slope, b[2])
chk("slope p-value (t, k-2 df)", page$slope_p, slope_p)
chk("residual tau^2 (Paule-Mandel)", page$tau2, tau2)
chk("HKSJ q (floored)", page$q, q)
chk("k", page$k, k, 0)
chk("unmeasured-modifier shift to the null", page$bias_to_null, bias)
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
