# cross-network-r-validation.R -- R reference for shared/cross-network-synthesis.js.
#
# There is no R package for this estimator (a moment-based design-offset model per contrast: RCT anchor, a bias
# offset and a between-study bias variance for the IPD and the observational stream). The reference is therefore an
# INDEPENDENT R implementation of the model the page states, built from metafor pieces:
#   anchor      rma(yi, vi, method = "DL") on the RCT rows                       -> mu, se, tau2
#   offset      rma(yi - mu, vi + tau2, method = "FE") on a stream's rows        -> delta
#   bias var    rma(yi - mu, vi + tau2, method = "DL") on a stream's rows        -> sigma2
#   synthesis   inverse-variance pool of the RCT rows and the offset-corrected rows of every stream with >= 2 rows;
#               its variance is a' Var(y) a, where the coefficient vector a is obtained by applying the (linear)
#               estimator to each unit vector with tau2 and sigma2 held at their estimates (no closed form used)
#   GLS check   rma(y, v + tau2, mods = ~ design, method = "FE") intercept: equals the synthesis when every
#               sigma2 is 0 (and always equals the anchor)
#   PI          mu +/- qt(.975, k-1) sqrt(tau2 + se^2) for the anchor (k >= 2)
#   no RCT      rma(yi, vi, method = "DL") on all rows
# Output: one JSON object on stdout.   Rscript cross-network-r-validation.R > cross-network-r-validation.json
suppressMessages(library(metafor))
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")

stream <- function(y, v, mu, tau2) {
  if (!length(y)) return(list(delta = 0, sigma2 = 0, k = 0))
  r <- y - mu; ve <- v + tau2
  delta <- c(rma(r, ve, method = "FE")$beta)
  sigma2 <- if (length(y) >= 2) rma(r, ve, method = "DL")$tau2 else 0
  list(delta = delta, sigma2 = sigma2, k = length(y))
}
synth <- function(y, v, design, tau2, s2) {         # linear in y once tau2 and the sigma2 are fixed
  R <- design == "rct"; wR <- 1 / (v[R] + tau2); mu <- sum(wR * y[R]) / sum(wR)
  yy <- y[R]; vv <- v[R] + tau2
  for (s in c("ipd", "obs")) {
    S <- design == s
    if (sum(S) >= 2) {
      u <- 1 / (v[S] + tau2); delta <- sum(u * (y[S] - mu)) / sum(u)
      yy <- c(yy, y[S] - delta); vv <- c(vv, v[S] + tau2 + s2[[s]])
    }
  }
  sum(yy / vv) / sum(1 / vv)
}
one <- function(y, v, design) {
  R <- design == "rct"
  if (!any(R)) {
    f <- if (length(y) >= 2) rma(y, v, method = "DL") else rma(y, v, method = "FE")
    return(paste0('"k_rct":0,"mu_anchor":null,"mu_synthesis":', num(f$beta), ',"se_synthesis":', num(f$se)))
  }
  a <- if (sum(R) >= 2) rma(y[R], v[R], method = "DL") else rma(y[R], v[R], method = "FE")
  mu <- c(a$beta); se <- a$se; tau2 <- if (sum(R) >= 2) a$tau2 else 0
  si <- stream(y[design == "ipd"], v[design == "ipd"], mu, tau2)
  so <- stream(y[design == "obs"], v[design == "obs"], mu, tau2)
  s2 <- list(ipd = si$sigma2, obs = so$sigma2)
  ms <- synth(y, v, design, tau2, s2)
  coef <- sapply(seq_along(y), function(i) { e <- numeric(length(y)); e[i] <- 1; synth(e, v, design, tau2, s2) })
  vary <- v + tau2 + ifelse(design == "ipd", s2$ipd, ifelse(design == "obs", s2$obs, 0))
  ses <- sqrt(sum(coef^2 * vary))
  gls <- "null"
  ds <- factor(design, levels = c("rct", "ipd", "obs"))
  if (length(unique(design)) > 1) {
    g <- rma(y, v + tau2, mods = ~ droplevels(ds), method = "FE")
    gls <- paste0('{"mu":', num(g$beta[1]), ',"se":', num(g$se[1]), "}")
  }
  k <- sum(R)
  pi <- if (k >= 2) mu + c(-1, 1) * qt(0.975, k - 1) * sqrt(tau2 + se^2) else c(NA, NA)
  paste0('"k_rct":', k, ',"mu_anchor":', num(mu), ',"se_anchor":', num(se), ',"tau2_rct":', num(tau2),
    ',"pi_lo":', num(pi[1]), ',"pi_hi":', num(pi[2]),
    ',"delta_ipd":', num(si$delta), ',"sigma2_ipd":', num(si$sigma2), ',"delta_obs":', num(so$delta),
    ',"sigma2_obs":', num(so$sigma2), ',"mu_synthesis":', num(ms), ',"se_synthesis":', num(ses), ',"gls":', gls)
}

set.seed(4711)
cases <- character(0)
for (ci in 1:240) {
  sc <- c(1, 1, 1, 1e-6, 1e8, 1)[(ci - 1) %% 6 + 1]
  kr <- c(0, 1, 2, 3, 4, 6, 3, 5)[(ci - 1) %% 8 + 1]; ki <- sample(0:4, 1); ko <- sample(0:5, 1)
  if (kr == 0 && ki + ko == 0) ko <- 3
  het <- c(0, 0.05, 0.3)[(ci - 1) %% 3 + 1]
  design <- rep(c("rct", "ipd", "obs"), c(kr, ki, ko))
  v <- runif(length(design), 0.005, 0.05)
  y <- -0.3 + rnorm(length(design), 0, sqrt(v + het^2)) + ifelse(design == "obs", -0.2 + rnorm(length(design), 0, c(0, 0.25)[ci %% 2 + 1]), 0) +
    ifelse(design == "ipd", rnorm(length(design), 0, c(0, 0.15)[(ci %/% 2) %% 2 + 1]), 0)
  if (ci %% 37 == 0) y[] <- y[1]                           # identical estimates
  y <- y * sc; v <- v * sc^2
  design <- sample(design)                                 # rows in any order
  o <- order(runif(length(y))); y <- y[o]; v <- v[o]
  cases <- c(cases, paste0('{"id":"C', ci, '","scale":', num(sc), ',"yi":', arr(y), ',"vi":', arr(v), ',"design":[',
    paste(sprintf('"%s"', design), collapse = ","), "],", one(y, v, design), "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/cross-network-r-validation.R","R":"', R.version.string, '","metafor":"',
  packageVersion("metafor"), '","cases":[', paste(cases, collapse = ","), "]}\n"))
