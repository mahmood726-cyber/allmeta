# SPDX-License-Identifier: GPL-2.0-or-later
# Ported in part or in full from: RTSA 0.2.2 (GPL (>= 2)).
# Not covered by allmeta's MIT licence. Details: NOTICE.
# R transcription of RTSA 0.2.2 src/first.cpp (GPL >= 2), so that the package's own R code
# (boundaries(), ris(), metaanalysis(), inference(), RTSA()) runs where its C++ cannot be compiled (WebR).
first <- function(za, zb, stdv, nints, delta, bs) {
  hh <- (zb[1] - za[1]) / nints[1]; x <- za[1] + hh * (0:nints[1])
  if (bs[1]) dnorm(x, delta * stdv[1], 1) else dnorm(x, 0, 1)
}
init_int <- function(wj, zj, delta, stdv) wj * dnorm(zj, delta * stdv[1], 1)
trap <- function(f, n, h) (h / 2) * (f[1] + 2 * sum(f[seq_len(n - 1) + 1]) + f[n + 1])
fcab <- function(last, nint, zam1, h, x, stdv, delta, k, bs) {
  grid2 <- (zam1 + h * (0:nint)) * stdv[k - 1, 2]
  f <- if (bs[1]) last[1:(nint + 1)] * stdv[k, 2] / stdv[k, 1] * dnorm((x - grid2) / stdv[k, 1], delta * stdv[k, 1], 1)
       else last[1:(nint + 1)] * stdv[k, 2] / stdv[k, 1] * dnorm((grid2 - x) / stdv[k, 1], delta * stdv[k, 1], 1)
  trap(f, nint, h)
}
other <- function(za, zb, k, stdv, last, nints, delta, bs) {
  n <- nints[k]; hh <- (zb[k] - za[k]) / n; hlast <- (zb[k - 1] - za[k - 1]) / nints[k - 1]
  grid1 <- (za[k] + hh * (0:n)) * stdv[k, 2]
  vapply(grid1, function(g) fcab(last, nints[k - 1], za[k - 1], hlast, g, stdv, delta, k, bs), 0)
}
recur_int <- function(k, stdv, zj, last, zj_up, wj_up, delta, bs) {
  a <- zj * stdv[k - 1, 2]; b <- zj_up * stdv[k, 2]
  M <- if (bs) outer(b, a, function(bb, aa) dnorm((aa - bb) / stdv[k, 1], delta * stdv[k, 1], 1))
       else outer(b, a, function(bb, aa) dnorm((bb - aa) / stdv[k, 1], delta * stdv[k, 1], 1))
  as.vector(M %*% last) * stdv[k, 2] / stdv[k, 1] * wj_up
}
qpos <- function(xq, last, nint, k, zam1, zbm1, stdv, bs, delta) {
  hlast <- (zbm1 - zam1) / nint; grid3 <- (zam1 + hlast * (0:nint)) * stdv[k - 1, 2]; l <- last[1:(nint + 1)]
  f1 <- if (!bs && delta != 0) l * pnorm((grid3 - xq) / stdv[k, 1], -delta * stdv[k, 1], 1)
        else if (bs) l * pnorm((xq - grid3) / stdv[k, 1], delta * stdv[k, 1], 1)
        else l * pnorm((grid3 - xq) / stdv[k, 1], delta * stdv[k, 1], 1)
  trap(f1, nint, hlast)
}
prob <- function(xq, last, zj, k, stdv, bs, delta) {
  g <- zj * stdv[k - 1, 2]
  if (!bs && delta != 0) sum(last * pnorm((g - xq) / stdv[k, 1], -delta * stdv[k, 1], 1))
  else if (bs) sum(last * pnorm((xq - g) / stdv[k, 1], delta * stdv[k, 1], 1))
  else sum(last * pnorm((g - xq) / stdv[k, 1], delta * stdv[k, 1], 1))
}
