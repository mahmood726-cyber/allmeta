# Independent R reference for HTA/src/engine/evsi.js: expected value of sample information in closed form.
#  (a) normal prior theta ~ N(m0, s0^2), incremental net benefit INB = a + b*theta, study of n observations
#      with variance sd_d^2 each: the preposterior mean of INB is N(a + b*m0, (b*s0)^2 * n/(n + n0)), n0 = sd_d^2/s0^2,
#      so EVSI = unit normal loss; EVPPI is the n -> infinity limit.
#  (b) beta prior p ~ Beta(al, be), INB = a + b*p, binomial study of size n: exact sum over the
#      beta-binomial predictive distribution.
# Base R only; prints JSON. Run: Rscript hta-evsi-r-validation.R > hta-evsi-r-validation.json
num <- function(x) ifelse(is.finite(x), formatC(x, digits = 17, format = "g"), "null")
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(m) paste0("[", paste(apply(m, 1, arr), collapse = ","), "]")
sarr <- function(x) paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
unl <- function(m, s) if (s <= 0) 0 else s * dnorm(m / s) - abs(m) * pnorm(-abs(m) / s)     # E max(0, N(m, s^2)) - max(0, m)
ns <- c(1, 2, 5, 10, 20, 50, 100, 500, 2000)
nrm <- character(0)
for (k in c(0, 0.5, 1, 2, -1)) for (mult in c(4, 1, 25)) {       # k = prior mean of INB in SDs; mult = data variance / prior variance
  m0 <- 0.3; s0 <- 0.05; b <- 40000; a <- k * b * s0 - b * m0
  nrm <- c(nrm, sprintf('{"m0":%s,"s0":%s,"a":%s,"b":%s,"mult":%s,"evppi":%s,"evsi":%s}', num(m0), num(s0), num(a), num(b), num(mult), num(unl(k * b * s0, b * s0)),
    arr(sapply(ns, function(n) unl(k * b * s0, b * s0 * sqrt(n / (n + mult)))))))
}
bin <- character(0)
for (ab in list(c(6, 14), c(30, 70), c(2, 2))) for (k in c(0, 1, -0.7)) {
  al <- ab[1]; be <- ab[2]; m <- al / (al + be); sd0 <- sqrt(al * be / ((al + be)^2 * (al + be + 1))); b <- 50000; a <- k * b * sd0 - b * m
  ev <- sapply(ns, function(n) { x <- 0:n; px <- exp(lchoose(n, x) + lbeta(al + x, be + n - x) - lbeta(al, be)); sum(px * pmax(0, a + b * (al + x) / (al + be + n))) - max(0, a + b * m) })
  evppi <- integrate(function(p) pmax(0, a + b * p) * dbeta(p, al, be), 0, 1, rel.tol = 1e-12, subdivisions = 2000)$value - max(0, a + b * m)
  bin <- c(bin, sprintf('{"alpha":%s,"beta":%s,"a":%s,"b":%s,"evppi":%s,"evsi":%s}', num(al), num(be), num(a), num(b), num(evppi), arr(ev)))
}
pop <- sprintf('{"evsi":123.4,"population":5000,"horizon":10,"rate":0.035,"effective":%s}', num(5000 * sum(1.035^-(0:9))))
cat('{"reference":"closed-form EVSI: unit normal loss for the normal-normal model, beta-binomial enumeration","r_version":"', R.version.string, '","n":', arr(ns), ',\n"normal":[\n', paste(nrm, collapse = ",\n"), '\n],\n"binomial":[\n', paste(bin, collapse = ",\n"), '\n],\n"population":', pop, '}\n', sep = "")
