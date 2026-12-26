# R reference for HTA frontierMeta.js HistoricalBorrowing (powerPrior with a fixed a0, commensuratePrior).
# Base R, by numerical work rather than the closed forms the page uses:
#  power prior: posterior of the current mean, flat initial prior, known SDs, historical likelihood
#    raised to a0; mean and SD by integrate().
#  commensurate prior: empirical-Bayes between-source variance by optimize() on the marginal
#    likelihood of (y1 - y0); posterior mean and SD by integrate().
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
moments <- function(logpost, centre, spread) {
  f <- function(m) exp(logpost(m) - logpost(centre))
  lo <- centre - 40 * spread; hi <- centre + 40 * spread
  I <- function(g) integrate(g, lo, hi, rel.tol = 1e-12, abs.tol = 0, subdivisions = 2000L)$value
  z <- I(f); mu <- I(function(m) m * f(m)) / z
  c(mu, sqrt(I(function(m) (m - mu)^2 * f(m)) / z))
}
set.seed(20261220); out <- c()
for (i in 1:40) {
  sc <- c(1, 0.01, 250)[1 + i %% 3]
  n0 <- sample(20:800, 1); n1 <- sample(15:400, 1); s0 <- runif(1, 0.5, 3) * sc; s1 <- runif(1, 0.5, 3) * sc
  y1 <- rnorm(1, 5 * sc, sc); y0 <- y1 + c(0, 0.05, 0.4, 2)[1 + i %% 4] * sc * sample(c(-1, 1), 1)
  a0 <- c(0, 0.1, 0.5, 1, 0.37)[1 + i %% 5]
  v0 <- s0^2 / n0; v1 <- s1^2 / n1
  lp <- function(m) -a0 * n0 * (y0 - m)^2 / (2 * s0^2) - n1 * (y1 - m)^2 / (2 * s1^2)
  pp <- moments(lp, (a0 * y0 / v0 + y1 / v1) / (a0 / v0 + 1 / v1), sqrt(1 / (a0 / v0 + 1 / v1)))
  d <- y1 - y0
  nll <- function(t2) 0.5 * log(v0 + v1 + t2) + 0.5 * d^2 / (v0 + v1 + t2)
  up <- 10 * d^2 + 10 * (v0 + v1)
  t2 <- optimize(nll, c(0, up), tol = 1e-14 * up)$minimum
  if (nll(0) <= nll(t2)) t2 <- 0
  lc <- function(m) -(m - y0)^2 / (2 * (v0 + t2)) - (y1 - m)^2 / (2 * v1)
  cp <- moments(lc, y1, sqrt(v1))
  out <- c(out, paste0('{"id":"H', i, '","current":{"n":', n1, ',"mean":', num(y1), ',"sd":', num(s1), '},"historical":{"n":', n0, ',"mean":', num(y0), ',"sd":', num(s0),
    '},"a0":', num(a0), ',"power":{"mean":', num(pp[1]), ',"sd":', num(pp[2]), '},"commensurate":{"tau2":', num(t2), ',"mean":', num(cp[1]), ',"sd":', num(cp[2]),
    ',"z":', num(abs(d) / sqrt(v0 + v1)), ',"p":', num(2 * pnorm(-abs(d) / sqrt(v0 + v1))), ',"ess":', num(s0^2 / (v0 + t2)), '}}'))
}
cat('{"reference":"base R ', as.character(getRversion()), ' integrate() and optimize()","cases":[\n', sep = ""); cat(paste(out, collapse = ",\n")); cat("\n]}\n")
