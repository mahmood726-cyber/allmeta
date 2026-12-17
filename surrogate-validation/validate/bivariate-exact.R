# Bivariate random-effects model for trial-level surrogacy: reference values for shared/surrogate-bivariate.js.
#
# Run: Rscript bivariate-exact.R > bivariate-exact.json   (needs mvmeta; also runs in the repo's bundled webR)
#
# For each dataset and for REML and ML this prints
#   exact  : the optimum found here from the exact matrix-form gradient (nlminb from several starts, then
#            Newton steps until the gradient is at rounding level), written independently of the page;
#   mvmeta : what mvmeta::mvmeta() reports (its optimiser stops earlier, so it sits a little off the optimum);
#   ci     : the profile-likelihood 95% interval for the between-trial correlation, by uniroot on the
#            profile deviance. metafor also provides correlation profile intervals via confint(fit, rho=1).
suppressMessages(library(mvmeta))
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (!is.finite(x)) "null" else format(x, digits = 17)
vec <- function(x) paste0("[", paste(sapply(x, num), collapse = ","), "]")

datasets <- list()
add <- function(id, s, f, seS, seF, rw) datasets[[length(datasets) + 1]] <<- list(id = id, s = s, f = f, seS = seS, seF = seF, rw = rw)
with(berkey98, add("berkey98 (PD, AL; k = 5)", PD, AL, sqrt(var_PD), sqrt(var_AL), cov_PD_AL / sqrt(var_PD * var_AL)))
with(hyp, add("hyp (SBP, DBP; k = 10)", sbp, dbp, sbp_se, dbp_se, rho))
with(p53[!is.na(p53$y1) & !is.na(p53$y2), ], add("p53 (overall, disease-free survival; complete rows)", y1, y2, sqrt(V1), sqrt(V2), rep(0, length(y1))))
# written for this check
add("strong surrogate, k = 12",
    c(-0.82, -0.55, -0.31, -0.64, -0.12, -0.95, -0.40, -0.22, -0.71, -0.05, -0.48, -0.60),
    c(-0.40, -0.30, -0.12, -0.36, -0.02, -0.52, -0.25, -0.06, -0.33,  0.04, -0.20, -0.35),
    c(0.10, 0.12, 0.09, 0.15, 0.11, 0.14, 0.08, 0.10, 0.13, 0.09, 0.12, 0.10),
    c(0.08, 0.10, 0.07, 0.11, 0.09, 0.12, 0.07, 0.08, 0.10, 0.08, 0.09, 0.08),
    c(0.30, 0.25, 0.35, 0.20, 0.30, 0.28, 0.32, 0.26, 0.24, 0.31, 0.27, 0.29))
add("page example with SE(surrogate) 0.3, no within-trial correlation",
    c(-1.2, -2.5, -3.1, -4.8, -5.5, -6.9, -8.2, -9.4), c(-0.03, -0.10, -0.08, -0.18, -0.22, -0.20, -0.31, -0.36),
    rep(0.3, 8), c(0.06, 0.07, 0.05, 0.08, 0.06, 0.09, 0.07, 0.08), rep(0, 8))
add("weak association, k = 9",
    c(0.10, -0.35, 0.42, -0.08, 0.25, -0.51, 0.33, 0.02, -0.19), c(0.30, 0.11, -0.22, 0.45, -0.38, 0.05, 0.27, -0.41, 0.16),
    c(0.10, 0.12, 0.11, 0.09, 0.13, 0.10, 0.12, 0.11, 0.10), c(0.12, 0.10, 0.13, 0.11, 0.12, 0.10, 0.11, 0.13, 0.12), rep(0.2, 9))
add("negative surrogate, large scale (mmHg vs log HR)",
    c(-12.1, -4.3, -9.8, -15.2, -1.0, -7.7, -10.9), c(0.02, 0.21, 0.08, -0.05, 0.30, 0.15, 0.03),
    c(1.5, 2.0, 1.2, 2.5, 1.7, 1.0, 1.4), c(0.06, 0.08, 0.05, 0.09, 0.07, 0.05, 0.06), c(-0.10, -0.20, -0.15, -0.10, -0.25, -0.20, -0.15))
add("few noisy trials (boundary expected), k = 4",
    c(-0.30, -0.10, -0.52, -0.21), c(-0.15, -0.02, -0.30, -0.14), c(0.20, 0.22, 0.25, 0.18), c(0.15, 0.16, 0.18, 0.14), rep(0.3, 4))
add("no between-trial variation in the final effect, k = 6",
    c(-0.9, -0.2, -0.6, 0.1, -1.3, -0.4), c(-0.20, -0.22, -0.19, -0.21, -0.20, -0.18),
    c(0.10, 0.12, 0.11, 0.10, 0.13, 0.12), c(0.10, 0.11, 0.10, 0.12, 0.10, 0.11), rep(0.1, 6))

sym <- function(M) (M + t(M)) / 2
# negative log (restricted) likelihood and d(nll) = 0.5 tr(M dPsi)
core <- function(Psi, d, reml) {
  k <- length(d$s); W <- matrix(0, 2, 2); z <- c(0, 0); sld <- 0; P <- vector("list", k)
  for (i in 1:k) {
    S <- matrix(c(d$seS[i]^2, d$rw[i] * d$seS[i] * d$seF[i], d$rw[i] * d$seS[i] * d$seF[i], d$seF[i]^2), 2)
    V <- S + Psi; P[[i]] <- solve(V); W <- W + P[[i]]; z <- z + P[[i]] %*% c(d$s[i], d$f[i])
    sld <- sld + as.numeric(determinant(V)$modulus)
  }
  Wi <- solve(W); mu <- as.numeric(Wi %*% z); q <- 0; M <- matrix(0, 2, 2)
  for (i in 1:k) {
    r <- c(d$s[i], d$f[i]) - mu; u <- P[[i]] %*% r; q <- q + sum(r * u)
    M <- M + P[[i]] - u %*% t(u); if (reml) M <- M - P[[i]] %*% Wi %*% P[[i]]
  }
  nll <- 0.5 * (sld + q + if (reml) as.numeric(determinant(W)$modulus) else 0) + 0.5 * (2 * k - if (reml) 2 else 0) * log(2 * pi)
  list(nll = nll, M = sym(M), mu = mu, Wi = Wi)
}
PsiL <- function(x) { L <- matrix(c(x[1], x[2], 0, x[3]), 2); L %*% t(L) }
fL <- function(x, d, reml) core(PsiL(x), d, reml)$nll
gL <- function(x, d, reml) { L <- matrix(c(x[1], x[2], 0, x[3]), 2); G <- core(PsiL(x), d, reml)$M %*% L; c(G[1, 1], G[2, 1], G[2, 2]) }
PsiR <- function(x, rho) matrix(c(x[1]^2, rho * x[1] * x[2], rho * x[1] * x[2], x[2]^2), 2)
fR <- function(x, d, reml, rho) core(PsiR(x, rho), d, reml)$nll
gR <- function(x, d, reml, rho) { M <- core(PsiR(x, rho), d, reml)$M; c(M[1, 1] * x[1] + M[1, 2] * rho * x[2], M[2, 2] * x[2] + M[1, 2] * rho * x[1]) }
newton <- function(x, g, ...) {
  for (it in 1:15) {
    g0 <- g(x, ...); if (sqrt(sum(g0^2)) < 1e-13) break
    n <- length(x); J <- matrix(0, n, n)
    for (j in 1:n) { h <- 1e-5 * max(1e-3, abs(x[j])); e <- replace(numeric(n), j, h); J[, j] <- (g(x + e, ...) - g(x - e, ...)) / (2 * h) }
    st <- tryCatch(solve(J, -g0), error = function(e) NULL); if (is.null(st)) break
    if (sqrt(sum(g(x + st, ...)^2)) >= sqrt(sum(g0^2))) break
    x <- x + st
  }
  x
}
fitExact <- function(d, reml) {
  ss <- sd(d$s); sf <- sd(d$f); best <- NULL
  for (sc in c(1, 0.3, 0.05)) for (r in c(0, 0.6, -0.6, 0.95, -0.95)) {
    x0 <- c(ss * sc, r * sf * sc, sf * sc * sqrt(1 - r^2))
    o <- tryCatch(nlminb(x0, fL, gL, d = d, reml = reml, control = list(rel.tol = 1e-15, x.tol = 1e-14, iter.max = 2000, eval.max = 4000)), error = function(e) NULL)
    if (is.null(o)) next
    x <- newton(o$par, gL, d = d, reml = reml); v <- fL(x, d, reml)
    if (is.null(best) || v < best$v - 1e-12) best <- list(x = x, v = v)
  }
  Psi <- PsiL(best$x); cr <- core(Psi, d, reml)
  list(Psi = Psi, mu = cr$mu, Wi = cr$Wi, nll = cr$nll, grad = sqrt(sum(gL(best$x, d, reml)^2)))
}
# profile at fixed rho: both between-trial standard deviations kept >= 0 by box constraints (nlminb), so the
# covariance has the sign of rho; the page instead works on the log variances.
prof <- function(rho, d, reml, warm) {
  best <- Inf
  for (x0 in list(warm, c(sd(d$s), sd(d$f)), c(sd(d$s), sd(d$f)) * 0.3, c(sd(d$s), sd(d$f) * 0.05), c(sd(d$s) * 0.05, sd(d$f)), c(sd(d$s), sd(d$f)) * 0.02)) {
    o <- tryCatch(nlminb(x0, fR, gR, d = d, reml = reml, rho = rho, lower = c(0, 0), control = list(rel.tol = 1e-15, x.tol = 1e-14, iter.max = 2000, eval.max = 4000)), error = function(e) NULL)
    if (!is.null(o)) { x <- o$par; if (all(x > 1e-8)) { x2 <- newton(x, gR, d = d, reml = reml, rho = rho); if (all(x2 > 0)) x <- x2 }; best <- min(best, fR(x, d, reml, rho)) }
  }
  best
}

out <- character(0)
for (d in datasets) {
  k <- length(d$s); res <- character(0)
  S <- cbind(d$seS^2, d$rw * d$seS * d$seF, d$seF^2)
  for (method in c("reml", "ml")) {
    reml <- method == "reml"; e <- fitExact(d, reml); Psi <- e$Psi
    a <- Psi[1, 1]; b <- Psi[2, 2]; tiny <- 1e-12 * c(var(d$s) + mean(d$seS^2), var(d$f) + mean(d$seF^2))
    rho <- if (a < tiny[1] || b < tiny[2]) NA else Psi[1, 2] / sqrt(a * b)
    ci <- c(NA, NA)
    if (!is.na(rho)) {
      rho <- max(-1, min(1, rho)); if (1 - abs(rho) < 1e-9) rho <- sign(rho)
      warm <- sqrt(c(a, b)); cut <- qchisq(0.95, 1)
      dev <- function(r) 2 * (prof(r, d, reml, warm) - e$nll) - cut
      ci[1] <- if (rho <= -1 || dev(-1) <= 0) -1 else uniroot(dev, c(-1, rho), tol = 1e-12)$root
      ci[2] <- if (rho >= 1 || dev(1) <= 0) 1 else uniroot(dev, c(rho, 1), tol = 1e-12)$root
    }
    m <- tryCatch(mvmeta(cbind(d$s, d$f) ~ 1, S = S, method = method), error = function(err) NULL)
    mv <- if (is.null(m)) "null" else sprintf('{"mu":%s,"psi":%s,"logLik":%s,"se":%s}', vec(coef(m)), vec(c(m$Psi[1, 1], m$Psi[2, 2], m$Psi[1, 2])), num(as.numeric(logLik(m))), vec(sqrt(diag(vcov(m)))))
    res <- c(res, sprintf('"%s":{"exact":{"mu":%s,"se":%s,"covMu":%s,"psi":%s,"rho":%s,"logLik":%s,"gradNorm":%s},"ci_rho":%s,"mvmeta":%s}',
      method, vec(e$mu), vec(sqrt(diag(e$Wi))), num(e$Wi[1, 2]), vec(c(a, b, Psi[1, 2])), num(rho), num(-e$nll), num(e$grad), vec(ci), mv))
  }
  out <- c(out, sprintf('  {"id":"%s","s":%s,"f":%s,"seS":%s,"seF":%s,"rw":%s,\n   %s}', d$id, vec(d$s), vec(d$f), vec(d$seS), vec(d$seF), vec(d$rw), paste(res, collapse = ",\n   ")))
}
cat(sprintf('{"R":"%s","mvmeta":"%s","cases":[\n%s\n]}\n', paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("mvmeta")), paste(out, collapse = ",\n")))
