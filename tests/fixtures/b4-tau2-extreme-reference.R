# [B4] reference for hub/shared/tests/unit/b4-tau2-extreme.test.mjs (KNOWN_BUGS row B4:
# a Paule-Mandel tau^2 root search that stops at a 2^30 ceiling and reports the ceiling as tau^2).
#
# Two inputs, each fitted as a single-covariate meta-regression yi ~ 1 + x and as an intercept-only model:
#   extreme  - tau^2 near 5.9e9, i.e. more than five times 2^30 = 1073741824;
#   moderate - a control on an ordinary scale, with unequal vi so that REML and PM differ.
# For a two-treatment network with one contrast per study, netmetareg's consistency model is this same
# meta-regression (trtB - trtA effect at the covariate), so the REML value is the reference for
# shared/nma-meta-regression.js and the PM value is the reference for shared/transportability-v1.js.
#
# digits = I(17): 17 significant digits, so the JSON round-trips the doubles (digits = NA gives 15).
# Run from the repository root:  Rscript tests/fixtures/b4-tau2-extreme-reference.R
suppressMessages({ library(metafor); library(jsonlite) })

inputs <- list(
  extreme = list(
    x  = 1:8,
    yi = 60000 * c(0.3, -1.1, 0.8, 1.9, -0.4, 1.2, -1.6, 0.7) + 1000 * (1:8),
    vi = rep(1e4, 8)
  ),
  moderate = list(
    x  = 1:8,
    yi = 0.6 * c(0.3, -1.1, 0.8, 1.9, -0.4, 1.2, -1.6, 0.7) + 0.01 * (1:8),
    vi = c(0.04, 0.09, 0.0625, 0.1225, 0.05, 0.0729, 0.0841, 0.0361)
  )
)

# metafor defaults stop early: REML Fisher scoring at threshold 1e-5 and the PM root search (uniroot) at
# tol = .Machine$double.eps^0.25 (about 1.2e-4), which leave tau^2 off by about 5e-8 and 2e-6 relative on the
# moderate input. Tightened so the reference is accurate to the 1e-9 the test asserts.
ctl <- list(threshold = 1e-14, tol = 1e-14, maxiter = 10000)
ref <- lapply(inputs, function(d) {
  reml <- rma(d$yi, d$vi, mods = ~ d$x, method = "REML", control = ctl)
  pm   <- rma(d$yi, d$vi, mods = ~ d$x, method = "PM", control = ctl)
  # Intercept-only random-effects model, the reference for shared/ma-core.js tau2PM / tau2REML (the
  # dose-response page's tau^2 panel, B4 section 3.9).
  reml0 <- rma(d$yi, d$vi, method = "REML", control = ctl)
  pm0   <- rma(d$yi, d$vi, method = "PM", control = ctl)
  list(x = d$x, yi = d$yi, vi = d$vi,
       tau2_REML = reml$tau2, tau2_PM = pm$tau2,
       tau2_REML_intercept = reml0$tau2, tau2_PM_intercept = pm0$tau2)
})
ref$versions <- list(R = paste(R.version$major, R.version$minor, sep = "."),
                     metafor = as.character(packageVersion("metafor")),
                     jsonlite = as.character(packageVersion("jsonlite")))
ref$two_pow_30 <- 2^30

out <- "tests/fixtures/b4-tau2-extreme-reference.json"
writeLines(toJSON(ref, digits = I(17), auto_unbox = TRUE, pretty = TRUE), out)
cat("wrote", out, "\n")
for (nm in c("extreme", "moderate"))
  cat(nm, ": REML", format(ref[[nm]]$tau2_REML, digits = 17), " PM", format(ref[[nm]]$tau2_PM, digits = 17),
      " | intercept-only REML", format(ref[[nm]]$tau2_REML_intercept, digits = 17),
      " PM", format(ref[[nm]]$tau2_PM_intercept, digits = 17), "\n")
