# B7: continuous-outcome sample size with unequal allocation, from first principles in base R.
# For each case, n_C (control arm) is the smallest real n for which the two-sample normal-approximation
# test of a mean difference MD (common SD) with n_E = ratio * n_C has the target power:
#   power(n_C) = pnorm(MD / (SD * sqrt(1/n_C + 1/(ratio * n_C))) - qnorm(1 - alpha/2))
# solved with uniroot (no closed form used). The page reports N per arm = ceiling(n_C), total = ceiling(2 n_C) at ratio 1,
# and otherwise the sum of two whole arms, ceiling(n_C) + ceiling(ratio * ceiling(n_C)).
# Rscript --vanilla powerma/tests/fixtures/b7_continuous_ratio.R  (from the repo root)
pw <- function(nc, o) pnorm(o$md / (o$sd * sqrt(1 / nc + 1 / (o$ratio * nc))) - qnorm(1 - o$alpha / 2))
cases <- list(
  list(id = "r1",   alpha = 0.05, power = 0.80, ratio = 1,   md = 0.5, sd = 1),
  list(id = "r2",   alpha = 0.05, power = 0.80, ratio = 2,   md = 0.5, sd = 1),
  list(id = "r0.5", alpha = 0.05, power = 0.80, ratio = 0.5, md = 0.5, sd = 1),
  list(id = "r3",   alpha = 0.01, power = 0.90, ratio = 3,   md = 5,   sd = 12),
  list(id = "r0.25",alpha = 0.05, power = 0.90, ratio = 0.25,md = 2,   sd = 5))
out <- lapply(cases, function(o) {
  nc <- uniroot(function(n) pw(n, o) - o$power, c(1e-3, 1e7), tol = 1e-12)$root
  c(o, list(nPerArmRaw = nc, totalNRaw = nc * (1 + o$ratio), nPerArm = ceiling(nc), totalN = if (o$ratio == 1) ceiling(2 * nc) else ceiling(nc) + ceiling(o$ratio * ceiling(nc) - 1e-9)))
})
writeLines(jsonlite::toJSON(list(R = R.version.string, cases = out), auto_unbox = TRUE, digits = NA, pretty = TRUE),
           "powerma/tests/fixtures/b7_continuous_ratio.json")
