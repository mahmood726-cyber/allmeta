# Two-look, two-sided LINEAR non-binding futility; synthetic inputs only.
# Run from any directory: Rscript --vanilla <path>/sequential-ma-linear-futility.R
# Independent scalar conditional-normal integration, not the page's grid recursion.
stopifnot(requireNamespace("jsonlite", quietly = TRUE))
script <- sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE))
stopifnot(length(script) == 1L)
out <- file.path(dirname(normalizePath(script)), "sequential-ma-linear-futility.json")

cases <- list(
  list(id = "early-suppressed", t = c(0.2, 1), z = c(0.1, 0.1)),
  list(id = "half-information", t = c(0.5, 1), z = c(0.1, 0.1)),
  list(id = "late-negative-z", t = c(0.8, 1), z = c(-0.1, -0.1))
)
alpha <- 0.05
beta <- 0.2
theta <- stats::qnorm(1 - alpha / 2) + stats::qnorm(1 - beta)
integral <- function(f, lower, upper) stats::integrate(
  f, lower = lower, upper = upper, subdivisions = 1000L,
  rel.tol = 1e-12, abs.tol = 1e-12, stop.on.error = TRUE)$value
root <- function(f, interval) stats::uniroot(f, interval = interval,
  tol = 1e-12, check.conv = TRUE)$root

reference <- function(cf) {
  t <- cf$t[1]
  rho <- sqrt(t)
  sigma <- sqrt(1 - t)
  b1 <- stats::qnorm(alpha * t / 2, lower.tail = FALSE)
  # Under H0: survive both efficacy bounds at look 1, cross upper bound at look 2.
  efficacy_cross <- function(b2) integral(function(z) stats::dnorm(z) *
    stats::pnorm((b2 - rho * z) / sigma, lower.tail = FALSE), -b1, b1)
  b2 <- root(function(b) efficacy_cross(b) - alpha * (1 - t) / 2, c(0, 8))

  solve_futility <- function(suppress_early) {
    spent1 <- if (suppress_early) 0 else beta * t
    lower1 <- function(R) if (suppress_early) -Inf else
      theta * sqrt(R * t) + stats::qnorm(spent1)
    # Under the design alternative: survive (l1,b1), then cross below b2.
    # Non-binding efficacy is fixed above; futility uses the directional RTSA rule.
    beta_cross <- function(R) integral(function(z) stats::dnorm(z - theta * sqrt(R * t)) *
      stats::pnorm((b2 - rho * z - theta * sqrt(R) * (1 - t)) / sigma), lower1(R), b1)
    R <- root(function(R) beta_cross(R) - (beta - spent1), c(0.5, 2))
    list(R = R, lower = lower1(R), residual = beta_cross(R) - (beta - spent1))
  }
  fit <- solve_futility(FALSE)
  suppressed <- fit$lower < 0
  # Documented two-sided rule: a negative early futility bound spends no beta;
  # re-solve with all beta reserved for the final look, rather than clipping it.
  if (suppressed) fit <- solve_futility(TRUE)
  fut <- list(if (suppressed) NULL else fit$lower, b2)
  stopped <- FALSE
  decisions <- vapply(seq_along(cf$t), function(k) {
    if (stopped) return("after-stop")
    d <- if (abs(cf$z[k]) >= c(b1, b2)[k]) "reject-H0" else
      if (!is.null(fut[[k]]) && abs(cf$z[k]) < fut[[k]]) "futility" else "continue"
    if (d != "continue") stopped <<- TRUE
    d
  }, character(1))
  stopifnot(abs(fit$residual) < 1e-10)
  list(id = cf$id, t = cf$t, z = cf$z, suppressed = suppressed,
    alpha_boundary = c(b1, b2), futility_boundary = fut,
    infoInflation = fit$R, beta_residual = fit$residual,
    decisions = decisions)
}
result <- list(
  provenance = list(R = R.version.string,
    packages = list(stats = as.character(packageVersion("stats")),
                    jsonlite = as.character(packageVersion("jsonlite"))),
    method = "Two-look conditional-normal integration; LINEAR alpha and beta spending; RTSA-style non-binding directional futility with negative early bound suppressed",
    call = "stats::integrate(f, lower, upper, subdivisions=1000L, rel.tol=1e-12, abs.tol=1e-12, stop.on.error=TRUE); stats::uniroot(f, interval, tol=1e-12, check.conv=TRUE)",
    generator = "hub/shared/tests/unit/sequential-ma-linear-futility.R"),
  options = list(alpha = alpha, beta = beta, family = "LINEAR", sided = 2L,
    spendingConvention = "total", futility = TRUE, futilityFamily = "LINEAR"),
  cases = lapply(cases, reference)
)
jsonlite::write_json(result, out, auto_unbox = TRUE, pretty = TRUE, digits = NA, null = "null")
cat("Wrote", length(result$cases), "synthetic cases to", basename(out), "\n")
