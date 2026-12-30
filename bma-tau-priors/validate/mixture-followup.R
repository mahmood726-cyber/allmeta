# Run from the repository root:
# Rscript --vanilla bma-tau-priors/validate/mixture-followup.R
# Synthetic inputs only. Independent adaptive integration on tau itself (not
# the engine's log-tau quadrature). Flat mu prior, equal prior model probabilities.
if (!requireNamespace("jsonlite", quietly = TRUE)) stop("Missing required R package: jsonlite")
cases <- list(
  list(id = "dominant-precision", y = c(0, 0.65, -0.25, 0.30), v = c(0.0004, 0.04, 0.09, 0.025)),
  list(id = "two-study-unequal-precision", y = c(-0.75, 0.55), v = c(0.015, 0.12)),
  list(id = "symmetric-null", y = c(-0.4, 0, 0.4), v = c(0.04, 0.04, 0.04))
)
priors <- list(
  list(name = "halfNormal(0.5)", density = function(t) 2 * stats::dnorm(t, sd = 0.5), upper = Inf),
  list(name = "halfNormal(1.0)", density = function(t) 2 * stats::dnorm(t, sd = 1), upper = Inf),
  list(name = "halfCauchy(0.5)", density = function(t) 2 * stats::dcauchy(t, scale = 0.5), upper = Inf),
  list(name = "halfCauchy(1.0)", density = function(t) 2 * stats::dcauchy(t, scale = 1), upper = Inf),
  # If 1/tau^2 ~ Gamma(shape, rate), the Jacobian is 2/tau^3.
  list(name = "invGamma(0.1, 0.1)", density = function(t) {
    ans <- numeric(length(t)); pos <- t > 0
    ans[pos] <- exp(stats::dgamma(1 / t[pos]^2, shape = 0.1, rate = 0.1, log = TRUE) + log(2) - 3 * log(t[pos]))
    ans
  }, upper = Inf),
  list(name = "uniform(5)", density = function(t) stats::dunif(t, 0, 5), upper = 5)
)
integral <- function(f, upper) {
  z <- stats::integrate(f, lower = 0, upper = upper, rel.tol = 1e-11,
                        abs.tol = 1e-12, subdivisions = 1000L, stop.on.error = TRUE)
  stopifnot(is.finite(z$value), z$message == "OK")
  z$value
}
reference <- function(ds) {
  stopifnot(length(ds$y) == length(ds$v), all(is.finite(ds$y)), all(ds$v > 0))
  conditional <- function(t) {
    variance <- outer(ds$v, t^2, "+")
    precision <- 1 / variance
    total <- colSums(precision)
    mean <- colSums(precision * ds$y) / total
    residual <- outer(ds$y, mean, "-")
    log_likelihood <- -0.5 * colSums(log(2 * pi * variance) + residual^2 / variance) + 0.5 * log(2 * pi / total)
    list(mean = mean, sd = sqrt(1 / total), likelihood = exp(log_likelihood))
  }
  evidence <- vapply(priors, function(p) integral(function(t) conditional(t)$likelihood * p$density(t), p$upper), 0)
  stopifnot(all(is.finite(evidence)), all(evidence > 0))
  weights <- evidence / sum(evidence)
  # Sum the unnormalised model CDF integrals and divide by total evidence.
  # This directly implements equal prior model probabilities, without JS fits.
  cdf <- function(x) sum(vapply(priors, function(p) integral(function(t) {
    cc <- conditional(t)
    cc$likelihood * p$density(t) * stats::pnorm(x, mean = cc$mean, sd = cc$sd)
  }, p$upper), 0)) / sum(evidence)
  quantile <- function(prob) {
    width <- max(1, diff(range(ds$y)), sqrt(max(ds$v)))
    for (attempt in seq_len(30)) {
      interval <- c(min(ds$y) - width, max(ds$y) + width)
      if (cdf(interval[1]) < prob && cdf(interval[2]) > prob) {
        root <- stats::uniroot(function(x) cdf(x) - prob, interval = interval, tol = 1e-11)$root
        stopifnot(abs(cdf(root) - prob) < 1e-9)
        return(root)
      }
      width <- width * 2
    }
    stop("Could not bracket mixture quantile")
  }
  c(ds, list(weights = unname(weights), ci_lo = quantile(0.025), ci_hi = quantile(0.975)))
}
out <- list(
  R = R.version.string,
  packages = list(stats = as.character(utils::packageVersion("stats")), jsonlite = as.character(utils::packageVersion("jsonlite"))),
  method = "Flat mu prior; six proper tau priors; equal prior model probabilities; adaptive integration directly on tau",
  calls = c("stats::integrate(f, lower=0, upper=upper, rel.tol=1e-11, abs.tol=1e-12, subdivisions=1000L, stop.on.error=TRUE)",
            "stats::pnorm(x, mean=cc$mean, sd=cc$sd)",
            "stats::uniroot(function(x) cdf(x)-prob, interval=interval, tol=1e-11)$root"),
  model_names = vapply(priors, function(p) p$name, ""),
  cases = lapply(cases, reference)
)
jsonlite::write_json(out, "bma-tau-priors/validate/mixture-followup.json", auto_unbox = TRUE, pretty = TRUE, digits = NA)
cat("Wrote mixture-followup.json: ", length(cases), " synthetic cases; ", R.version.string, "\n", sep = "")
