# Independent R reference for HTA/src/engine/probabilisticBIA.js: means, quantiles, densities and tail
# probabilities of the input distributions the engine samples. Net budget impact is linear in the new
# treatment's drug cost, so its mean, percentiles and exceedance probabilities follow exactly from these.
# Base R only; prints JSON. Run: Rscript hta-pbia-r-validation.R > hta-pbia-r-validation.json
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
qtri <- function(p, a, c, b) ifelse(p < (c - a) / (b - a), a + sqrt(p * (b - a) * (c - a)), b - sqrt((1 - p) * (b - a) * (b - c)))
dtri <- function(x, a, c, b) ifelse(x < c, 2 * (x - a) / ((b - a) * (c - a)), 2 * (b - x) / ((b - a) * (b - c)))
P <- c(0.025, 0.05, 0.25, 0.5, 0.75, 0.95, 0.975)
D <- list(
  list(js = '{"type":"normal","mean":5000,"sd":600}', mean = 5000, q = function(p) qnorm(p, 5000, 600), d = function(x) dnorm(x, 5000, 600)),
  list(js = '{"type":"lognormal","meanlog":8.4,"sdlog":0.25}', mean = exp(8.4 + 0.25^2 / 2), q = function(p) qlnorm(p, 8.4, 0.25), d = function(x) dlnorm(x, 8.4, 0.25)),
  list(js = '{"type":"gamma","shape":25,"scale":200}', mean = 5000, q = function(p) qgamma(p, 25, scale = 200), d = function(x) dgamma(x, 25, scale = 200)),
  list(js = '{"type":"uniform","min":3000,"max":8000}', mean = 5500, q = function(p) qunif(p, 3000, 8000), d = function(x) dunif(x, 3000, 8000)),
  list(js = '{"type":"triangular","min":3000,"mode":4500,"max":9000}', mean = 5500, q = function(p) qtri(p, 3000, 4500, 9000), d = function(x) dtri(x, 3000, 4500, 9000)),
  list(js = '{"type":"exponential","rate":0.0002}', mean = 5000, q = function(p) qexp(p, 0.0002), d = function(x) dexp(x, 0.0002)),
  list(js = '{"type":"weibull","shape":1.8,"scale":5600}', mean = 5600 * gamma(1 + 1 / 1.8), q = function(p) qweibull(p, 1.8, 5600), d = function(x) dweibull(x, 1.8, 5600)),
  list(js = '{"type":"weibull","shape":0.7,"scale":4000}', mean = 4000 * gamma(1 + 1 / 0.7), q = function(p) qweibull(p, 0.7, 4000), d = function(x) dweibull(x, 0.7, 4000)),
  list(js = '{"type":"beta","alpha":4,"beta":12,"times":20000}', mean = 0.25, q = function(p) qbeta(p, 4, 12), d = function(x) dbeta(x, 4, 12)))
cat('{"reference":"base R quantile and density functions","r_version":"', R.version.string, '","p":', arr(P), ',\n"dists":[\n',
  paste(sapply(D, function(z) sprintf('{"dist":%s,"mean":%s,"q":%s,"dens":%s}', z$js, num(z$mean), arr(z$q(P)), arr(z$d(z$q(P))))), collapse = ",\n"), '\n]}\n', sep = "")
