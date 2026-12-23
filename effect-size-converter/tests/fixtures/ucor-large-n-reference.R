## Reference values for UCOR at large ni (Codex blockers on #884: ri=0.1 with ni=1e4 UB hung; ni=1e9 LS gave yi=0).
## Base R, Gauss 2F1 by its power series in long-double-free plain sums; at these c (= n/2 or (n-2)/2, thousands
## to 5e8) the k-th term is about x^k k!/(c)_k, so the series converges in a few dozen terms.
## Same formulas as metafor 4.8-0 escalc(measure="UCOR"): yi = r 2F1(1/2,1/2;(n-2)/2;1-r^2);
## vtype UB: vi = yi^2 - (1 - (n-3)/(n-2) (1-r^2) 2F1(1,1;n/2;1-r^2)); vtype LS: vi = (1-yi^2)^2/(n-1).
## pc2: with gsl installed, compare with metafor::escalc("UCOR", ri=, ni=, vtype=) directly (also printed below).
h2f1 <- function(a, b, c, x) { t <- 1; s <- 1; k <- 0
  repeat { t <- t * (a + k) * (b + k) / ((c + k) * (k + 1)) * x; s <- s + t; k <- k + 1
           if (abs(t) < 1e-18 * abs(s) || k > 1e6) break }
  s }
cases <- data.frame(ri = c(0.1, 0.1, 0.3, 0.1, 0.1, 0.05, -0.2, 1e-9, 0), ni = c(1e4, 1e9, 5e3, 1e5, 1e9, 2e6, 3e4, 1e5, 1e6),
                    vtype = c("UB", "LS", "UB", "UB", "UB", "UB", "LS", "UB", "LS"))
for (i in seq_len(nrow(cases))) {
  r <- cases$ri[i]; n <- cases$ni[i]; x <- 1 - r^2
  yi <- r * h2f1(0.5, 0.5, (n - 2) / 2, x)
  vi <- if (cases$vtype[i] == "UB") yi^2 - (1 - (n - 3) / (n - 2) * x * h2f1(1, 1, n / 2, x)) else (1 - yi^2)^2 / (n - 1)
  cat(sprintf('{ ri: %s, ni: %s, vtype: "%s", yi: %.17g, vi: %.17g },\n', format(r), format(n, scientific = FALSE), cases$vtype[i], yi, vi))
}
if (requireNamespace("gsl", quietly = TRUE)) {
  library(metafor)
  print(escalc("UCOR", ri = cases$ri, ni = cases$ni, vtype = cases$vtype))
}
