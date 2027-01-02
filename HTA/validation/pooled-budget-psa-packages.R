# Run from repository root: Rscript --vanilla HTA/validation/pooled-budget-psa-packages.R
# Read-only validation of the fixture; stdout is also saved as UTF-8 without BOM.
# stats checks distribution moments and quantiles, not the cohort-budget model.
# No specialized health-economics package is claimed as a budget-impact oracle.
suppressPackageStartupMessages(library(jsonlite))
source("hub/shared/tests/unit/hta-pooled-budget-psa-r-validation.R")

validate_quantiles <- function(fixture) {
  for (cs in fixture$cases) {
    pd <- cs$expected$perDraw
    for (key in c("incremental", "worldWithout", "worldWith"))
      pd[[key]] <- do.call(rbind, lapply(pd[[key]], unlist))
    for (key in c("total", "totalDiscounted", "year1")) pd[[key]] <- unlist(pd[[key]])
    check_summary(pd, cs$expected$summary, cs$budget$threshold)
  }
  TRUE
}

run_checks <- function() {
  cat(R.version.string, "\n")
  cat("stats", as.character(packageVersion("stats")), "; jsonlite",
    as.character(packageVersion("jsonlite")), "\n")
  fixture <- fromJSON("hub/shared/tests/unit/hta-pooled-budget-psa-r-validation.json", simplifyVector = FALSE)
  check(validate_quantiles(fixture), "quantile checks failed")
  cat("PASS: stats::quantile(type=7), means, signs, strict exceedance and peak ties: all 16 cases\n")
  tampered <- fixture
  tampered$cases[[1]]$expected$summary$total$q50 <- tampered$cases[[1]]$expected$summary$total$q50 + 100
  caught <- inherits(tryCatch(validate_quantiles(tampered), error = identity), "error")
  check(caught, "negative control was not detected")
  cat("PASS: negative control (one total median +100) returned FAIL as required\n")

  # Exact finite-sample SE of sample variance: Var(s^2) =
  # [mu4 - ((n-3)/(n-1))*sigma^4]/n. Both moments must be within 4 MC SEs.
  n <- 1000000L
  set.seed(492016)
  moment_check <- function(x, mean, variance, excess, label) {
    zmean <- abs(mean(x) - mean) / sqrt(variance / length(x))
    mu4 <- (excess + 3) * variance^2
    sevar <- sqrt((mu4 - (length(x) - 3) / (length(x) - 1) * variance^2) / length(x))
    zvar <- abs(var(x) - variance) / sevar
    check(zmean <= 4 && zvar <= 4, paste(label, "moment check failed"))
    cat(sprintf("PASS: %s n=%d mean error=%.3f MC sigmas; variance error=%.3f MC sigmas\n", label, length(x), zmean, zvar))
  }
  for (pair in list(c(.15, .015), c(.85, .025), c(.2, .05), c(.8, .05))) {
    m <- pair[1]; se <- pair[2]; ab <- beta_parameters(m, se)
    a <- ab[1]; b <- ab[2]
    near(a / (a + b), m, "beta mean parameterization")
    near(a * b / ((a + b)^2 * (a + b + 1)), se^2, "beta variance parameterization")
    excess <- 6 * ((a - b)^2 * (a + b + 1) - a * b * (a + b + 2)) /
      (a * b * (a + b + 2) * (a + b + 3))
    moment_check(beta_draw(n, m, se), m, se^2, excess, sprintf("Beta(mean=%g,se=%g)", m, se))
  }
  for (pair in list(c(6000, 900), c(450, 200), c(1000, 100))) {
    m <- pair[1]; se <- pair[2]; p <- gamma_parameters(m, se)
    near(p[1] * p[2], m, "gamma mean parameterization")
    near(p[1] * p[2]^2, se^2, "gamma variance parameterization")
    moment_check(gamma_draw(n, m, se), m, se^2, 6 / p[1], sprintf("Gamma(mean=%g,se=%g)", m, se))
  }
  # Protect the named scale=2 convention from R's positional rate=2 ambiguity.
  moment_check(rgamma(n, shape = 5 / 2, scale = 2), 5, 10, 12 / 5, "chi-square(df=5)")
  cat("SKIP: dampack/BCEA/voi/hesim as full budget-impact oracles; no equivalent cohort/allocation contract asserted\n")
  cat("PASS: overall package checks (including expected negative-control FAIL)\n")
  TRUE
}

ok <- FALSE
lines <- capture.output({
  ok <- tryCatch(run_checks(), error = function(e) {
    cat("FAIL:", conditionMessage(e), "\n")
    FALSE
  })
})
output <- paste0(paste(lines, collapse = "\n"), "\n")
con <- file("HTA/validation/pooled-budget-psa-packages-output.txt", "wb")
tryCatch(writeBin(charToRaw(enc2utf8(output)), con), finally = close(con))
cat(output)
if (!ok) quit(status = 1)
