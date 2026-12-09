# Reference values for the prediction-interval audit (docs/pi-audit).
# Usage: Rscript --vanilla oracle.R <out.json>
# For each fixture and tau2 estimator (DL, REML, PM) it records the metafor fit and
# three candidate 95% prediction intervals built from the SAME mu, se(mu), tau2:
#   pi_t1  mu +/- qt(.975, k-1) * sqrt(tau2 + se^2)   (Cochrane Handbook v6.5; the audit's target)
#   pi_z   mu +/- qnorm(.975)   * sqrt(tau2 + se^2)   (what a default test="z" rma predict() returns)
#   pi_t2  mu +/- qt(.975, k-2) * sqrt(tau2 + se^2)   (IntHout 2016; superseded)
# pi_t1 is also checked against predict(rma(..., test="t")) where se is the plain z-test se
# (metafor's test="t" keeps the unadjusted se and uses t_{k-1}).
suppressPackageStartupMessages({ library(metafor); library(metadat) })
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args)) args[1] else "reference.json"

fixtures <- list(
  F1_k1 = list(yi = c(0.30), vi = c(0.04)),
  F2_k2 = list(yi = c(0.10, 0.62), vi = c(0.040, 0.055)),
  F3_k10_het = list(yi = c(-0.20, 0.05, 0.31, 0.48, 0.12, 0.75, -0.05, 0.40, 0.22, 0.90),
                    vi = c(0.030, 0.045, 0.020, 0.060, 0.025, 0.080, 0.035, 0.050, 0.040, 0.070)),
  F4_k10_hom = list(yi = c(0.20, 0.22, 0.18, 0.25, 0.21, 0.19, 0.23, 0.20, 0.24, 0.17),
                    vi = c(0.040, 0.050, 0.030, 0.060, 0.045, 0.035, 0.050, 0.040, 0.055, 0.030))
)
bcg <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
fixtures$F5_bcg_k13 <- list(yi = as.numeric(bcg$yi), vi = as.numeric(bcg$vi))

num <- function(x) if (is.null(x) || length(x) == 0 || !is.finite(x)) NA else unname(as.numeric(x))
res <- list()
for (nm in names(fixtures)) {
  f <- fixtures[[nm]]; k <- length(f$yi)
  entry <- list(k = k, yi = f$yi, vi = f$vi, fits = list())
  if (k >= 2) {
    for (m in c("DL", "REML", "PM")) {
      ctl <- list(threshold = 1e-12, maxiter = 10000, tol = 1e-12)  # tight convergence (defaults stop near 1e-5)
      fit <- rma(yi = f$yi, vi = f$vi, method = m, test = "z", control = ctl)
      mu <- num(fit$beta[1]); se <- num(fit$se); t2 <- num(fit$tau2)
      sp <- sqrt(t2 + se^2)
      fitk <- rma(yi = f$yi, vi = f$vi, method = m, test = "t", control = ctl)
      pk <- predict(fitk)
      pz <- predict(fit)
      entry$fits[[m]] <- list(
        mu = mu, se = se, tau2 = t2, ci_lb = num(fit$ci.lb), ci_ub = num(fit$ci.ub),
        pi_t1_lb = mu - qt(.975, k - 1) * sp, pi_t1_ub = mu + qt(.975, k - 1) * sp,
        pi_z_lb = mu - qnorm(.975) * sp, pi_z_ub = mu + qnorm(.975) * sp,
        pi_t2_lb = if (k >= 3) mu - qt(.975, k - 2) * sp else NA,
        pi_t2_ub = if (k >= 3) mu + qt(.975, k - 2) * sp else NA,
        predict_test_t_pi_lb = num(pk$pi.lb), predict_test_t_pi_ub = num(pk$pi.ub),
        predict_test_z_pi_lb = num(pz$pi.lb), predict_test_z_pi_ub = num(pz$pi.ub))
    }
  }
  res[[nm]] <- entry
}
quant <- list(qnorm975 = qnorm(.975))
# 1:20 since amendment A6 (trim-and-fill fits with k + k0 > 13 studies); 1:12 at the pre-registration run
for (df in 1:20) quant[[paste0("qt975_df", df)]] <- qt(.975, df)
meta <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
             metadat = as.character(packageVersion("metadat")),
             generated = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"))
jsonlite::write_json(list(meta = meta, quantiles = quant, fixtures = res), out,
                     auto_unbox = TRUE, digits = NA, na = "null", pretty = TRUE)
cat("wrote", out, "\n")
