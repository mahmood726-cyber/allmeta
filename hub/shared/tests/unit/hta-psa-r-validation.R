# HTA Pro probabilistic sensitivity analysis (HTA/src/engine/psa.js, HTA/src/utils/pcg32.js): R reference.
#
# 1. "quant": the inverse-CDF transforms used for correlated sampling (Gaussian copula):
#    reference = stats::qbeta / qgamma / qlnorm / qunif at pnorm(z), with the same
#    method-of-moments parameterisations (Briggs, Claxton, Sculpher 2006, ch. 4).
# 2. "sampler": exact quantiles, means and variances of each distribution, against which the test
#    checks the page's random-number samplers with a Monte Carlo bound.
# 3. "summary": cost-effectiveness summaries of PSA draws.  Draws are made here and fed to the page
#    unchanged.  Reference formulas: mean, sd, quantile(type = 7), P(cost-effective) = mean(NMB >= 0),
#    plane quadrants, and EVPI = E[max(NMB, 0)] - max(E[NMB], 0), which is what BCEA 2.4 (bcea(),
#    evi) and dampack 1.0 (calc_evpi) compute for two strategies; written in base R because neither
#    package is in the bundled webR.
#
# Run:  Rscript hta-psa-r-validation.R > hta-psa-r-validation.json   (R >= 4.0, base only)
set.seed(20261215)
num <- function(x) { if (length(x) == 0) return(character(0)); s <- formatC(x, digits = 17, format = "g"); s[!is.finite(x)] <- "null"; s }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")

zs <- c(-4, -3.2, -2.5, -1.96, -1.3, -0.7, -0.2, 0, 0.3, 0.9, 1.5, 2.1, 2.8, 3.5, 4)
quant <- character(0)
betas <- list(c(10, 90), c(80, 20), c(2, 3), c(1, 1), c(0.5, 0.5), c(0.3, 2), c(5, 0.4), c(0.05, 0.05), c(300, 700), c(2000, 30), c(1.5, 400))
for (b in betas) quant <- c(quant, sprintf('{"dist":{"type":"beta","alpha":%s,"beta":%s},"z":%s,"x":%s}', num(b[1]), num(b[2]), arr(zs), arr(qbeta(pnorm(zs), b[1], b[2]))))
bm <- list(c(0.1, 0.03), c(0.5, 0.2), c(0.85, 0.05), c(0.02, 0.01), c(0.6, 0.45))
for (b in bm) { m <- b[1]; v <- b[2]^2; a <- m * (m * (1 - m) / v - 1); bb <- (1 - m) * (m * (1 - m) / v - 1)
  quant <- c(quant, sprintf('{"dist":{"type":"beta","mean":%s,"se":%s},"z":%s,"x":%s}', num(m), num(b[2]), arr(zs), arr(qbeta(pnorm(zs), a, bb)))) }
gammas <- list(c(100, 10), c(1, 1), c(0.5, 2), c(0.1, 1000), c(4, 0.25), c(2500, 0.4), c(30, 1e-4), c(0.02, 5))
for (g in gammas) quant <- c(quant, sprintf('{"dist":{"type":"gamma","shape":%s,"scale":%s},"z":%s,"x":%s}', num(g[1]), num(g[2]), arr(zs), arr(qgamma(pnorm(zs), shape = g[1], scale = g[2]))))
gm <- list(c(1000, 100), c(5, 5), c(250, 400), c(0.01, 0.002), c(1e6, 3e5))
for (g in gm) { sh <- g[1]^2 / g[2]^2; sc <- g[2]^2 / g[1]
  quant <- c(quant, sprintf('{"dist":{"type":"gamma","mean":%s,"se":%s},"z":%s,"x":%s}', num(g[1]), num(g[2]), arr(zs), arr(qgamma(pnorm(zs), shape = sh, scale = sc)))) }
lm <- list(c(1000, 100), c(1.2, 0.9), c(0.05, 0.2))
for (l in lm) { sdl <- sqrt(log(1 + l[2]^2 / l[1]^2)); ml <- log(l[1]) - sdl^2 / 2
  quant <- c(quant, sprintf('{"dist":{"type":"lognormal","mean":%s,"sd":%s},"z":%s,"x":%s}', num(l[1]), num(l[2]), arr(zs), arr(qlnorm(pnorm(zs), ml, sdl)))) }
quant <- c(quant, sprintf('{"dist":{"type":"lognormal","meanlog":-0.3,"sdlog":0.8},"z":%s,"x":%s}', arr(zs), arr(qlnorm(pnorm(zs), -0.3, 0.8))))
quant <- c(quant, sprintf('{"dist":{"type":"uniform","min":-2,"max":7},"z":%s,"x":%s}', arr(zs), arr(qunif(pnorm(zs), -2, 7))))
quant <- c(quant, sprintf('{"dist":{"type":"normal","mean":3,"sd":2},"z":%s,"x":%s}', arr(zs), arr(qnorm(pnorm(zs), 3, 2))))

ps <- c(0.001, 0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99, 0.999)
samp <- character(0)
add <- function(distjson, q, mean, var) samp <<- c(samp, sprintf('{"dist":%s,"p":%s,"q":%s,"mean":%s,"var":%s}', distjson, arr(ps), arr(q), num(mean), num(var)))
for (b in list(c(10, 90), c(2, 3), c(0.5, 0.5), c(0.3, 2), c(300, 700), c(1, 1), c(5, 0.4)))
  add(sprintf('{"type":"beta","alpha":%s,"beta":%s}', num(b[1]), num(b[2])), qbeta(ps, b[1], b[2]), b[1] / sum(b), prod(b) / (sum(b)^2 * (sum(b) + 1)))
for (b in bm) { m <- b[1]; v <- b[2]^2; a <- m * (m * (1 - m) / v - 1); bb <- (1 - m) * (m * (1 - m) / v - 1)
  add(sprintf('{"type":"beta","mean":%s,"se":%s}', num(m), num(b[2])), qbeta(ps, a, bb), m, v) }
for (g in list(c(100, 10), c(1, 1), c(0.5, 2), c(0.1, 1000), c(4, 0.25), c(2500, 0.4)))
  add(sprintf('{"type":"gamma","shape":%s,"scale":%s}', num(g[1]), num(g[2])), qgamma(ps, shape = g[1], scale = g[2]), g[1] * g[2], g[1] * g[2]^2)
add('{"type":"gamma","shape":3,"rate":0.5}', qgamma(ps, 3, rate = 0.5), 6, 12)
for (g in gm) add(sprintf('{"type":"gamma","mean":%s,"se":%s}', num(g[1]), num(g[2])), qgamma(ps, shape = g[1]^2 / g[2]^2, scale = g[2]^2 / g[1]), g[1], g[2]^2)
for (l in lm) { sdl <- sqrt(log(1 + l[2]^2 / l[1]^2)); ml <- log(l[1]) - sdl^2 / 2
  add(sprintf('{"type":"lognormal","mean":%s,"sd":%s}', num(l[1]), num(l[2])), qlnorm(ps, ml, sdl), l[1], l[2]^2) }
add('{"type":"lognormal","meanlog":-0.3,"sdlog":0.8}', qlnorm(ps, -0.3, 0.8), exp(-0.3 + 0.32), (exp(0.64) - 1) * exp(-0.6 + 0.64))
add('{"type":"normal","mean":3,"sd":2}', qnorm(ps, 3, 2), 3, 4)
add('{"type":"uniform","min":-2,"max":7}', qunif(ps, -2, 7), 2.5, 81 / 12)
qtri <- function(p, a, c, b) ifelse(p < (c - a) / (b - a), a + sqrt(p * (b - a) * (c - a)), b - sqrt((1 - p) * (b - a) * (b - c)))
for (tr in list(c(0, 1, 4), c(2, 2, 5), c(-3, 1, 1)))
  add(sprintf('{"type":"triangular","min":%s,"mode":%s,"max":%s}', num(tr[1]), num(tr[2]), num(tr[3])), qtri(ps, tr[1], tr[2], tr[3]), sum(tr) / 3, (sum(tr^2) - tr[1] * tr[2] - tr[1] * tr[3] - tr[2] * tr[3]) / 18)

summ <- character(0)
for (i in 1:60) {
  n <- sample(c(2, 3, 10, 51, 200, 1000, 4001), 1)
  sc <- 10^sample(0:5, 1); rho <- runif(1, -0.9, 0.9)
  dE <- rnorm(n, runif(1, -0.2, 0.6), runif(1, 0.05, 0.8))
  dC <- sc * (runif(1, -1, 2) + rho * (dE - mean(dE)) + rnorm(n, 0, runif(1, 0.1, 1)))
  if (i %% 10 == 0) { dE <- round(dE, 1); dC <- round(dC / sc, 0) * sc }   # ties and exact zeros
  wtps <- c(0, 0.5, 1, 2, 5, 20) * sc
  pce <- sapply(wtps, function(w) mean(dE * w - dC >= 0))
  evpi <- sapply(wtps, function(w) { nb <- dE * w - dC; mean(pmax(nb, 0)) - max(mean(nb), 0) })
  pwrong <- sapply(wtps, function(w) { nb <- dE * w - dC; mean((nb >= 0) != (mean(nb) >= 0)) })
  quad <- c(mean(dE >= 0 & dC >= 0), mean(dE >= 0 & dC < 0), mean(dE < 0 & dC >= 0), mean(dE < 0 & dC < 0))
  summ <- c(summ, sprintf('{"id":"S%d","dC":%s,"dE":%s,"mean":%s,"sd":%s,"qC":%s,"qE":%s,"wtp":%s,"pce":%s,"evpi":%s,"pwrong":%s,"quad":%s}',
    i, arr(dC), arr(dE), arr(c(mean(dC), mean(dE))), arr(c(sd(dC), sd(dE))),
    arr(quantile(dC, c(0.025, 0.975), type = 7, names = FALSE)), arr(quantile(dE, c(0.025, 0.975), type = 7, names = FALSE)),
    arr(wtps), arr(pce), arr(evpi), arr(pwrong), arr(quad)))
}
cat('{"generator":"hta-psa-r-validation.R","r_version":"', R.version.string, '",\n"quant":[\n', paste(quant, collapse = ",\n"),
    '\n],\n"sampler":[\n', paste(samp, collapse = ",\n"), '\n],\n"summary":[\n', paste(summ, collapse = ",\n"), "\n]}\n", sep = "")
