# Independent base-R reference for p-curve/hmp.js. Shares no formula with the page:
#  exact   : closed form at k = 2, then repeated numerical convolution of 1/p on spline-interpolated tails
#  landau  : Nolan's (1997) integral for the totally skewed stable law with alpha = 1, not the oscillating eq. (4)
#  aK      : the equation inside the proof of Vovk and Wang's Proposition 9 (x_K), not the statement (y_K)
# Run through webR; prints one JSON object. FMStable values come from fmstable-driver.c.
ii <- function(f, a, b, tol = 1e-11) integrate(f, a, b, rel.tol = tol, abs.tol = 0, subdivisions = 2000L, stop.on.error = FALSE)$value
# P(1/p1 + 1/p2 > s)
T2 <- function(s) ifelse(s <= 2, 1, 2 / s + 2 * log(pmax(s - 1, 1)) / s^2)
step <- function(Tk, k) function(s) sapply(s, function(v) if (v <= k + 1) 1 else {
  # P(S + X > v) = P(X > v - k) + int over X = 1/t < v - k; split where t is small
  a <- 1 / (v - k); br <- unique(sort(c(a, pmin(1, a * c(1.05, 1.5, 3, 10, 100, 1000)), 1)))
  a + sum(sapply(seq_len(length(br) - 1), function(i) ii(function(t) Tk(v - 1 / t), br[i], br[i + 1], 1e-10)))
})
smooth <- function(f, k) {  # spline of log tail against log(s - k)
  u <- seq(log(1e-6), log(1e7), length.out = 700); y <- log(f(k + exp(u))); g <- splinefun(u, y, method = "natural")
  function(s) ifelse(s <= k + 1e-6, 1, exp(g(log(pmax(s - k, 1e-6)))))
}
hs <- c(0.9, 0.5, 0.2, 0.05, 0.01, 0.001); rows <- list()
add <- function(k, h, p, how) rows[[length(rows) + 1]] <<- sprintf('{"k":%d,"h":%s,"p":%.14g,"how":"%s"}', k, format(h), p, how)
for (h in hs) add(2L, h, T2(2 / h), "closed form")
Tk <- step(T2, 2); for (h in hs) add(3L, h, Tk(3 / h), "convolution")
S <- smooth(Tk, 3)
for (k in 4:20) { f <- step(S, k - 1); if (k %in% c(4, 5, 10, 20)) for (h in hs) add(as.integer(k), h, f(k / h), "convolution, spline"); if (k < 20) S <- smooth(f, k) }
# unequal weights at k = 3 by direct nested integration
w <- c(0.6, 0.3, 0.1); wr <- list()
W2 <- function(x, a, b) sapply(x, function(v) if (v <= a + b) 1 else a / (v - b) + ii(function(t) b / (v - a / t), a / (v - b), 1))
W3 <- function(x) { t0 <- w[1] / (x - w[2] - w[3]); if (t0 >= 1) return(1); t0 + ii(function(t) W2(x - w[1] / t, w[2], w[3]), t0, 1, 1e-10) }
for (h in hs) wr[[length(wr) + 1]] <- sprintf('{"h":%s,"p":%.14g}', format(h), W3(1 / h))
# Landau: X ~ S(1, beta = 1, sigma = pi/2, mu); Nolan's integral for beta = 1
lV <- function(th) log((2 / pi) * (pi / 2 + th) / cos(th)) + (pi / 2 + th) * tan(th)
landau <- function(h, L) { z <- (1 / h - (log(L) + 1 + digamma(1) - log(2 / pi))) / (pi / 2)
  g <- function(th) -expm1(-exp(pmin(700, lV(th) - pi * z / 2))); pk <- tryCatch(uniroot(function(th) pmin(1e6, lV(th)) - pi * z / 2, c(-pi / 2 + 1e-9, pi / 2 - 1e-9))$root, error = function(e) 0)
  eps <- 1e-12; br <- sort(unique(pmin(pi / 2 - eps, pmax(-pi / 2 + eps, c(-pi / 2 + eps, pk - 0.5, pk - 0.05, pk, pk + 0.05, pk + 0.3, pi / 2 - eps)))))
  sum(sapply(seq_len(length(br) - 1), function(i) ii(g, br[i], br[i + 1]))) / pi }
lr <- list(); for (L in c(2, 5, 20, 1000, 6524432)) for (h in c(hs, 0.03)) lr[[length(lr) + 1]] <- sprintf('{"L":%.0f,"h":%s,"p":%.14g}', L, format(h), landau(h, L))
ak <- sapply(c(3, 4, 5, 10, 20, 50, 100, 400), function(K) { H <- function(t) 1 / (t * (1 - (K - 1) * t)); prim <- function(t) log(t) - log(1 - (K - 1) * t)
  x <- uniroot(function(u) { x <- exp(u); prim(1 / K) - prim(x) - (1 / K - x) * H(x) }, c(log(1e-9), log(1 / K) - 1e-4), tol = 1e-14)$root; sprintf('{"K":%d,"a":%.12g}', as.integer(K), H(exp(x)) / K) })
set <- c(0.016, 0.067, 0.25, 0.405, 0.871, 0.004, 0.03, 0.11)
ot <- sprintf('{"p":[%s],"hmp":%.14g,"fisher":%.14g,"cauchy":%.14g,"bonferroni":%.14g}', paste(set, collapse = ","), 1 / mean(1 / set), pchisq(-2 * sum(log(set)), 16, lower.tail = FALSE), pcauchy(mean(qcauchy(set, lower.tail = FALSE)), lower.tail = FALSE), 8 * min(set))
cat(sprintf('{"r":"%s","exact":[%s],"weighted":{"w":[0.6,0.3,0.1],"rows":[%s]},"landau":[%s],"aK":[%s],"other":%s}\n', R.version.string,
  paste(unlist(rows), collapse = ","), paste(unlist(wr), collapse = ","), paste(unlist(lr), collapse = ","), paste(ak, collapse = ","), ot))
