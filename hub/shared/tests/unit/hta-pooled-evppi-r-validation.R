# Independent one-parameter EVPPI reference. Run from the repository root:
# Rscript hub/shared/tests/unit/hta-pooled-evppi-r-validation.R
# Sourcing defines functions only; no model code is read.
# Disclosure: seeds, sample sizes, formulas and tuning choices are static test
# design. Draws, knots, fitted values and all reported estimates are computed.

validate_draws <- function(theta, y) {
  if (!is.numeric(theta) || !is.numeric(y) || length(theta) != length(y) ||
      length(y) < 2L || any(!is.finite(theta)) || any(!is.finite(y)))
    stop("Expected equal-length finite numeric theta and y vectors")
  if (length(unique(theta)) < 2L) stop("Constant theta: both references refuse")
}

evpi_reference <- function(y) {
  if (!is.numeric(y) || !length(y) || any(!is.finite(y))) stop("Invalid y")
  mean(pmax(y, 0)) - max(mean(y), 0)
}

spline_knots <- function(theta, df) {
  if (length(df) != 1L || !is.finite(df) || df < 2 || df != as.integer(df))
    stop("df must be an integer >= 2")
  knots <- as.numeric(quantile(theta, (0:df) / df, type = 7, names = FALSE))
  if (any(diff(knots) <= 0)) stop("Quantile knots must be distinct")
  knots
}

# Harrell restricted cubic spline: intercept, x, then K-2 truncated-power
# contrasts. Affine normalization to [0,1] improves conditioning without
# changing the spline span. The two terminal knots remove quadratic/cubic
# curvature beyond the right boundary; all cubic terms vanish on the left.
rcs_basis <- function(theta, knots) {
  width <- tail(knots, 1) - knots[1]
  x <- (theta - knots[1]) / width
  t <- (knots - knots[1]) / width
  k <- length(t)
  cube <- function(z) pmax(z, 0)^3
  h <- vapply(seq_len(k - 2L), function(j) {
    cube(x - t[j]) - cube(x - t[k - 1L]) *
      (t[k] - t[j]) / (t[k] - t[k - 1L]) +
      cube(x - t[k]) * (t[k - 1L] - t[j]) / (t[k] - t[k - 1L])
  }, numeric(length(x)))
  cbind(1, x, h)
}

regression_reference <- function(theta, y, df = 5L, basis = "ns") {
  validate_draws(theta, y)
  knots <- spline_knots(theta, df)
  if (basis == "ns") {
    design <- cbind(1, splines::ns(theta, knots = knots[-c(1, length(knots))],
                                 Boundary.knots = knots[c(1, length(knots))]))
  } else if (basis == "rcs") {
    design <- rcs_basis(theta, knots)
  } else stop("Unknown basis")
  fit <- lm.fit(design, y)
  if (fit$rank != ncol(design)) stop("Rank-deficient spline design")
  f <- as.numeric(fit$fitted.values)
  list(value = mean(pmax(f, 0)) - max(mean(f), 0), fitted = f)
}

block_reference <- function(theta, y, blocks = 50L) {
  validate_draws(theta, y)
  n <- length(y)
  if (length(blocks) != 1L || !is.finite(blocks) || blocks < 1 ||
      blocks != as.integer(blocks) || n %% blocks != 0)
    stop("blocks must be a positive integer dividing n")
  # Original row index is an explicit tie breaker, independent of sort defaults.
  sorted <- y[order(theta, seq_along(theta), method = "radix")]
  means <- colMeans(matrix(sorted, nrow = n / blocks, ncol = blocks))
  mean(pmax(means, 0)) - max(mean(y), 0)
}

relative_close <- function(actual, expected, tolerance = 1e-8) {
  length(actual) == length(expected) && all(is.finite(c(actual, expected))) &&
    max(abs(actual - expected)) <= tolerance * max(1, abs(expected))
}

make_fixture_cases <- function() {
  set.seed(20270101)
  cases <- list()
  sizes <- c(400L, 1000L, 2000L, 5000L)
  dfs <- c(3L, 4L, 5L, 6L, 8L)
  for (j in seq_len(12L)) {
    n <- sizes[(j - 1L) %% 4L + 1L]
    skew <- j %% 2L == 0L
    theta <- if (skew) rlnorm(n, 0, 0.55) - exp(0.55^2 / 2) else rnorm(n)
    shape <- c("linear", "curved", "threshold", "independent")[(j - 1L) %/% 3L + 1L]
    signal <- switch(shape, linear = 0.12 + 0.22 * theta,
                     curved = -0.12 + 0.12 * theta + 0.18 * theta^2,
                     threshold = -0.15 + 0.40 * (theta > 0.15),
                     independent = rep(0.08, n))
    cases[[length(cases) + 1L]] <- list(
      name = paste(shape, if (skew) "skewed" else "normal", n, sep = "_"),
      df = dfs[(j - 1L) %% 5L + 1L], blocks = c(20L, 40L, 50L)[(j - 1L) %% 3L + 1L],
      wtp = c(0, 20000, 30000, 100000), theta = theta,
      dC = 1600 + rnorm(n, 0, 2500), dQ = signal + rnorm(n, 0, 0.06))
  }
  add <- function(name, theta, dC, dQ, df = 5L, blocks = 20L) {
    list(name = name, df = df, blocks = blocks, wtp = c(0, 20000, 30000, 100000),
         theta = theta, dC = dC, dQ = dQ)
  }
  cases[[13L]] <- add("always_treat_exact_zero", rnorm(400), rep(-128, 400), rep(0.0625, 400))
  theta <- rnorm(1000)
  theta <- theta - mean(theta)
  noise <- rnorm(1000)
  cases[[14L]] <- add("coin_flip_centered", theta, 1000 * (noise - mean(noise)),
                     0.2 * theta, df = 4L, blocks = 40L)
  theta <- sample(rep(seq(-2, 2, length.out = 25), each = 16))
  cases[[15L]] <- add("ties_stable_order", theta, rnorm(400, 1500, 2500),
                     0.1 + 0.2 * theta + rnorm(400, 0, 0.03), df = 8L)
  cases[[16L]] <- add("constant_theta_refused", rep(1, 400), rnorm(400), rnorm(400))
  cases
}

generate_fixture <- function() {
  passed <- 0L
  check <- function(ok, label) {
    if (!isTRUE(ok)) stop(paste("FAIL", label))
    passed <<- passed + 1L
  }
  refuses <- function(expr) inherits(tryCatch(force(expr), error = identity), "error")
  cases <- make_fixture_cases()
  for (j in seq_along(cases)) {
    z <- cases[[j]]
    if (length(unique(z$theta)) == 1L) {
      check(refuses(regression_reference(z$theta, z$dQ, z$df)), "constant regression")
      check(refuses(block_reference(z$theta, z$dQ, z$blocks)), "constant block")
      cases[[j]]$expected <- list(refuse = TRUE)
      next
    }
    values <- lapply(z$wtp, function(w) {
      y <- w * z$dQ - z$dC
      a <- regression_reference(z$theta, y, z$df)
      b <- regression_reference(z$theta, y, z$df, "rcs")
      check(relative_close(a$fitted, b$fitted), paste(z$name, w, "ns vs RCS"))
      default <- lm(y ~ splines::ns(z$theta, df = z$df))$fitted.values
      check(relative_close(a$fitted, default), "ns default span")
      check(relative_close(mean(a$fitted), mean(y), 1e-10), "OLS intercept mean")
      check(a$value >= -1e-12, "regression nonnegative without clipping")
      so <- block_reference(z$theta, y, z$blocks)
      ep <- evpi_reference(y)
      if (z$name == "always_treat_exact_zero")
        check(all(c(ep, a$value, so) == 0), "exact zero for constant positive y")
      list(evpi = ep, reg = a$value, so = so, fitted = a$fitted)
    })
    first <- which(z$wtp > 0)[1]
    cases[[j]]$expected <- list(
      evpi = vapply(values, `[[`, numeric(1), "evpi"),
      evppiReg = vapply(values, `[[`, numeric(1), "reg"),
      evppiSo = vapply(values, `[[`, numeric(1), "so"),
      fitted = list(values[[first]]$fitted))
  }
  check(refuses(block_reference(1:10, 1:10, 3)), "non-divisible blocks")
  check(refuses(regression_reference(c(1, NA, 3), 1:3)), "nonfinite input")
  check(refuses(block_reference(1:3, 1:2, 1)), "length mismatch")
  check(refuses(regression_reference(rep(0:1, each = 20), 1:40, 5)), "repeated knots")
  # All ties cross the block boundary: reversing tied rows changes the result.
  check(block_reference(c(0, 0, 0, 1), c(8, 4, -8, -4), 2) == 3, "stable ties")
  check(block_reference(c(0, 0, 0, 1), c(-8, 4, 8, -4), 2) == 1, "stable ties reversed")
  path <- "hub/shared/tests/unit/hta-pooled-evppi-r-validation.json"
  jsonlite::write_json(list(R = R.version.string, cases = cases), path,
                       auto_unbox = TRUE, digits = I(15), pretty = FALSE)
  check(file.info(path)$size < 4 * 1024^2, "fixture under 4 MiB")
  saved <- jsonlite::fromJSON(path, simplifyVector = FALSE)
  check(length(saved$cases) == 16L, "JSON round trip cases")
  cat(sprintf("Fixture: %d cases, %d bytes; PASS %d FAIL 0 SKIP 0\n",
              length(cases), file.info(path)$size, passed))
  invisible(cases)
}

if (sys.nframe() == 0L) generate_fixture()
