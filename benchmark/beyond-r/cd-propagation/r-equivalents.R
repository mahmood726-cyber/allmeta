## R side of benchmark/beyond-r/cd-propagation. NOT RUN in the container that produced the PR (no R there): run it before relying on it.
## 1. Prediction intervals: the comparators of the simulation, as meta 8.x names them.
library(meta)
y <- c(0.10, 0.40, -0.20, 0.50, 0.30); se <- c(0.20, 0.22, 0.17, 0.245, 0.20)
for (mp in c("HTS", "V", "HK", "HK-PR", "NNF")) {          # HTS = t(k-2); V = t(k-1); NNF = Nagashima-Noma-Furukawa confidence-distribution bootstrap
  m <- metagen(y, se, sm = "MD", method.tau = "REML", prediction = TRUE, method.predict = mp)
  cat(sprintf("%-6s %8.4f %8.4f\n", mp, m$lower.predict, m$upper.predict))
}
## metafor::predict(rma(y, sei = se, method = "REML", test = "knha"))  -> t(k-1) on the HKSJ SE (the "hk" column of the simulation)
## metafor::predict(rma(y, sei = se, method = "REML"))                 -> z-based (the "z" column)
## The Noma-Schwarzer confidence-distribution propagation interval (shared/cd-propagation.js) is in the CRAN package cdmeta (see its manual
## for the function name); it is Monte Carlo, so compare quantiles with B >= 1e5 draws, not digits. The page and cdmeta draw from the
## same tau^2 confidence distribution as pimeta::pima(method = "boot"), which shared/pima.js reproduces to the draw.
