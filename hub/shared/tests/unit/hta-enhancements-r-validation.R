# R reference for HTA/src/engine/advancedEnhancements.js
#   part A (meta-analysis): HKSJAdjustment, ProfileLikelihoodCI  -- metafor 4.8, exact REML root
#   part B (survival): RoystonParmarSurvival, MixtureCureModel; SurvivalModelSelection of editorialRevisions.js
#       -- independent base-R likelihoods maximised with optim/nlm (no survival package is used)
#   part C (MCMC diagnostics): coda (gelman.diag, effectiveSize, geweke.diag) and the BDA R-hat formula
#   part D: mvmeta (REML) and metasens::copas, for the classes that are reported, not asserted
# Self-contained: Rscript hta-enhancements-r-validation.R > hta-enhancements-r-validation.json
# Needs metafor, meta, mvmeta, metasens, numDeriv, coda (if coda is not installed, set CODA_SRC to the
# R/ directory of a checkout of cran/coda and its files are sourced).
suppressMessages({library(metafor); library(meta)})
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g"))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
set.seed(20261216)
reml_score <- function(t2, y, v) { w <- 1/(v + t2); mu <- sum(w*y)/sum(w); -0.5*(sum(w) - sum(w^2)/sum(w)) + 0.5*sum(w^2*(y - mu)^2) }
reml_ll <- function(t2, y, v) { w <- 1/(v + t2); mu <- sum(w*y)/sum(w); -0.5*sum(log(v + t2)) - 0.5*log(sum(w)) - 0.5*sum(w*(y - mu)^2) }
reml_tau2 <- function(y, v) {           # exact REML root (largest), 0 when the score at 0 is not positive
  if (reml_score(0, y, v) <= 0) { # may still have an interior maximum; scan
    g <- exp(seq(log(min(v))-12, log(var(y) + max(v)) + 5, length.out = 4000)); s <- sapply(g, reml_score, y = y, v = v)
    if (all(s <= 0)) return(0)
  }
  g <- c(0, exp(seq(log(min(v))-12, log(var(y) + max(v)) + 8, length.out = 4000))); s <- sapply(g, reml_score, y = y, v = v)
  idx <- which(s[-length(s)] > 0 & s[-1] <= 0); if (!length(idx)) return(0)
  roots <- sapply(idx, function(i) uniroot(reml_score, c(g[i], g[i+1]), y = y, v = v, tol = .Machine$double.eps^0.9 * g[i+1])$root)
  ll <- c(sapply(roots, reml_ll, y = y, v = v), reml_ll(0, y, v)); c(roots, 0)[which.max(ll)]
}
out <- character(0)
ks <- c(2,3,3,4,5,5,6,8,10,12,15,20,30,3,4,5,6,8,10,12,15,20,5,7,9,11,6,8,10,14,4,6,25,18,7,9)
for (i in seq_along(ks)) {
  k <- ks[i]; sc <- c(1, 1e-3, 1e3, 1)[1 + i %% 4]; het <- c(0, 0.05, 0.3, 1)[1 + (i %/% 4) %% 4]
  se <- sc * runif(k, 0.05, 0.6); y <- sc * (0.3 + rnorm(k, 0, sqrt(het))) + rnorm(k, 0, se)
  if (i == 7) { y <- signif(y, 3); se[2] <- se[1]; y[2] <- y[1] }             # ties
  if (i == 9) { y <- rep(sc * 0.4, k) + sc * 1e-3 * (1:k) }                    # nearly identical effects
  if (i == 12) { se <- se * sort(abs(y - mean(y)) / max(abs(y - mean(y))) + 0.2) ; y <- y[order(abs(y - mean(y)))] } # asymmetric funnel
  v <- se^2
  t2 <- reml_tau2(y, v)
  fr <- rma(y, v, tau2 = t2, test = "adhoc"); frk <- rma(y, v, tau2 = t2, test = "knha"); pr <- predict(fr)
  fd <- rma(y, v, method = "DL", test = "adhoc"); pd <- predict(fd)
  mg <- metagen(y, se, method.tau = "DL")
  # restricted profile-likelihood interval for tau2 (95%)
  thr <- reml_ll(t2, y, v) - qchisq(0.95, 1)/2; f <- function(x) reml_ll(x, y, v) - thr
  lo <- if (t2 > 0 && f(0) < 0) uniroot(f, c(0, t2), tol = 1e-15 * (t2 + min(v)))$root else 0
  hi <- { u <- max(t2, min(v)); while (f(u) > 0) u <- u * 2; uniroot(f, c(max(t2, 0), u), tol = 1e-15 * u)$root }
  # Egger (lm of y/se on 1/se), rank test, trim-and-fill
  eg <- if (k >= 3) summary(lm(I(y/se) ~ I(1/se)))$coefficients else matrix(NA, 2, 4)
  rg <- if (k >= 3) regtest(rma(y, v, method = "FE"), model = "lm", predictor = "sei") else list(zval = NA, pval = NA)
  rk <- if (k >= 3) suppressWarnings(ranktest(y, v)) else list(tau = NA, pval = NA)
  # trim-and-fill on the plain DerSimonian-Laird model. Run on data divided by max(se): the method is
  # scale equivariant, but metafor's side regression stops with "Model matrix not of full rank" on
  # effects of order 1e-3. Estimate and SE are multiplied back.
  s0 <- max(se)
  tf <- if (k >= 3) tryCatch(suppressWarnings(trimfill(rma(y/s0, v/s0^2, method = "DL"), estimator = "L0")), error = function(e) NULL) else NULL
  if (!is.null(tf)) { tf$b <- tf$b * s0; tf$se <- tf$se * s0 }
  # the weighted regression of y on 1/v that the page calls "Peters"
  pw <- if (k >= 3) summary(lm(y ~ I(1/v), weights = 1/v))$coefficients else matrix(NA, 2, 4)
  out <- c(out, sprintf('{"id":"M%d","y":%s,"se":%s,"reml":{"tau2":%s,"b":%s,"se_adhoc":%s,"ci_adhoc":%s,"p_adhoc":%s,"se_knha":%s,"ci_knha":%s,"p_knha":%s,"se_z":%s,"pi":%s,"Q":%s,"pQ":%s},"dl":{"tau2":%s,"b":%s,"se_adhoc":%s,"ci_adhoc":%s,"pi":%s},"I2":%s,"I2ci":%s,"pl":%s,"egger":{"intercept":%s,"se":%s,"slope":%s,"t":%s,"p":%s,"regtest_t":%s,"regtest_p":%s},"rank":{"tau":%s,"p":%s},"tf":{"k0":%s,"sek0":%s,"side":"%s","b":%s,"se":%s},"wreg":{"slope":%s,"se":%s,"t":%s,"p":%s}}',
    i, arr(y), arr(se), num(t2), num(fr$b[1]), num(fr$se), arr(c(fr$ci.lb, fr$ci.ub)), num(fr$pval), num(frk$se), arr(c(frk$ci.lb, frk$ci.ub)), num(frk$pval), num(sqrt(1/sum(1/(v+t2)))), arr(c(pr$pi.lb, pr$pi.ub)), num(fr$QE), num(fr$QEp),
    num(fd$tau2), num(fd$b[1]), num(fd$se), arr(c(fd$ci.lb, fd$ci.ub)), arr(c(pd$pi.lb, pd$pi.ub)),
    num(100*mg$I2), arr(100*c(mg$lower.I2, mg$upper.I2)), arr(c(lo, hi)),
    num(eg[1,1]), num(eg[1,2]), num(eg[2,1]), num(eg[1,3]), num(eg[1,4]), num(rg$zval), num(rg$pval), num(rk$tau), num(rk$pval),
    if (is.null(tf)) "null" else num(tf$k0), if (is.null(tf)) "null" else num(tf$se.k0), if (is.null(tf)) "" else tf$side, if (is.null(tf)) "null" else num(tf$b[1]), if (is.null(tf)) "null" else num(tf$se),
    num(pw[2,1]), num(pw[2,2]), num(pw[2,3]), num(pw[2,4])))
}
# the five-study example pinned inside NumericalValidation._validateMetaAnalysis
y5 <- c(0.5, 0.3, 0.7, 0.4, 0.6); v5 <- c(0.04, 0.09, 0.06, 0.08, 0.05)
d5 <- rma(y5, v5, method = "DL"); r5 <- rma(y5, v5, tau2 = reml_tau2(y5, v5))
five <- sprintf('{"dl":{"effect":%s,"se":%s,"tau2":%s,"I2":%s},"reml":{"effect":%s,"se":%s,"tau2":%s}}', num(d5$b[1]), num(d5$se), num(d5$tau2), num(d5$I2), num(r5$b[1]), num(r5$se), num(r5$tau2))
# t quantiles used for the intervals
tq <- sprintf('{"df":%s,"q975":%s}', arr(c(1:12, 15, 20, 29, 50, 100, 150)), arr(qt(0.975, c(1:12, 15, 20, 29, 50, 100, 150))))
metaJson <- paste0('{"r_version":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","meta":"', as.character(packageVersion("meta")), '",\n"five":', five, ',\n"tq":', tq, ',\n"cases":[\n', paste(out, collapse = ",\n"), '\n]}')

# ------------------------------------------------------------------ part B: survival
suppressMessages(library(numDeriv))
pos <- function(u) pmax(u, 0)
js_knots <- function(time, event, nK) {   # the page's knot rule: order statistics of the event log-times
  s <- sort(log(time[event == 1])); n <- length(s)
  k <- c(s[1], s[n]); if (nK > 2) k <- c(k, sapply(1:(nK - 2), function(i) s[floor(i/(nK - 1)*(n - 1)) + 1]))
  sort(k)
}
rp_basis <- function(x, k, deriv = FALSE) { # Royston & Parmar (2002) natural cubic spline basis
  K <- length(k); B <- if (deriv) cbind(0*x, 1 + 0*x) else cbind(1 + 0*x, x)
  if (K > 2) for (j in 2:(K - 1)) { lam <- (k[K] - k[j])/(k[K] - k[1])
    B <- cbind(B, if (deriv) 3*pos(x - k[j])^2 - lam*3*pos(x - k[1])^2 - (1 - lam)*3*pos(x - k[K])^2
                  else pos(x - k[j])^3 - lam*pos(x - k[1])^3 - (1 - lam)*pos(x - k[K])^3) }
  B
}
rp_fit <- function(time, event, k, Z = NULL) {
  x <- log(time); X <- rp_basis(x, k); D <- rp_basis(x, k, TRUE)
  if (!is.null(Z)) { X <- cbind(X, Z); D <- cbind(D, 0*Z) }
  nll <- function(b) { eta <- drop(X %*% b); ds <- drop(D %*% b)
    if (any(ds[event == 1] <= 0) || any(!is.finite(eta))) return(1e10)
    -(sum((log(ds) + eta - x)[event == 1]) - sum(exp(eta))) }
  b <- rep(0, ncol(X)); b[1] <- log(sum(event)/sum(time)); b[2] <- 1
  for (r in 1:6) b <- optim(b, nll, method = "BFGS", control = list(maxit = 5000, reltol = 1e-15))$par
  for (r in 1:8) { g <- grad(nll, b); Hh <- hessian(nll, b); st <- solve(Hh, g); a <- 1  # Newton polish
    while (nll(b - a*st) > nll(b) && a > 1e-8) a <- a/2
    if (nll(b - a*st) <= nll(b)) b <- b - a*st }
  list(b = b, ll = -nll(b), gmax = max(abs(grad(nll, b))), k = k,
       S = function(t, z = NULL) exp(-exp(drop(cbind(rp_basis(log(t), k), if (!is.null(z)) matrix(z, length(t), length(z), byrow = TRUE)) %*% b))))
}
set.seed(20261217)
mk <- function(t0, cc) list(time = pmin(t0, cc), event = as.numeric(t0 <= cc))
x3 <- rbinom(150, 1, 0.5)
sv <- list(S1 = mk(rweibull(120, 1.4, 10), rexp(120, 1/25)), S2 = mk(rlnorm(200, 2, 0.8), runif(200, 5, 40)),
           S3 = c(mk(rweibull(150, 1.2, 8*exp(-0.5*x3)), rexp(150, 1/30)), list(x = x3)), S4 = mk(rgamma(40, 2, 0.3), rexp(40, 1/20)))
rp_out <- character(0)
for (nm in names(sv)) { d <- sv[[nm]]; tt <- as.numeric(quantile(d$time, c(0.1, 0.25, 0.5, 0.75, 0.9)))
  fits <- character(0)
  for (nK in 2:4) { k <- js_knots(d$time, d$event, nK); f <- rp_fit(d$time, d$event, k, if (!is.null(d$x)) cbind(d$x) else NULL)
    fits <- c(fits, sprintf('{"nKnots":%d,"knots":%s,"logLik":%s,"gradMax":%s,"S0":%s,"S1":%s,"covCoef":%s}', nK, arr(k), num(f$ll), num(f$gmax),
      arr(f$S(tt, if (!is.null(d$x)) 0 else NULL)), if (!is.null(d$x)) arr(f$S(tt, 1)) else "null", if (!is.null(d$x)) num(f$b[length(f$b)]) else "null")) }
  # fully parametric MLEs with right censoring (for SurvivalModelSelection)
  t <- d$time; e <- d$event
  ll_w <- function(p) { a <- exp(p[1]); s <- exp(p[2]); sum(e*(log(a) - log(s) + (a - 1)*(log(t) - log(s)))) - sum((t/s)^a) }
  ow <- optim(c(0, log(mean(t))), function(p) -ll_w(p), method = "BFGS", control = list(reltol = 1e-15, maxit = 2000))
  ll_ln <- function(p) { m <- p[1]; s <- exp(p[2]); sum(e*(dnorm(log(t), m, s, log = TRUE) - log(t))) + sum((1 - e)*pnorm(log(t), m, s, lower.tail = FALSE, log.p = TRUE)) }
  ol <- optim(c(mean(log(t)), 0), function(p) -ll_ln(p), method = "BFGS", control = list(reltol = 1e-15, maxit = 2000))
  rate <- sum(e)/sum(t)
  rp_out <- c(rp_out, sprintf('{"id":"%s","time":%s,"event":%s,"x":%s,"tt":%s,"rp":[%s],"exp":{"rate":%s,"logLik":%s},"weibull":{"shape":%s,"scale":%s,"logLik":%s},"lognormal":{"mu":%s,"sigma":%s,"logLik":%s}}',
    nm, arr(d$time), arr(d$event), if (!is.null(d$x)) arr(d$x) else "null", arr(tt), paste(fits, collapse = ","),
    num(rate), num(sum(e)*log(rate) - rate*sum(t)), num(exp(ow$par[1])), num(exp(ow$par[2])), num(-ow$value), num(ol$par[1]), num(exp(ol$par[2])), num(-ol$value)))
}
# Weibull mixture cure model: S(t) = pi + (1 - pi) exp(-(t/scale)^shape)
cu <- rbinom(300, 1, 0.3); t0 <- ifelse(cu == 1, Inf, rweibull(300, 1.5, 5)); cc <- runif(300, 8, 20); dc <- mk(t0, cc)
cure_fit <- function(dist) {   # page parameterisation: scale = exp(mu) / alpha, shape = sigma / beta
  ll <- function(p) { pi <- plogis(p[1]); s <- exp(p[2]); a <- exp(p[3]); t <- dc$time
    if (dist == "weibull") { Su <- exp(-(t/s)^a); lf <- log(a) - log(s) + (a - 1)*(log(t) - log(s)) - (t/s)^a }
    if (dist == "lognormal") { Su <- pnorm(log(t), log(s), a, lower.tail = FALSE); lf <- dnorm(log(t), log(s), a, log = TRUE) - log(t) }
    if (dist == "loglogistic") { Su <- 1/(1 + (t/s)^a); lf <- log(a) - log(s) + (a - 1)*(log(t) - log(s)) - 2*log(1 + (t/s)^a) }
    sum(dc$event*(log(1 - pi) + lf)) + sum((1 - dc$event)*log(pi + (1 - pi)*Su)) }
  nll <- function(p) -ll(p)
  b <- optim(c(0, log(5), 0), nll, method = "BFGS", control = list(reltol = 1e-15, maxit = 5000))$par
  for (r in 1:8) { g <- grad(nll, b); st <- solve(hessian(nll, b), g); if (nll(b - st) <= nll(b)) b <- b - st }
  se <- sqrt(diag(solve(hessian(nll, b)))); pih <- plogis(b[1])
  sprintf('"%s":{"pi":%s,"se_pi":%s,"scale":%s,"se_scale":%s,"shape":%s,"se_shape":%s,"logLik":%s,"gradMax":%s}', dist, num(pih), num(se[1]*pih*(1 - pih)), num(exp(b[2])), num(se[2]*exp(b[2])), num(exp(b[3])), num(se[3]*exp(b[3])), num(ll(b)), num(max(abs(grad(nll, b)))))
}
cure <- sprintf('{"time":%s,"event":%s,%s}', arr(dc$time), arr(dc$event), paste(sapply(c("weibull", "lognormal", "loglogistic"), cure_fit), collapse = ","))

# ------------------------------------------------------------------ part C: MCMC diagnostics
if (!requireNamespace("coda", quietly = TRUE)) { for (f in list.files(Sys.getenv("CODA_SRC", "/host/cran/coda/R"), full.names = TRUE)) source(f) } else suppressMessages(library(coda))
ar1 <- function(n, rho, mu = 0) { z <- numeric(n); z[1] <- rnorm(1); for (i in 2:n) z[i] <- rho*z[i - 1] + rnorm(1, 0, sqrt(1 - rho^2)); z + mu }
sets <- list(A = lapply(1:4, function(j) ar1(500, 0.6)), B = lapply(1:3, function(j) ar1(400, 0.3, (j - 1)*0.5)), C = lapply(1:2, function(j) rnorm(200)), D = lapply(1:4, function(j) ar1(1000, 0.9, 3)))
mc_out <- character(0)
for (nm in names(sets)) { ch <- lapply(sets[[nm]], signif, 12); m <- length(ch); n <- length(ch[[1]])
  W <- mean(sapply(ch, var)); B <- n*var(sapply(ch, mean)); rhat_bda <- sqrt(((n - 1)/n*W + B/n)/W)   # Gelman et al., BDA3 eq. 11.4
  ml <- mcmc.list(lapply(ch, mcmc)); gd <- gelman.diag(ml, autoburnin = FALSE)
  all <- mcmc(unlist(ch)); gw <- geweke.diag(all)
  mc_out <- c(mc_out, sprintf('{"id":"%s","chains":[%s],"rhat_bda":%s,"coda_psrf":%s,"coda_psrf_upper":%s,"coda_ess_sum":%s,"coda_ess_concat":%s,"coda_geweke_z_concat":%s}', nm,
    paste(sapply(ch, function(z) paste0("[", paste(formatC(z, digits = 12, format = "g"), collapse = ","), "]")), collapse = ","),
    num(rhat_bda), num(gd$psrf[1, 1]), num(gd$psrf[1, 2]), num(sum(effectiveSize(ml))), num(effectiveSize(all)), num(gw$z)))
}

# multivariate psrf for 2 and 4 parameters
mv_out <- character(0)
for (pp in c(2, 4)) { m <- 3; n <- 300
  ch <- lapply(1:m, function(j) { a <- as.numeric(arima.sim(list(ar = 0.5), n)) + (j - 1)*0.4
    X <- cbind(a, 0.6*a + rnorm(n)); if (pp == 4) X <- cbind(X, rnorm(n, j*0.1), 0.3*X[, 2] + as.numeric(arima.sim(list(ar = 0.8), n))); signif(X, 12) })
  g <- gelman.diag(mcmc.list(lapply(ch, mcmc)), autoburnin = FALSE)
  # Brooks & Gelman (1998) eq. 4.1: R^p = (n-1)/n + (m+1)/m * lambda1(W^-1 B/n), m = number of chains.
  # coda::gelman.diag uses (1 + 1/Nvar) in place of (m+1)/m, so its value is reported separately.
  Wm <- Reduce(`+`, lapply(ch, var))/m; Bn <- var(t(sapply(ch, colMeans)))
  bg <- sqrt((n - 1)/n + (m + 1)/m*max(Re(eigen(solve(Wm) %*% Bn, only.values = TRUE)$values)))
  mv_out <- c(mv_out, sprintf('{"p":%d,"chains":[%s],"mpsrf_brooks_gelman":%s,"mpsrf_coda":%s,"psrf":%s}', pp,
    paste(sapply(1:pp, function(q) paste0("[", paste(sapply(ch, function(x) paste0("[", paste(formatC(x[, q], digits = 12, format = "g"), collapse = ","), "]")), collapse = ","), "]")), collapse = ","),
    num(bg), num(g$mpsrf), arr(g$psrf[, 1])))
}

# ------------------------------------------------------------------ part D: mvmeta and Copas (reported, not asserted)
suppressMessages({library(mvmeta); library(metasens)})
set.seed(20261218); k <- 10
se1 <- runif(k, 0.08, 0.25); se2 <- runif(k, 0.08, 0.25); rw <- 0.5
u <- MASS::mvrnorm(k, c(0.4, 0.2), matrix(c(0.04, 0.02, 0.02, 0.03), 2))
y <- t(sapply(1:k, function(i) MASS::mvrnorm(1, u[i, ], matrix(c(se1[i]^2, rw*se1[i]*se2[i], rw*se1[i]*se2[i], se2[i]^2), 2))))
Sl <- lapply(1:k, function(i) matrix(c(se1[i]^2, rw*se1[i]*se2[i], rw*se1[i]*se2[i], se2[i]^2), 2))
mv <- mvmeta(y, S = Sl, method = "reml", control = list(reltol = 1e-14))
mvj <- sprintf('{"y1":%s,"y2":%s,"se1":%s,"se2":%s,"rho_within":0.5,"coef":%s,"se":%s,"Psi":%s}', arr(y[, 1]), arr(y[, 2]), arr(se1), arr(se2), arr(coef(mv)), arr(sqrt(diag(vcov(mv)))), arr(c(mv$Psi[1, 1], mv$Psi[1, 2], mv$Psi[2, 2])))
cy <- c(0.92, 0.61, 0.75, 0.38, 0.55, 0.21, 0.33, 0.12, 0.25, 0.18, 0.09, 0.15); cse <- c(0.42, 0.35, 0.38, 0.27, 0.30, 0.18, 0.22, 0.10, 0.16, 0.12, 0.06, 0.08)
mg0 <- metagen(cy, cse, method.tau = "DL"); cp <- tryCatch(copas(mg0, silent = TRUE), error = function(e) NULL)
cpj <- sprintf('{"y":%s,"se":%s,"random":%s,"se_random":%s,"copas_adjusted":%s,"copas_se":%s}', arr(cy), arr(cse), num(mg0$TE.random), num(mg0$seTE.random),
  if (is.null(cp)) "null" else num(cp$TE.adjust), if (is.null(cp)) "null" else num(cp$seTE.adjust))

cat('{"meta":', metaJson, ',\n"survival":[\n', paste(rp_out, collapse = ",\n"), '\n],\n"cure":', cure, ',\n"mcmc":[\n', paste(mc_out, collapse = ",\n"), '\n],\n"mpsrf":[\n', paste(mv_out, collapse = ",\n"), '\n],\n"mvmeta":', mvj, ',\n"copas":', cpj, '}\n', sep = "")
