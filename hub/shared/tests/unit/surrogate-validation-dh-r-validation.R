## surrogate-validation-dh-r-validation.R -- R reference for the Daniels-Hughes model on the surrogate-validation
## page (shared/surrogate-daniels-hughes.js).
##
## Model (Daniels & Hughes 1997, Stat Med 16:1965-82):
##   (s_i, f_i) ~ N((gamma_i, theta_i), S_i),  theta_i ~ N(alpha + beta * gamma_i, tau^2),  gamma_i flat,
##   alpha ~ N(0, aSD^2), beta ~ N(0, bSD^2), tau ~ Uniform(0, max) or half-normal(scale).
## No R package fits this model without JAGS/Stan, so the page is checked against three independent pieces of R:
##  (1) the posterior on R's own grid: Gauss-Legendre nodes from the Golub-Welsch eigenproblem, linear pieces in
##      beta with geometric break points and geometric pieces in tau, with alpha and the gamma_i integrated
##      analytically. Run at 24 and 36 nodes a piece; the two must agree ("refCheck" in the output, in posterior
##      SDs). Different code, node sets and panels from the page (Newton nodes, sinh and log scales). Gives the log
##      marginal likelihood, posterior means and SDs, and the posterior CDF at chosen points for alpha, beta, tau.
##  (2) nested adaptive quadrature, integrate() over tau inside integrate() over beta, for one dataset: a different
##      method again (adaptive Gauss-Kronrod), slow, so only one dataset.
##  (3) a Gibbs sampler of the FULL model, gamma_i and theta_i kept in (two datasets). It does not use the
##      analytic reduction at all, so it checks the model the page claims to fit, within Monte-Carlo error.
##
## Run: Rscript surrogate-validation-dh-r-validation.R > surrogate-validation-dh-r-validation.json
## Parts: DH_PART any of "Q" (grid, all datasets), "N" (nested integrate), "G" (Gibbs). Default "QNG".
PART <- if (exists("PART")) PART else Sys.getenv("DH_PART", "QNG")
num <- function(x) paste(sprintf("%.17g", x), collapse = ",")
gl <- function(n) { i <- 1:(n - 1); e <- eigen(matrix(0, n, n) + replace(matrix(0, n, n), cbind(i, i + 1), i / sqrt(4 * i^2 - 1)) + replace(matrix(0, n, n), cbind(i + 1, i), i / sqrt(4 * i^2 - 1)), symmetric = TRUE)
  o <- order(e$values); list(x = e$values[o], w = 2 * e$vectors[1, o]^2) }

setup <- function(d) with(d, {
  k <- length(s); uni <- tau$type == "uniform"; tmax <- if (uni) tau$max else 15 * tau$scale
  lpt <- function(t) if (uni) rep(-log(tau$max), length(t)) else log(2) + dnorm(t, 0, tau$scale, log = TRUE)
  core <- function(b, t) {   # scalar beta, vector tau: log kernel with alpha integrated out, and alpha | beta, tau
    v <- outer(t^2, seF^2 - 2 * b * rho * seF * seS + b^2 * seS^2, "+"); w <- 1 / v; r <- f - b * s
    A <- rowSums(w) + 1 / aSD^2; m <- as.vector(w %*% r) / A
    q <- rowSums(w * (matrix(r, length(t), k, byrow = TRUE) - m)^2) + m^2 / aSD^2
    list(l = -0.5 * rowSums(log(v)) - 0.5 * k * log(2 * pi) - 0.5 * log(aSD^2 * A) - 0.5 * q + dnorm(b, 0, bSD, log = TRUE) + lpt(t), m = m, V = 1 / A)
  }
  tau0 <- 0.1 * min(seF * sqrt(1 - rho^2))
  # locate the posterior roughly, for the break points
  wl <- lm(f ~ s, weights = 1 / seF^2); c0 <- unname(coef(wl)[2]); s0 <- unname(sqrt(vcov(wl)[2, 2])); lim <- 12.5 * bSD
  bg <- c0 + s0 * sinh(seq(-asinh((lim + abs(c0)) / s0), asinh((lim + abs(c0)) / s0), length.out = 801))
  tg <- exp(seq(log(tau0 / 10), log(tmax), length.out = 80)); dt <- diff(c(0, tg))
  G <- t(sapply(bg, function(b) core(b, tg)$l)); M <- max(G)
  mb <- as.vector(exp(G - M) %*% dt); wb <- mb * c(diff(bg)[1], (diff(bg, lag = 2)) / 2, rev(diff(bg))[1]); wb <- wb / sum(wb)
  cb <- cumsum(wb); bc <- bg[which.min(abs(cb - 0.5))]; bs <- (bg[which.min(abs(cb - 0.84))] - bg[which.min(abs(cb - 0.16))]) / 2
  if (!(bs > 0)) bs <- s0
  bbr <- sort(unique(c(-lim, lim, bc + bs * c(-1.6^(0:120), -0.5, 0, 0.5, 1.6^(0:120))))); bbr <- bbr[bbr >= -lim & bbr <= lim]
  tbr <- c(0, tau0 * 2^(0:200)); tbr <- c(tbr[tbr < tmax], tmax)
  list(core = core, M = M, bbr = bbr, tbr = tbr, lim = lim, tmax = tmax, tau0 = tau0)
})

## (1) grid reference. n nodes a piece; bup / tup cut the range (for a CDF).
grid <- function(S, n, bup = Inf, tup = Inf) {
  q <- gl(n); pts <- function(br) { lo <- head(br, -1); hi <- br[-1]; list(x = as.vector(outer(q$x, (hi - lo) / 2) + rep((hi + lo) / 2, each = n)), w = as.vector(outer(q$w, (hi - lo) / 2))) }
  B <- pts(c(S$bbr[S$bbr < bup], min(bup, S$lim))); TT <- pts(c(S$tbr[S$tbr < tup], min(tup, S$tmax)))
  C <- lapply(B$x, function(b) S$core(b, TT$x))
  W <- sapply(C, function(z) exp(z$l - S$M) * TT$w) * rep(B$w, each = length(TT$x))   # tau in rows, beta in columns
  list(b = B$x, t = TT$x, W = W, m = sapply(C, function(z) z$m), V = sapply(C, function(z) z$V))
}
summ <- function(S, n) {
  g <- grid(S, n); Z <- sum(g$W); wb <- colSums(g$W) / Z; wt <- rowSums(g$W) / Z; P <- g$W / Z
  mB <- sum(wb * g$b); sB <- sqrt(sum(wb * (g$b - mB)^2)); mT <- sum(wt * g$t); sT <- sqrt(sum(wt * (g$t - mT)^2))
  mA <- sum(P * g$m); sA <- sqrt(sum(P * (g$V + (g$m - mA)^2)))
  list(g = g, Z = Z, P = P, lml = S$M + log(Z), mA = mA, sA = sA, mB = mB, sB = sB, mT = mT, sT = sT)
}
ref <- function(d) {
  S <- setup(d); a <- summ(S, 36); a0 <- summ(S, 24)
  xb <- c(a$mB - 1.5 * a$sB, a$mB, a$mB + a$sB, 0); xa <- c(a$mA - 1.5 * a$sA, a$mA, a$mA + a$sA, 0); xt <- pmin(c(0.3 * a$mT, a$mT, a$mT + 1.5 * a$sT), 0.98 * S$tmax)
  cdfs <- function(z, n) list(b = sapply(xb, function(x) sum(grid(S, n, bup = x)$W) / z$Z), t = sapply(xt, function(x) sum(grid(S, n, tup = x)$W) / z$Z),
                              a = sapply(xa, function(x) sum(z$P * pnorm((x - z$g$m) / sqrt(z$g$V)))))
  F <- cdfs(a, 36); F0 <- cdfs(a0, 24)
  chk <- max(abs(a$lml - a0$lml), abs(c(a$mA - a0$mA, a$sA - a0$sA) / a$sA), abs(c(a$mB - a0$mB, a$sB - a0$sB) / a$sB), abs(c(a$mT - a0$mT, a$sT - a0$sT) / a$sT), abs(unlist(F) - unlist(F0)))
  sprintf('"refCheck":%s,"logMarginal":%s,"alpha":{"mean":%s,"sd":%s,"x":[%s],"cdf":[%s]},"beta":{"mean":%s,"sd":%s,"x":[%s],"cdf":[%s]},"tau":{"mean":%s,"sd":%s,"x":[%s],"cdf":[%s]}',
          num(chk), num(a$lml), num(a$mA), num(a$sA), num(xa), num(F$a), num(a$mB), num(a$sB), num(xb), num(F$b), num(a$mT), num(a$sT), num(xt), num(F$t))
}

## (2) nested adaptive quadrature (slow): log marginal likelihood, posterior means, and P(beta < 0).
nested <- function(d) {
  S <- setup(d); bbr <- S$bbr[seq(1, length(S$bbr), by = 2)]; bbr <- sort(unique(c(bbr, -S$lim, S$lim))); tbr <- sort(unique(c(S$tbr[seq(1, length(S$tbr), by = 3)], S$tmax)))
  inner <- function(b, g) { tot <- 0
    for (i in seq_len(length(tbr) - 1)) tot <- tot + integrate(function(t) { z <- S$core(b, t); exp(z$l - S$M) * g(b, t, z) }, tbr[i], tbr[i + 1], rel.tol = 1e-10, abs.tol = 0, subdivisions = 500L, stop.on.error = FALSE)$value
    tot }
  nest <- function(g = function(b, t, z) 1, bup = S$lim) { br <- c(bbr[bbr < bup], bup); tot <- 0
    for (i in seq_len(length(br) - 1)) tot <- tot + integrate(function(bv) vapply(bv, function(b) inner(b, g), 0), br[i], br[i + 1], rel.tol = 1e-9, abs.tol = 0, subdivisions = 500L, stop.on.error = FALSE)$value
    tot }
  Z <- nest()
  sprintf('{"id":"%s","logMarginal":%s,"alphaMean":%s,"betaMean":%s,"tauMean":%s,"pBetaNegative":%s}', d$id, num(S$M + log(Z)), num(nest(function(b, t, z) z$m) / Z), num(nest(function(b, t, z) b) / Z), num(nest(function(b, t, z) t) / Z), num(nest(bup = 0) / Z))
}

## Gibbs sampler of the full model (tau ~ Uniform(0, max) only).
gibbs <- function(d, n = 200000L, burn = 20000L, seed = 20261215L) {
  set.seed(seed); s <- d$s; f <- d$f; sF <- d$seF; sS <- d$seS; rho <- d$rho; k <- length(s); U <- d$tau$max
  g <- s; th <- f; a <- 0; b <- 0; t2 <- 0.01; keep <- matrix(0, n, 3)
  vg <- sS^2 * (1 - rho^2); vt <- sF^2 * (1 - rho^2)
  for (it in seq_len(n + burn)) {
    # gamma_i | rest: s_i | f_i gives N(s_i - rho sS/sF (f_i - theta_i), sS^2 (1 - rho^2)); the regression gives precision b^2 / tau^2
    p <- 1 / vg + b^2 / t2; g <- rnorm(k, ((s - rho * sS / sF * (f - th)) / vg + b * (th - a) / t2) / p, 1 / sqrt(p))
    # theta_i | rest
    p <- 1 / vt + 1 / t2; th <- rnorm(k, ((f - rho * sF / sS * (s - g)) / vt + (a + b * g) / t2) / p, 1 / sqrt(p))
    # alpha, beta | rest (jointly: a 2 x 2 normal)
    X <- cbind(1, g); P <- crossprod(X) / t2 + diag(c(1 / d$aSD^2, 1 / d$bSD^2)); R <- chol(P)
    ab <- backsolve(R, forwardsolve(t(R), crossprod(X, th) / t2) + rnorm(2)); a <- ab[1]; b <- ab[2]
    # tau^2 | rest: p(tau) flat on (0, U)  =>  tau^2 ~ inverse-gamma((k - 1) / 2, SS / 2) cut at U^2
    SS <- sum((th - a - b * g)^2); repeat { t2 <- 1 / rgamma(1, (k - 1) / 2, SS / 2); if (t2 < U^2) break }
    if (it > burn) keep[it - burn, ] <- c(a, b, sqrt(t2))
  }
  nb <- 60L; len <- n %/% nb; bm <- sapply(1:3, function(j) colMeans(matrix(keep[seq_len(nb * len), j], len, nb)))
  sprintf('{"n":%d,"mean":[%s],"mcse":[%s],"sd":[%s]}', n, num(colMeans(keep)), num(apply(bm, 2, sd) / sqrt(nb)), num(apply(keep, 2, sd)))
}

ex <- list(s = c(-9.4, -4.3, -8.7, -7.0, -11.0, -2.3, -5.6, -12.4, -1.2, -6.5), f = c(-0.33, -0.10, -0.22, -0.36, -0.30, -0.16, -0.21, -0.24, -0.09, -0.12),
           seF = c(0.06, 0.07, 0.09, 0.06, 0.08, 0.05, 0.07, 0.09, 0.06, 0.08), seS = c(0.7, 0.8, 0.9, 0.6, 0.8, 0.6, 0.7, 1.0, 0.7, 0.9), rho = rep(0.2, 10))
sub <- function(d, i) lapply(d, function(x) x[i])
V <- sqrt(1000); U2 <- list(type = "uniform", max = 2)
mk <- function(id, d, aSD = V, bSD = V, tau = U2) c(list(id = id, aSD = aSD, bSD = bSD, tau = tau), d)
i20 <- 1:20
D <- list(
  mk("page-example", ex),
  mk("page-example-halfnormal", ex, 10, 10, list(type = "halfnormal", scale = 0.5)),
  mk("k3", sub(ex, 1:3)),
  mk("k5-rho0.8", list(s = c(-0.9, -0.4, -0.6, -0.2, -0.75), f = c(-0.5, -0.15, -0.38, -0.05, -0.33), seF = c(0.12, 0.1, 0.15, 0.09, 0.11), seS = c(0.15, 0.12, 0.2, 0.1, 0.14), rho = rep(0.8, 5))),
  mk("k6-rho-negative", list(s = c(0.2, 0.9, 0.5, 1.4, 0.1, 0.7), f = c(0.05, 0.6, 0.2, 0.75, 0.15, 0.3), seF = c(0.05, 0.3, 0.12, 0.2, 0.08, 0.25), seS = c(0.3, 0.08, 0.15, 0.25, 0.05, 0.1), rho = c(-0.6, -0.3, -0.6, -0.1, -0.5, -0.4))),
  mk("k8-heterogeneous", list(s = c(-1.2, -0.8, -0.3, -1.6, -0.5, -1.0, -0.1, -1.4), f = c(-0.2, -0.9, 0.3, -0.6, -0.7, 0.1, -0.3, -1.3), seF = c(0.1, 0.12, 0.09, 0.15, 0.1, 0.11, 0.08, 0.14), seS = c(0.1, 0.1, 0.12, 0.15, 0.09, 0.1, 0.08, 0.13), rho = c(0.3, 0.1, 0.4, 0.2, 0, 0.5, 0.3, 0.2))),
  mk("k12-no-slope", list(s = c(-2.1, 0.4, 1.3, -0.7, 2.2, -1.5, 0.9, -0.2, 1.8, -1.1, 0.1, 2.6), f = c(0.12, 0.05, 0.2, 0.02, 0.09, 0.15, -0.03, 0.11, 0.07, 0.18, 0.01, 0.1),
                          seF = rep(c(0.07, 0.09, 0.06), 4), seS = rep(c(0.3, 0.4), 6), rho = rep(c(0.1, -0.1, 0.3), 4))),
  mk("raw-units", list(s = c(-10, -6.5, -3, -8, -2, -5, -9), f = c(38, 27, 11, 30, 9, 22, 31), seF = c(3, 2.5, 2, 4, 2, 3, 3.5), seS = c(1, 0.8, 1.2, 1, 0.9, 1.1, 1), rho = c(0.3, 0.3, 0.2, 0.4, 0.1, 0.3, 0.2)), 100, 100, list(type = "uniform", max = 50)),
  mk("k20", list(s = -0.1 - 0.06 * i20 + 0.15 * sin(i20), f = 0.02 - 0.03 * i20 + 0.12 * cos(2 * i20), seF = 0.05 + 0.04 * abs(sin(3 * i20)), seS = 0.08 + 0.05 * abs(cos(i20)), rho = 0.5 * sin(i20 / 3))),
  mk("tau-at-limit", list(s = c(-1.2, -0.8, -0.3, -1.6, -0.5, -1.0, -0.1, -1.4), f = c(-0.2, -0.9, 0.3, -0.6, -0.7, 0.1, -0.3, -1.3), seF = c(0.1, 0.12, 0.09, 0.15, 0.1, 0.11, 0.08, 0.14), seS = c(0.1, 0.1, 0.12, 0.15, 0.09, 0.1, 0.08, 0.13), rho = c(0.3, 0.1, 0.4, 0.2, 0, 0.5, 0.3, 0.2)), V, V, list(type = "uniform", max = 0.3)),
  mk("precise", list(s = c(0.11, 0.25, 0.4, 0.52, 0.68, 0.8), f = c(0.056, 0.124, 0.201, 0.262, 0.338, 0.401), seF = c(0.005, 0.006, 0.004, 0.005, 0.007, 0.005), seS = c(0.01, 0.012, 0.008, 0.01, 0.011, 0.009), rho = rep(0.4, 6))),
  mk("k4-halfnormal1", list(s = c(0.3, -0.5, 1.1, 0.6), f = c(0.4, -0.2, 0.7, 0.9), seF = c(0.2, 0.25, 0.3, 0.2), seS = c(0.2, 0.3, 0.25, 0.15), rho = c(0, 0.5, -0.2, 0.3)), 5, 5, list(type = "halfnormal", scale = 1)))
inp <- function(d) sprintf('"id":"%s","pairs":{"s":[%s],"f":[%s],"seF":[%s],"seS":[%s],"rho":[%s]},"alphaSD":%s,"betaSD":%s,"tauPrior":%s', d$id, num(d$s), num(d$f), num(d$seF), num(d$seS), num(d$rho), num(d$aSD), num(d$bSD),
  if (d$tau$type == "uniform") sprintf('{"type":"uniform","max":%s}', num(d$tau$max)) else sprintf('{"type":"halfnormal","scale":%s}', num(d$tau$scale)))
out <- character(0)
if (grepl("Q", PART)) for (d in D) out <- c(out, sprintf("{%s,%s}", inp(d), ref(d)))
ns <- character(0)
if (grepl("N", PART)) ns <- nested(D[[4]])
gb <- character(0)
if (grepl("G", PART)) for (j in c(1, 6)) gb <- c(gb, sprintf('{"id":"%s","gibbs":%s}', D[[j]]$id, gibbs(D[[j]])))
cat(sprintf('{"reference":"R %s: Gauss-Legendre grid at 24 and 36 nodes; nested integrate(); Gibbs sampler of the full model","cases":[\n%s\n],"nested":[\n%s\n],"gibbs":[\n%s\n]}\n', paste(R.version$major, R.version$minor, sep = "."), paste(out, collapse = ",\n"), paste(ns, collapse = ",\n"), paste(gb, collapse = ",\n")))
