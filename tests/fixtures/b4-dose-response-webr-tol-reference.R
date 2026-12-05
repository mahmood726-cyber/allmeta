# [B4] nma-dose-response-app "WebR: Verify with R metafor" card: the R side of the comparison it draws.
# metafor::rma(yi, sei = se, method = "DL") for one treatment's studies, with the effects and SEs in the original
# unit and x1e-5 (a small outcome unit). The card compares these to the page's DLEstimator; the comparison
# tolerance must be relative to each quantity's own unit, or at x1e-5 every page value (tau2 ~ 1e-11) passes.
# Run: Rscript --vanilla tests/fixtures/b4-dose-response-webr-tol-reference.R
suppressPackageStartupMessages(library(metafor))
yi <- c(0.42, 0.91, 0.18, 0.66, 1.25)
se <- c(0.21, 0.30, 0.17, 0.25, 0.33)
num <- function(z) sprintf("%.17g", z)
cases <- lapply(c(1, 1e-5), function(s) {
  f <- rma(yi * s, sei = se * s, method = "DL")
  list(s = s, effect = f$beta[1], se = f$se, tau2 = f$tau2, I2 = f$I2, Q = f$QE, Qp = f$QEp, ci_lb = f$ci.lb, ci_ub = f$ci.ub)
})
for (cs in cases) cat(sprintf("s = %g: effect %.12g se %.12g tau2 %.12g I2 %.10g Q %.10g ci [%.12g, %.12g]\n",
  cs$s, cs$effect, cs$se, cs$tau2, cs$I2, cs$Q, cs$ci_lb, cs$ci_ub))
json <- paste0('{\n  "generator": "tests/fixtures/b4-dose-response-webr-tol-reference.R",\n  "R": "', R.version.string,
  '",\n  "metafor": "', as.character(packageVersion("metafor")), '",\n',
  '  "yi": [', paste(num(yi), collapse = ", "), '],\n  "se": [', paste(num(se), collapse = ", "), '],\n',
  '  "cases": [\n', paste(sapply(cases, function(cs) paste0('    {"s": ', num(cs$s), ', "effect": ', num(cs$effect),
  ', "se": ', num(cs$se), ', "tau2": ', num(cs$tau2), ', "I2": ', num(cs$I2), ', "Q": ', num(cs$Q), ', "Qp": ', num(cs$Qp),
  ', "ci_lb": ', num(cs$ci_lb), ', "ci_ub": ', num(cs$ci_ub), '}')), collapse = ",\n"), '\n  ]\n}\n')
writeLines(json, "tests/fixtures/b4-dose-response-webr-tol-reference.json")
