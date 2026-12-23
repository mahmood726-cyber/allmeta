## registry-survival: the two parts of shared/vendor/registry-ipd/engine.js that PR #1023 left without an R
## reference. Independent base-R code (no package fits these rules); prints registry-survival-tierb-rp-r-validation.json.
##   rp      fitRoystonParmar(): least squares of log(-log S) on the Royston-Parmar restricted cubic spline basis of
##           log t (basis as flexsurv::basis / Royston & Parmar 2002; knots at the type-7 quantiles the engine uses),
##           fitted with lm.fit(). The engine adds a ridge of 1e-8 to the normal equations; R does not.
##   arm     parametricArm(): inverse-CDF exponential / Weibull times from given uniforms, administrative cut-off
##           half-way between the E-th and (E+1)-th ordered time so that exactly E events are observed.
##   tierb   reconstructTierB() bootstrap envelope: the same generative rule simulated in R with R's own random
##           numbers (2,000 draws); 2.5% and 97.5% quantiles of the Cox log HR (Breslow), of the experimental-arm
##           Kaplan-Meier median and of the RMST difference, with Monte Carlo standard errors from batches.
set.seed(20261216)
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")

## ---------------- Royston-Parmar basis, least squares ----------------
rp_basis <- function(x, k) { m <- length(k); pos3 <- function(z) pmax(z, 0)^3; B <- cbind(1, x)
  if (m > 2) for (j in 2:(m - 1)) { lam <- (k[m] - k[j]) / (k[m] - k[1]); B <- cbind(B, pos3(x - k[j]) - lam * pos3(x - k[1]) - (1 - lam) * pos3(x - k[m])) }
  B }
rp <- character(0)
for (i in 1:60) {
  n <- sample(3:14, 1); t <- sort(round(runif(n, 0.5, 48) * c(1, 30, 0.1)[1 + i %% 3], 3)); while (any(diff(t) <= 0)) t <- sort(round(runif(n, 0.5, 48) * c(1, 30, 0.1)[1 + i %% 3], 3))
  sc <- median(t); S <- switch(1 + i %% 3, exp(-log(2) * (t / sc)^runif(1, 0.6, 2)), 1 / (1 + (t / sc)^runif(1, 1, 3)), plnorm(t, log(sc), runif(1, 0.5, 1.2), lower.tail = FALSE))
  S <- round(pmin(0.995, pmax(0.01, S * exp(rnorm(n, 0, 0.01)))), 4); S <- rev(cummax(rev(S)))
  x <- log(t); y <- log(-log(S)); ndf <- if (n >= 8) 3 else if (n >= 5) 2 else 1
  k <- c(x[1], if (ndf > 1) as.numeric(quantile(x, (1:(ndf - 1)) / ndf, type = 7)), x[n])
  g <- lm.fit(rp_basis(x, k), y)$coefficients
  tg <- signif(c(t[1] / 2, t, (t[-1] + t[-n]) / 2, t[n] * c(1.5, 3)), 8)
  rp <- c(rp, sprintf('{"id":"R%d","t":%s,"S":%s,"df":%d,"knots":%s,"gamma":%s,"tg":%s,"pred":%s}', i, arr(t), arr(S), ndf, arr(k), arr(g), arr(tg), arr(exp(-exp(as.vector(rp_basis(log(tg), k) %*% g))))))
}

## ---------------- one parametric arm from given uniforms ----------------
one_arm <- function(u, median, shape, E, cutoff) { N <- length(u); u <- pmax(1e-12, u)
  T <- if (shape == 1) -log(u) / (log(2) / median) else (median / log(2)^(1 / shape)) * (-log(u))^(1 / shape)
  C <- cutoff
  if (!is.na(E)) { if (E == 0) C <- -1 else if (E == N) C <- Inf else { s <- sort(T); C <- (s[E] + s[E + 1]) / 2 } }
  ev <- T <= C; list(time = ifelse(ev, T, if (is.finite(C)) pmin(T, max(C, 0)) else T), status = as.integer(ev)) }
arm <- character(0)
for (i in 1:60) {
  N <- sample(c(8, 40, 150, 400), 1); med <- signif(runif(1, 2, 40), 5); shape <- c(1, 1, 0.7, 1.6)[1 + i %% 4]
  E <- if (i %% 5 == 0) NA else if (i %% 11 == 0) 0 else if (i %% 13 == 0) N else sample(1:(N - 1), 1); cutoff <- signif(med * runif(1, 0.8, 3), 5)
  u <- runif(N); a <- one_arm(u, med, shape, E, cutoff)
  arm <- c(arm, sprintf('{"id":"A%d","u":%s,"median":%s,"shape":%s,"E":%s,"cutoff":%s,"time":%s,"status":%s}', i, arr(u), num(med), num(shape), if (is.na(E)) "null" else as.character(E), num(cutoff), arr(a$time), arr(a$status)))
}

## ---------------- Tier B envelope by independent simulation ----------------
km_median <- function(time, status) { o <- order(time); t <- time[o]; d <- status[o]; n <- length(t); S <- cumprod(1 - d / (n:1)); w <- which(S <= 0.5 + 1e-12 & d == 1); if (length(w)) t[w[1]] else NA }
km_rmst <- function(time, status, tau) { o <- order(time); t <- time[o]; d <- status[o]; n <- length(t); S <- cumprod(1 - d / (n:1)); tt <- pmin(c(t, tau), tau); sum(c(1, S) * diff(c(0, tt))) }
cox_beta <- function(time, status, x) { o <- order(time); t <- time[o]; d <- status[o]; x <- x[o]; n <- length(t)
  r1 <- rev(cumsum(rev(x))); r0 <- rev(cumsum(rev(1 - x)))                       # at risk at each ordered time (no ties among events)
  f <- match(t, t); r1 <- r1[f]; r0 <- r0[f]; b <- 0
  for (it in 1:50) { p <- r1 * exp(b) / (r1 * exp(b) + r0); U <- sum(d * (x - p)); I <- sum(d * p * (1 - p)); if (I <= 0) break; step <- U / I; b <- b + step; if (abs(step) < 1e-12) break }
  b }
draw_tierb <- function(tr) { mm <- exp(rnorm(1) * tr$medSD); hm <- exp(rnorm(1) * tr$hrSD)
  cMed <- tr$cmed * mm; cLam <- log(2) / cMed; eLam <- cLam * tr$hr * hm
  ca <- one_arm(runif(tr$Nc), cMed, 1, tr$Ec, NA); ea <- one_arm(runif(tr$Ne), log(2) / eLam, 1, tr$Ee, NA)
  tau <- min(max(ea$time), max(ca$time))
  c(km_median(ea$time, ea$status), cox_beta(c(ea$time, ca$time), c(ea$status, ca$status), rep(1:0, c(tr$Ne, tr$Nc))), km_rmst(ea$time, ea$status, tau) - km_rmst(ca$time, ca$status, tau)) }
q7 <- function(v, p) as.numeric(quantile(v, p, type = 7, na.rm = TRUE))
tb <- character(0)
B <- 2000; nb <- 8
for (i in 1:5) {
  Nc <- sample(120:350, 1); Ne <- sample(120:350, 1); frac <- if (i == 5) 0.3 else runif(1, 0.62, 0.85)
  tr <- list(Nc = Nc, Ne = Ne, Ec = round(Nc * min(0.9, frac + 0.08)), Ee = round(Ne * frac), cmed = signif(runif(1, 6, 24), 4), hr = signif(runif(1, 0.55, 0.9), 3))
  tr$clo <- signif(tr$cmed * 0.85, 4); tr$chi <- signif(tr$cmed * 1.2, 4); tr$hlo <- signif(tr$hr * 0.8, 3); tr$hhi <- signif(tr$hr * 1.25, 3)
  tr$medSD <- (log(tr$chi) - log(tr$clo)) / (2 * 1.959964); tr$hrSD <- (log(tr$hhi) - log(tr$hlo)) / (2 * 1.959964)
  D <- t(replicate(B, draw_tierb(tr))); batch <- rep(1:nb, each = B / nb)
  qs <- function(col, p) { v <- D[, col]; c(q7(v, p), sd(sapply(1:nb, function(b) q7(v[batch == b], p))) * sqrt((B / nb) / B)) }   # value, MC SE at B draws
  reached <- mean(!is.na(D[, 1]))
  st <- sapply(list(c(2, 0.025), c(2, 0.975), c(3, 0.025), c(3, 0.975), c(1, 0.025), c(1, 0.975)), function(z) qs(z[1], z[2]))
  tb <- c(tb, sprintf('{"id":"T%d","Nc":%d,"Ne":%d,"Ec":%d,"Ee":%d,"cmed":%s,"clo":%s,"chi":%s,"hr":%s,"hlo":%s,"hhi":%s,"B":%d,"median_reached":%s,"logHR":%s,"logHR_se":%s,"rmst":%s,"rmst_se":%s,"median":%s,"median_se":%s}',
    i, Nc, Ne, tr$Ec, tr$Ee, num(tr$cmed), num(tr$clo), num(tr$chi), num(tr$hr), num(tr$hlo), num(tr$hhi), B, num(reached), arr(st[1, 1:2]), arr(st[2, 1:2]), arr(st[1, 3:4]), arr(st[2, 3:4]), arr(st[1, 5:6]), arr(st[2, 5:6])))
}
cat('{"r_version":"', R.version.string, '","reference":"independent base-R implementation",\n"rp":[\n', paste(rp, collapse = ",\n"), '\n],\n"arm":[\n', paste(arm, collapse = ",\n"), '\n],\n"tierb":[\n', paste(tb, collapse = ",\n"), '\n]}\n', sep = "")
