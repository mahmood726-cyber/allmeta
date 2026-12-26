# R reference for HTA/src/engine/editorialRevisions.js (HKSJMetaAnalysis, PublicationBiasTests)
# and for the meta-analysis classes of advancedEnhancements.js (HKSJAdjustment, ProfileLikelihoodCI).
# Self-contained: Rscript hta-editorial-r-validation.R > hta-editorial-r-validation.json
# Needs metafor and meta. REML tau2 is the exact root of the restricted score (uniroot), and metafor
# is then called with that tau2 fixed, so no optimiser default decides the comparison.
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
cat('{"r_version":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","meta":"', as.character(packageVersion("meta")), '",\n"five":', five, ',\n"tq":', tq, ',\n"cases":[\n', paste(out, collapse = ",\n"), '\n]}\n', sep = "")
