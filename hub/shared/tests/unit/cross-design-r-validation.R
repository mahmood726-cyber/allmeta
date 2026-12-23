# cross-design vs R: reference for shared/cross-design.js (naive pool, power prior, design-bias RE).
# Self-contained. Needs metafor (run with 4.8-0, R 4.5.1). Prints the JSON fixture cross-design-r-validation.json:
#   Rscript cross-design-r-validation.R > cross-design-r-validation.json
#
# What each method is checked against
#   naive       metafor::rma(yi, vi, method = "DL"); prediction interval mu +/- qt(.975, k-1) sqrt(tau2 + se^2)
#               (predict() of the same fit with test = "t").
#   powerPrior  tau2: metafor::rma(method = "GENQ", weights = a / vi), a = alpha for observational rows, 1 for RCTs.
#               mu, SE: posterior mean and SD of mu under the power-prior likelihood
#               prod_i N(y_i | mu, v_i + tau2)^a_i with a flat prior on mu (Ibrahim & Chen 2000), by numerical
#               integration (independent of the closed form the page uses), cross-checked here against lm().
#   designBias  the page's stated model y = mu + delta * obs + e, Var = v + tau2 (RCT), v + tau2 + biasVar (obs):
#               tau2, mu, SE: rma(RCTs, method = "DL");
#               biasVar: rma(y_obs, v_obs + tau2, method = "DL")$tau2 (moment estimator on the obs studies);
#               deltaObs, deltaSE: rma(yi, v + tau2 + biasVar * obs, mods = ~ obs, method = "FE").
suppressMessages(library(metafor))
set.seed(20261215)
num <- function(x) { if (is.null(x) || length(x) == 0 || is.na(x)) "null" else format(x, digits = 17) }
arr <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")

gen <- function(id) {
  kr <- sample(c(0, 1, 2, 3, 4, 6, 9), 1, prob = c(.06, .1, .15, .2, .2, .19, .1))
  ko <- sample(c(0, 1, 2, 3, 5, 8), 1, prob = c(.08, .12, .2, .2, .25, .15))
  if (kr + ko == 0) kr <- 3
  scale <- 10^sample(c(-6, -3, -1, 0, 0, 0, 1, 3, 6), 1)
  tau <- sample(c(0, 0, 0.05, 0.2, 0.6), 1)
  bias <- sample(c(0, 0.1, -0.3, 1), 1)
  sdb <- sample(c(0, 0, 0.1, 0.5), 1)
  v <- runif(kr + ko, 0.005, 0.2) * sample(c(1, 1, 1, 25), kr + ko, replace = TRUE)
  obs <- c(rep(0, kr), rep(1, ko))
  y <- -0.3 + obs * (bias + rnorm(kr + ko, 0, sdb)) + rnorm(kr + ko, 0, tau) + rnorm(kr + ko, 0, sqrt(v))
  if (id %% 23 == 0 && kr + ko > 1) y[] <- y[1]          # identical effects: Q = 0
  if (id %% 29 == 0) v[] <- v[1]                          # equal variances
  list(y = signif(y * scale, 12), v = signif(v * scale^2, 12), obs = obs,
       alpha = sample(c(0, 0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.999, 1), 1))
}

ref <- function(cs) {
  y <- cs$y; v <- cs$v; obs <- cs$obs; k <- length(y); a <- ifelse(obs == 1, cs$alpha, 1)
  out <- list()
  # naive
  f <- rma(y, v, method = "DL", test = "t")
  fz <- rma(y, v, method = "DL")
  pi <- if (k >= 2) predict(f) else NULL
  out$naive <- c(mu = fz$beta[1], se = fz$se, lo = fz$ci.lb, hi = fz$ci.ub, tau2 = fz$tau2,
                 pi_lo = if (k >= 2) pi$pi.lb else NA, pi_hi = if (k >= 2) pi$pi.ub else NA)
  # power prior
  keep <- a > 0
  if (any(keep)) {
    yk <- y[keep]; vk <- v[keep]; ak <- a[keep]
    t2 <- if (length(yk) < 2) 0 else rma(yk, vk, method = "GENQ", weights = ak / vk)$tau2
    s <- sqrt(vk + t2); m0 <- sum(ak * yk / s^2) / sum(ak / s^2); s0 <- 1 / sqrt(sum(ak / s^2))
    # posterior by quadrature on the standardised scale u = (mu - m0) / s0
    lp <- function(u) vapply(u, function(uu) sum(ak * (dnorm(yk, m0 + s0 * uu, s, log = TRUE) - dnorm(yk, m0, s, log = TRUE))), 0)
    Z  <- integrate(function(u) exp(lp(u)), -40, 40, rel.tol = 1e-13, subdivisions = 2000L)$value
    m1 <- integrate(function(u) u * exp(lp(u)), -40, 40, rel.tol = 1e-13, subdivisions = 2000L)$value / Z
    m2 <- integrate(function(u) u^2 * exp(lp(u)), -40, 40, rel.tol = 1e-13, subdivisions = 2000L)$value / Z
    mu <- m0 + s0 * m1; se <- s0 * sqrt(m2 - m1^2)
    lmfit <- lm(yk ~ 1, weights = ak / s^2)
    stopifnot(abs(coef(lmfit)[1] - mu) <= 1e-7 * (abs(mu) + s0), abs(se - s0) <= 1e-6 * s0)
    out$power <- c(mu = mu, se = se, tau2 = t2)
  } else out$power <- c(mu = NA, se = NA, tau2 = 0)
  # design bias
  if (sum(obs == 0) > 0) {
    fr <- rma(y[obs == 0], v[obs == 0], method = "DL")
    d <- c(mu = fr$beta[1], se = fr$se, tau2 = fr$tau2, biasVar = 0, delta = NA, deltaSE = NA)
    if (sum(obs == 1) > 0) {
      bv <- rma(y[obs == 1], v[obs == 1] + fr$tau2, method = "DL")$tau2
      fm <- rma(y, v + fr$tau2 + bv * obs, mods = ~ obs, method = "FE")
      stopifnot(abs(fm$beta[1] - fr$beta[1]) <= 1e-8 * (abs(fr$beta[1]) + fr$se))
      d[c("biasVar", "delta", "deltaSE")] <- c(bv, fm$beta[2], fm$se[2])
    }
    out$design <- d
  } else out$design <- c(mu = NA, se = NA, tau2 = NA, biasVar = NA, delta = NA, deltaSE = NA)
  out
}

obj <- function(x) paste0("{", paste0('"', names(x), '":', vapply(x, num, ""), collapse = ","), "}")
N <- 400
rows <- character(0)
for (id in seq_len(N)) {
  cs <- gen(id); r <- ref(cs)
  rows <- c(rows, paste0('{"id":', id, ',"y":', arr(cs$y), ',"v":', arr(cs$v), ',"obs":', arr(cs$obs), ',"alpha":', num(cs$alpha),
                         ',"naive":', obj(r$naive), ',"power":', obj(r$power), ',"design":', obj(r$design), "}"))
}
cat('{"r":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","cases":[\n', paste(rows, collapse = ",\n"), "\n]}\n", sep = "")
