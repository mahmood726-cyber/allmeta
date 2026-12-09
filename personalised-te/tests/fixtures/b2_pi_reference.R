# B2 (D6) reference: prediction interval for a NEW (unobserved) subgroup on the personalised-te page.
# R 4.6.0, metafor 5.2.1. Run from the repo root:
#   Rscript --vanilla personalised-te/tests/fixtures/b2_pi_reference.R
# writes personalised-te/tests/fixtures/b2_pi_reference.json
#
# Model (as the page): stage 2 = Paule-Mandel RE pool within each subgroup; stage 3 = Paule-Mandel RE model on the
# subgroup pools (yi = pool estimate, vi = pool SE^2). A new subgroup's true effect ~ N(mu, sigma2_between), so its
# prediction interval is mu +/- q * sqrt(sigma2_between + SE(mu)^2).
#
# Quantile convention. metafor's predict() uses the quantile of the FIT: a default rma() is test = "z", so its
# pi.lb/pi.ub use qnorm(0.975) (this reproduces the P69 validation's metafor reference -0.862, -0.126 on the default
# example). The page uses t with k - 1 degrees of freedom, k = number of subgroups (Cochrane Handbook v6.5.1, 10.10.4.3),
# which metafor gives for a fit with test = "t" (t quantile, SE(mu) NOT Knapp-Hartung adjusted). Both are recorded;
# the page is tested against "pi_t". Higgins, Thompson & Spiegelhalter 2009 / Riley 2011 use t_{k-2}
# (predtype = "Riley"); not used.
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
ctl <- list(tol = 1e-15, maxiter = 10000)

one <- function(id, d) {
  g <- unique(d$subgroup)
  pools <- t(sapply(g, function(s) { x <- d[d$subgroup == s, ]
    f <- rma.uni(x$yi, x$vi, method = "PM", control = ctl); c(f$b[1], f$se) }))
  f_z <- rma.uni(pools[, 1], pools[, 2]^2, method = "PM", test = "z", control = ctl)
  f_t <- rma.uni(pools[, 1], pools[, 2]^2, method = "PM", test = "t", control = ctl)
  pz <- predict(f_z); pt <- predict(f_t); k <- length(g)
  # hand check of both against the formula
  sp <- sqrt(f_z$tau2 + f_z$se^2)
  stopifnot(abs(pz$pi.lb - (f_z$b[1] - qnorm(0.975) * sp)) < 1e-12, abs(pt$pi.ub - (f_z$b[1] + qt(0.975, k - 1) * sp)) < 1e-12,
            abs(f_t$se - f_z$se) < 1e-15)
  list(id = id, k_subgroups = k, mu = f_z$b[1], se_mu = f_z$se, sigma2_between = f_z$tau2,
       ci = c(f_z$ci.lb, f_z$ci.ub), se_pred = sp, q_t = qt(0.975, k - 1), q_z = qnorm(0.975),
       pi_z = c(pz$pi.lb, pz$pi.ub), pi_t = c(pt$pi.lb, pt$pi.ub))
}

page_default <- data.frame(
  study = c("S1", "S2", "S3", "S4", "S1", "S2", "S3", "S4", "S1", "S2"),
  subgroup = c(rep("young", 4), rep("old", 4), "biomarker+", "biomarker+"),
  yi = c(-0.30, -0.25, -0.40, -0.28, -0.55, -0.50, -0.60, -0.48, -0.65, -0.70),
  vi = c(0.020, 0.025, 0.018, 0.022, 0.022, 0.025, 0.020, 0.024, 0.030, 0.028))
# shared/canonical-datasets.js SUBGROUP_DEMO (13 rows, 5 trials, 4 subgroups)
hero <- data.frame(
  study = c("S1", "S1", "S1", "S2", "S2", "S3", "S3", "S3", "S4", "S4", "S5", "S5", "S5"),
  subgroup = c("young/bm-", "old/bm-", "young/bm+", "young/bm-", "old/bm-", "young/bm-", "old/bm-", "young/bm+",
               "young/bm-", "old/bm+", "young/bm-", "old/bm-", "young/bm+"),
  yi = c(-0.30, -0.45, -0.55, -0.28, -0.50, -0.34, -0.48, -0.62, -0.26, -0.78, -0.31, -0.47, -0.58),
  vi = c(0.020, 0.030, 0.025, 0.018, 0.025, 0.022, 0.028, 0.030, 0.020, 0.090, 0.018, 0.027, 0.028))
two <- page_default[page_default$subgroup != "biomarker+", ]   # k = 2 subgroups: t_1 = 12.706

out <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
            control = "rma.uni(method='PM', control=list(tol=1e-15, maxiter=10000))",
            fits = list(page_default = one("page_default", page_default), hero = one("hero", hero), two_subgroups = one("two_subgroups", two)))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE), "personalised-te/tests/fixtures/b2_pi_reference.json")
for (f in out$fits) cat(sprintf("%-14s k=%d mu=%.6f se=%.6f sigma2=%.7f  CI %.3f,%.3f  PI_z %.3f,%.3f  PI_t %.3f,%.3f\n",
  f$id, f$k_subgroups, f$mu, f$se_mu, f$sigma2_between, f$ci[1], f$ci[2], f$pi_z[1], f$pi_z[2], f$pi_t[1], f$pi_t[2]))
