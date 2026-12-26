## sample-size-reference.R -- independent reference for the gsdesign page's sample-size panel
## (gsdesign/sample-size.js + shared/gsd-sample-size.js).
##
## Written in base R + mvtnorm ONLY (gsDesign is not available in the cloud R used to make the fixture).
## It does NOT reuse the page's method (Jennison-Turnbull grid, r = 18): every crossing probability is an exact
## multivariate-normal integral (mvtnorm::pmvnorm, Miwa algorithm, 4096 steps) with Corr(Z_i, Z_j) =
## sqrt(t_i / t_j), and every root is found with uniroot(tol = 1e-13).
##
## What is computed, following the definitions of gsDesign 3.x (Anderson; reference manual):
##   * fixed-design sample size n.fix:
##       nNormal  (total N)  = (z_a + z_b)^2 (1 + r)(sd^2 + sd2^2 / r) / delta^2         r = n_exp / n_control
##       nBinomial(total N)  = ((z_a s0 + z_b s1) / (p1 - p2))^2, superiority (delta0 = 0), scale "Difference":
##                             s0^2 = pbar(1 - pbar)(1 + r)^2 / r, pbar = (p1 + r p2) / (1 + r),
##                             s1^2 = (1 + r)(p1(1 - p1) + p2(1 - p2) / r)               r = n_2 / n_1
##       nEvents  (events)   = (z_a + z_b)^2 (1 + r)^2 / (r log(hr)^2)                    (Schoenfeld)
##     with z_a = qnorm(1 - alpha) for the one-sided alpha (two-sided designs: alpha / 2 per side).
##   * the group-sequential design scaled to that n.fix, as gsDesign(n.fix = n.fix) does:
##       efficacy bounds from alpha-spending under H0; drift delta = (z_a + z_b) / sqrt(n.fix);
##       maximum sample size n_K such that the design has power 1 - beta at delta;
##       test.type 1: no lower bound; 2: symmetric lower bound -b; 4: non-binding beta-spending futility bound
##       (efficacy bounds ignore it; a_k spends beta at looks 1..K-1 under delta, a_K = b_K);
##       n.I = n_K * t; expected sample size E[N] under theta = 0 and theta = delta (stop at the first crossing,
##       otherwise n_K).
## Writes sample-size-fixture.json (beside this script). Run (cloud webR):
##   cd gsdesign/tests && NODE_PATH=~/rh/stub node ~/rh/run.js sample-size-reference.R
## The same scenarios are checked against gsDesign itself by sample-size-gsdesign-check.R (desktop R).
suppressPackageStartupMessages(library(mvtnorm))
ALG <- Miwa(steps = 4096)
TOL <- 1e-13

sfun <- function(fam, a, t, par) {
  t <- pmin(t, 1)
  switch(fam,
    obf = 2 * (1 - pnorm(qnorm(1 - a / 2) / sqrt(t))),
    pocock = a * log(1 + (exp(1) - 1) * t),
    landemets = a * t^par,
    hsd = if (par == 0) a * t else a * (1 - exp(-par * t)) / (1 - exp(-par)),
    stop("family"))
}
corr <- function(t) outer(t, t, function(x, y) sqrt(pmin(x, y) / pmax(x, y)))
## Miwa needs finite limits: +-Inf becomes mean +- 40 (normal tail mass below 1e-300)
pmv <- function(lo, hi, mean, S) {
  lo <- ifelse(is.finite(lo), lo, mean - 40); hi <- ifelse(is.finite(hi), hi, mean + 40)
  as.numeric(pmvnorm(lower = lo, upper = hi, mean = mean, sigma = S, algorithm = ALG))
}

## P(continue through looks 1..k-1 inside (lo, hi), Z_k in (lk, hk)) at mean vector mu
pcross <- function(k, lo, hi, lk, hk, mu, S) {
  if (k == 1) return(pnorm(hk - mu[1]) - pnorm(lk - mu[1]))
  pmv(c(lo[seq_len(k - 1)], lk), c(hi[seq_len(k - 1)], hk), mu[1:k], S[1:k, 1:k])
}

eff_bounds <- function(t, inc, sym) {
  K <- length(t); S <- corr(t); b <- numeric(K)
  b[1] <- qnorm(1 - inc[1])
  if (K > 1) for (k in 2:K) {
    lo <- if (sym) -b else rep(-Inf, K)
    b[k] <- uniroot(function(c) pcross(k, lo, b, c, Inf, rep(0, K), S) - inc[k], c(0, 15), tol = TOL)$root
  }
  b
}

## lower (futility) bounds a_1..a_{K-1} at maximum information I (non-binding beta spending), a_K = b_K
fut_bounds <- function(t, b, binc, delta, I) {
  K <- length(t); S <- corr(t); mu <- delta * sqrt(I * t); a <- numeric(K)
  for (k in seq_len(K - 1)) {
    a[k] <- uniroot(function(c) pcross(k, a, b, -Inf, c, mu, S) - binc[k], c(-20, b[k] + 5), tol = TOL)$root
  }
  a[K] <- b[K]
  a
}

stopping <- function(t, a, b, theta, I) {          # P(stop at look k by crossing upper / lower)
  K <- length(t); S <- corr(t); mu <- theta * sqrt(I * t)
  up <- sapply(1:K, function(k) pcross(k, a, b, b[k], Inf, mu, S))
  lowp <- sapply(1:K, function(k) if (k < K && is.finite(a[k])) pcross(k, a, b, -Inf, a[k], mu, S) else 0)
  list(up = up, lo = lowp)
}

design <- function(sc) {
  t <- sc$timing; K <- length(t)
  alpha <- if (sc$sided == 2) sc$alpha / 2 else sc$alpha
  beta <- sc$beta
  za <- qnorm(1 - alpha); zb <- qnorm(1 - beta)
  nfix <- switch(sc$endpoint,
    means = (za + zb)^2 * (1 + sc$ratio) * (sc$sd^2 + sc$sd2^2 / sc$ratio) / sc$delta1^2,
    binary = {
      r <- sc$ratio; pbar <- (sc$p1 + r * sc$p2) / (1 + r)
      s0 <- sqrt(pbar * (1 - pbar) * (1 + r)^2 / r)
      s1 <- sqrt((1 + r) * (sc$p1 * (1 - sc$p1) + sc$p2 * (1 - sc$p2) / r))
      ((za * s0 + zb * s1) / (sc$p1 - sc$p2))^2
    },
    survival = (za + zb)^2 * (1 + sc$ratio)^2 / (sc$ratio * log(sc$hr)^2))
  delta <- (za + zb) / sqrt(nfix)
  cum <- sfun(sc$spend, alpha, t, sc$param); inc <- diff(c(0, cum))
  b <- eff_bounds(t, inc, sc$testType == 2)
  if (sc$testType == 4) {
    bcum <- sfun(sc$fut, beta, t, sc$fparam); binc <- diff(c(0, bcum))
    pw <- function(I) { a <- fut_bounds(t, b, binc, delta, I); sum(stopping(t, a, b, delta, I)$up) - (1 - beta) }
  } else {
    lowfun <- function() if (sc$testType == 2) -b else rep(-Inf, K)
    pw <- function(I) sum(stopping(t, lowfun(), b, delta, I)$up) - (1 - beta)
  }
  I <- uniroot(pw, c(nfix * 0.9, nfix * 2), tol = TOL * nfix)$root
  a <- if (sc$testType == 4) fut_bounds(t, b, binc, delta, I) else if (sc$testType == 2) -b else rep(-Inf, K)
  nI <- I * t
  en <- sapply(c(0, delta), function(th) {
    s <- stopping(t, a, b, th, I); p <- s$up + s$lo
    sum(nI[-K] * p[-K]) + nI[K] * (1 - sum(p[-K]))
  })
  list(nfix = nfix, nI = nI, en = en, upper = b, lower = if (sc$testType == 1) NULL else a)
}

scen <- list(
  list(name = "means_obf_k3_t1", endpoint = "means", testType = 1, sided = 1, alpha = 0.025, beta = 0.10,
       timing = c(1, 2, 3) / 3, spend = "obf", param = 1, delta1 = 0.5, sd = 1.2, sd2 = 1.5, ratio = 2),
  list(name = "binary_pocock_k4_t2", endpoint = "binary", testType = 2, sided = 2, alpha = 0.05, beta = 0.20,
       timing = c(1, 2, 3, 4) / 4, spend = "pocock", param = 1, p1 = 0.30, p2 = 0.20, ratio = 1),
  list(name = "survival_hsd_k3_t4", endpoint = "survival", testType = 4, sided = 1, alpha = 0.025, beta = 0.10,
       timing = c(0.4, 0.7, 1), spend = "hsd", param = -4, fut = "hsd", fparam = -2, hr = 0.7, ratio = 1),
  list(name = "binary_power_k2_t4", endpoint = "binary", testType = 4, sided = 1, alpha = 0.025, beta = 0.15,
       timing = c(0.5, 1), spend = "landemets", param = 3, fut = "obf", fparam = 1, p1 = 0.15, p2 = 0.25, ratio = 1.5)
)

num <- function(x) if (is.null(x)) "null" else paste0("[", paste(trimws(formatC(x, digits = 17, format = "g")), collapse = ", "), "]")
scal <- function(x) trimws(formatC(x, digits = 17, format = "g"))
str1 <- function(x) paste0("\"", x, "\"")
out <- character(0)
for (sc in scen) {
  d <- design(sc)
  inp <- sapply(setdiff(names(sc), "name"), function(nm) {
    v <- sc[[nm]]
    paste0(str1(nm), ": ", if (is.character(v)) str1(v) else if (length(v) > 1) num(v) else scal(v))
  })
  out <- c(out, paste0("    {\"name\": ", str1(sc$name), ",\n     \"input\": {", paste(inp, collapse = ", "), "},\n",
    "     \"nfix\": ", scal(d$nfix), ", \"nI\": ", num(d$nI), ", \"en\": ", num(d$en), ",\n",
    "     \"upper\": ", num(d$upper), ", \"lower\": ", num(d$lower), "}"))
  cat(sc$name, ": nfix =", format(d$nfix, digits = 12), " nmax =", format(d$nI[length(d$nI)], digits = 12),
      " EN =", format(d$en, digits = 10), "\n  upper =", format(d$upper, digits = 10), "\n")
  if (!is.null(d$lower)) cat("  lower =", format(d$lower, digits = 10), "\n")
}
json <- paste0("{\n  \"generatedBy\": \"gsdesign/tests/sample-size-reference.R (base R ", R.version$major, ".", R.version$minor,
  " + mvtnorm ", as.character(packageVersion("mvtnorm")), ", Miwa 4096 steps, uniroot tol 1e-13)\",\n",
  "  \"scenarios\": [\n", paste(out, collapse = ",\n"), "\n  ]\n}\n")
writeLines(json, "sample-size-fixture.json")
cat("wrote sample-size-fixture.json\n")
