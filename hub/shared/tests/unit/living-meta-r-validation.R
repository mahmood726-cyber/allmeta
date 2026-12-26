# living-meta vs R: reference values for the statistics library of living-meta/living-meta-complete.html.
# Self-contained; needs metafor and meta (run with metafor 4.8-0, meta 8.3-0, R 4.5.1). Prints the JSON fixture:
#   Rscript living-meta-r-validation.R > living-meta-r-validation.json
#
# What each page function is checked against
#   metaAnalysis(method)       metafor::rma(yi, vi, method = FE/DL/REML/ML/PM/HE/SJ): estimate, SE, CI, tau2, I2, QE, QEp.
#                              REML and ML are fitted with control = list(threshold = 1e-10 * min(vi), maxiter = 10000):
#                              the default convergence threshold is an absolute 1e-5 on tau2, so for effects in small
#                              units (tau2 near 1e-6) the default fit stops after a step or two, far from the optimum
#                              ("tau2_default" records what the default returns). "tau2_exact" is the arbiter for
#                              REML, ML and PM: the root of the exact score (REML, ML; the root with the highest
#                              likelihood, or 0) or of the generalised Q statistic Q(tau2) = k - 1 (PM), by uniroot
#                              to a relative 1e-15.
#   metaAnalysisLarge (k>100)  rma(method = "DL" / "FE")
#   I2_ci / I2_Q_ci            Higgins & Thompson (2002) interval for I2 as meta::metagen reports it (lower.I2, upper.I2)
#   eggerTest                  metafor::regtest(model = "lm", predictor = "sei"): intercept (coefficient of sei), SE, t, p
#   beggTest                   metafor::ranktest(exact = FALSE): tau, p
#   trimAndFill                metafor::trimfill(rma(method), side, estimator): k0, filled estimate, SE. For REML the
#                              filled fit is refitted by trimfill at metafor's default threshold, so "est_exact" /
#                              "se_exact" give the pool of the same filled data at the exact REML tau2.
#   failsafeN                  metafor::fsn(type = "Rosenthal")
#   pCurveAnalysis             independent R code for the right-skew tests of Simonsohn, Nelson & Simmons (2014):
#                              pp = p / .05 for two-sided p < .05; one-sided binomial test of pp < .5; Stouffer Z
#   hedgesG, logOddsRatio, logRiskRatio, riskDifference, fisherZ    metafor::escalc(SMD, OR, RR, RD, ZCOR)
#   binomialTest               stats::binom.test (two-sided)
#   pnormUpper, pchisqUpper, pt2, qnorm                             stats::pnorm, pchisq, pt, qnorm
suppressMessages({ library(metafor); library(meta) })
set.seed(20261215)
num <- function(x) { if (is.null(x) || length(x) == 0 || is.na(x) || !is.finite(x)) "null" else format(x, digits = 17) }
arr <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
obj <- function(x) paste0("{", paste0('"', names(x), '":', vapply(x, num, ""), collapse = ","), "}")
quiet <- function(e) tryCatch(suppressWarnings(e), error = function(err) NULL)
METHODS <- c("FE", "DL", "REML", "ML", "PM", "HE", "SJ")

gen <- function(id) {
  k <- sample(c(2, 3, 4, 5, 6, 8, 10, 13, 20, 35, 60), 1)
  scale <- 10^sample(c(-3, -1, 0, 0, 0, 0, 1, 3), 1)
  tau <- sample(c(0, 0, 0.1, 0.3, 0.8), 1)
  v <- runif(k, 0.004, 0.3) * sample(c(1, 1, 1, 30), k, replace = TRUE)
  bias <- sample(c(0, 0, 1.5), 1)                       # small-study effect in some sets
  y <- sample(c(-0.4, 0, 0.3, 0.9), 1) + bias * sqrt(v) + rnorm(k, 0, tau) + rnorm(k, 0, sqrt(v))
  if (id %% 19 == 0) v[] <- v[1]                         # equal variances
  if (id %% 23 == 0) y[] <- y[1]                         # identical effects
  if (id %% 29 == 0 && k > 3) { y[2] <- y[1]; v[2] <- v[1] }   # tied study
  list(y = signif(y * scale, 10), v = signif(v * scale^2, 10))
}


# exact REML / ML tau2: roots of the score on a fine grid, polished by uniroot; the root with the highest (restricted)
# log-likelihood is kept, or 0 when no interior point beats it
exact_tau2 <- function(y, v, method) {
  k <- length(y); if (k < 2) return(0)
  reml <- method == "REML"
  ll <- function(t) { w <- 1 / (v + t); mu <- sum(w * y) / sum(w); -0.5 * sum(log(v + t)) - (if (reml) 0.5 * log(sum(w)) else 0) - 0.5 * sum(w * (y - mu)^2) }
  sc <- function(t) { w <- 1 / (v + t); mu <- sum(w * y) / sum(w); -0.5 * sum(w) + (if (reml) 0.5 * sum(w^2) / sum(w) else 0) + 0.5 * sum(w^2 * (y - mu)^2) }
  U <- 100 * (diff(range(y))^2 + max(v)); g <- c(0, U * 10^seq(-16, 0, length.out = 321)); s <- vapply(g, sc, 0)
  cand <- 0
  for (j in seq_len(length(g) - 1)) if (s[j] > 0 && s[j + 1] <= 0) cand <- c(cand, uniroot(sc, c(g[j], g[j + 1]), tol = 1e-15 * g[j + 1], maxiter = 1000)$root)
  cand[which.max(vapply(cand, ll, 0))]
}
# exact Paule-Mandel tau2: root of Q(tau2) = sum w (y - mu)^2 = k - 1, or 0 when Q(0) <= k - 1
exact_pm <- function(y, v) {
  k <- length(y); if (k < 2) return(0)
  q <- function(t) { w <- 1 / (v + t); mu <- sum(w * y) / sum(w); sum(w * (y - mu)^2) - (k - 1) }
  if (q(0) <= 0) return(0)
  U <- 100 * (diff(range(y))^2 + max(v)); while (q(U) > 0) U <- U * 10
  uniroot(q, c(0, U), tol = 1e-15 * U, maxiter = 10000)$root
}
# estimate, SE and I2 at a given tau2 (inverse-variance pool; I2 = tau2 / (tau2 + s2), s2 the typical within-study variance)
at_exact <- function(y, v, t) {
  if (is.na(t)) return(c(est_exact = NA, se_exact = NA, I2_exact = NA))
  w <- 1 / (v + t); k <- length(y); w0 <- 1 / v
  s2 <- (k - 1) * sum(w0) / (sum(w0)^2 - sum(w0^2))
  c(est_exact = sum(w * y) / sum(w), se_exact = sqrt(1 / sum(w)), I2_exact = if (k >= 2) 100 * t / (t + s2) else NA)
}

one <- function(id, y, v) {
  k <- length(y); parts <- character(0)
  # pooling
  fits <- list()
  for (m in METHODS) {
    f <- NULL; tdef <- NA; tex <- NA
    if (m %in% c("REML", "ML")) {
      ctl <- list(threshold = 1e-10 * min(v), maxiter = 10000)
      f <- quiet(rma(y, v, method = m, control = ctl))
      if (is.null(f)) f <- quiet(rma(y, v, method = m, control = c(ctl, list(stepadj = 0.5))))
      fd <- quiet(rma(y, v, method = m)); if (!is.null(fd)) tdef <- fd$tau2
      tex <- exact_tau2(y, v, m)
    } else {
      f <- quiet(rma(y, v, method = m))
      if (m == "PM") tex <- exact_pm(y, v)
    }
    fits[[m]] <- f
    parts <- c(parts, paste0('"', m, '":', if (is.null(f)) "null" else obj(c(est = f$beta[1], se = f$se, lo = f$ci.lb, hi = f$ci.ub,
      tau2 = f$tau2, I2 = f$I2, Q = f$QE, Qp = f$QEp, tau2_default = tdef, tau2_exact = tex, at_exact(y, v, tex)))))
    if (is.null(f) && !is.na(tex)) parts[length(parts)] <- paste0('"', m, '":', obj(c(tau2_exact = tex, at_exact(y, v, tex))))
  }
  # I2 interval (Higgins-Thompson), as meta reports it
  mg <- quiet(metagen(y, sqrt(v), method.tau = "DL"))
  parts <- c(parts, paste0('"I2ci":', if (is.null(mg)) "null" else obj(c(I2 = 100 * mg$I2, lo = 100 * mg$lower.I2, hi = 100 * mg$upper.I2))))
  # Egger
  eg <- if (k >= 3) quiet(regtest(y, v, model = "lm", predictor = "sei")) else NULL
  parts <- c(parts, paste0('"egger":', if (is.null(eg)) "null" else {
    cf <- coef(summary(eg$fit)); obj(c(intercept = cf[2, 1], se = cf[2, 2], t = cf[2, 3], p = cf[2, 4], df = eg$dfs)) }))
  # Begg
  bg <- if (k >= 3) quiet(ranktest(y, v, exact = FALSE)) else NULL
  parts <- c(parts, paste0('"begg":', if (is.null(bg)) "null" else obj(c(tau = as.numeric(bg$tau), p = as.numeric(bg$pval)))))
  # trim and fill
  tf <- character(0)
  if (k >= 3) for (m in c("FE", "DL", "REML")) for (side in c("left", "right")) for (est in c("L0", "R0")) {
    f0 <- fits[[m]]; t <- if (is.null(f0)) NULL else quiet(trimfill(f0, side = side, estimator = est))
    tf <- c(tf, paste0('{"method":"', m, '","side":"', side, '","estimator":"', est, '","r":',
      if (is.null(t)) "null" else obj(c(k0 = t$k0, est = t$beta[1], se = t$se,
        if (m == "REML") { te <- exact_tau2(as.numeric(t$yi), as.numeric(t$vi), "REML"); ae <- at_exact(as.numeric(t$yi), as.numeric(t$vi), te); c(est_exact = unname(ae["est_exact"]), se_exact = unname(ae["se_exact"])) })), "}"))
  }
  parts <- c(parts, paste0('"trimfill":[', paste(tf, collapse = ","), "]"))
  # fail-safe N
  fs <- quiet(fsn(y, v, type = "Rosenthal"))
  parts <- c(parts, paste0('"fsn":', if (is.null(fs)) "null" else num(fs$fsnum)))
  # p-curve (independent R code)
  p <- 2 * pnorm(abs(y / sqrt(v)), lower.tail = FALSE); sig <- p[p < 0.05]
  if (length(sig) >= 3) {
    pp <- sig / 0.05; nb <- sum(pp < 0.5)
    zs <- sum(qnorm(pp)) / sqrt(length(pp))
    parts <- c(parts, paste0('"pcurve":', obj(c(n = length(sig), mean_pp = mean(pp), nbelow = nb,
      binom = pbinom(nb - 1, length(pp), 0.5, lower.tail = FALSE), z = zs, p = pnorm(zs)))))
  } else parts <- c(parts, '"pcurve":null')
  paste0('{"id":', id, ',"y":', arr(y), ',"v":', arr(v), ",", paste(parts, collapse = ","), "}")
}

rows <- character(0)
for (id in 1:160) { cs <- gen(id); rows <- c(rows, one(id, cs$y, cs$v)) }
# published datasets
pub <- list(
  bcg = escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg),
  yusuf = escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.yusuf1985),
  normand = escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999),
  molloy = escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.molloy2014),
  raudenbush = dat.raudenbush1985, hackshaw = dat.hackshaw1998)
id <- 160
for (nm in names(pub)) { id <- id + 1; ok <- is.finite(pub[[nm]]$yi) & is.finite(pub[[nm]]$vi)
  rows <- c(rows, one(id, as.numeric(pub[[nm]]$yi)[ok], as.numeric(pub[[nm]]$vi)[ok])) }

# large datasets (k > 100): the page's metaAnalysisLarge path
large <- character(0)
for (j in 1:6) {
  k <- c(101, 150, 400, 1000, 250, 120)[j]; v <- runif(k, 0.01, 0.5); y <- rnorm(k, 0.2, sqrt(v + c(0, 0.05, 0.2, 0, 1, 0.01)[j]))
  y <- signif(y, 10); v <- signif(v, 10)
  d <- rma(y, v, method = "DL"); fe <- rma(y, v, method = "FE")
  large <- c(large, paste0('{"y":', arr(y), ',"v":', arr(v), ',"DL":', obj(c(est = d$beta[1], se = d$se, lo = d$ci.lb, hi = d$ci.ub, tau2 = d$tau2, I2 = d$I2, Q = d$QE, Qp = d$QEp)),
    ',"FE":', obj(c(est = fe$beta[1], se = fe$se, lo = fe$ci.lb, hi = fe$ci.ub, Q = fe$QE, Qp = fe$QEp)), "}"))
}

# effect sizes
es <- character(0)
for (j in 1:60) {
  n1 <- sample(c(2, 3, 5, 12, 40, 250), 1); n2 <- sample(c(2, 4, 9, 30, 300), 1)
  m1 <- round(rnorm(1, 10, 3), 3); m2 <- round(rnorm(1, 9, 3), 3); s1 <- round(runif(1, 0.5, 5), 3); s2 <- round(runif(1, 0.5, 5), 3)
  e <- escalc(measure = "SMD", m1i = m1, sd1i = s1, n1i = n1, m2i = m2, sd2i = s2, n2i = n2)
  es <- c(es, paste0('{"type":"SMD","in":', arr(c(m1, m2, s1, s2, n1, n2)), ',"yi":', num(e$yi), ',"vi":', num(e$vi), "}"))
  N1 <- sample(c(5, 20, 100, 1000), 1); N2 <- sample(c(6, 25, 90, 800), 1)
  a <- sample(c(0, 0, 1, N1, sample(0:N1, 3)), 1); cc <- sample(c(0, 0, 2, N2, sample(0:N2, 3)), 1)
  for (ms in c("OR", "RR", "RD")) {
    e <- quiet(escalc(measure = ms, ai = a, n1i = N1, ci = cc, n2i = N2))
    es <- c(es, paste0('{"type":"', ms, '","in":', arr(c(a, N1, cc, N2)), ',"yi":', num(e$yi), ',"vi":', num(e$vi), "}"))
  }
  r <- round(runif(1, -0.97, 0.97), 3); n <- sample(c(4, 5, 10, 50, 500), 1)
  e <- escalc(measure = "ZCOR", ri = r, ni = n)
  es <- c(es, paste0('{"type":"ZCOR","in":', arr(c(r, n)), ',"yi":', num(e$yi), ',"vi":', num(e$vi), "}"))
}

# distributions
zs <- c(-38, -10, -5, -3, -1.96, -1, -0.1, 0, 0.3, 1, 1.644854, 1.959964, 2.5, 3.3, 5, 8, 12, 20, 37)
dist <- c(paste0('"pnormUpper":{"x":', arr(zs), ',"r":', arr(pnorm(zs, lower.tail = FALSE)), "}"))
cq <- expand.grid(x = c(0.001, 0.1, 0.5, 1, 3.84, 7, 15, 40, 151.8, 400, 2000), df = c(1, 2, 3, 5, 12, 30, 100, 999))
dist <- c(dist, paste0('"pchisqUpper":{"x":', arr(cq$x), ',"df":', arr(cq$df), ',"r":', arr(pchisq(cq$x, cq$df, lower.tail = FALSE)), "}"))
tq <- expand.grid(t = c(0.01, 0.5, 1, 2.1, 4.3, 12.7, 30, 100), df = c(1, 2, 3, 5, 11, 30, 200))
dist <- c(dist, paste0('"pt2":{"t":', arr(tq$t), ',"df":', arr(tq$df), ',"r":', arr(2 * pt(tq$t, tq$df, lower.tail = FALSE)), "}"))
ps <- c(1e-12, 1e-6, 0.001, 0.01, 0.025, 0.05, 0.2, 0.5, 0.8, 0.95, 0.975, 0.995, 0.9999, 1 - 1e-9)
dist <- c(dist, paste0('"qnorm":{"p":', arr(ps), ',"r":', arr(qnorm(ps)), "}"))
bn <- data.frame(x = c(0, 1, 3, 5, 7, 10, 2, 15, 30, 50, 9, 0), n = c(10, 10, 10, 10, 10, 10, 20, 20, 60, 100, 9, 1), p = c(.5, .5, .5, .5, .3, .5, .1, .5, .4, .5, .7, .5))
dist <- c(dist, paste0('"binom":{"x":', arr(bn$x), ',"n":', arr(bn$n), ',"p":', arr(bn$p), ',"r":',
  arr(mapply(function(x, n, p) binom.test(x, n, p)$p.value, bn$x, bn$n, bn$p)), "}"))

cat('{"r":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","meta":"', as.character(packageVersion("meta")),
    '","cases":[\n', paste(rows, collapse = ",\n"), '\n],"large":[\n', paste(large, collapse = ",\n"), '\n],"es":[\n', paste(es, collapse = ",\n"),
    '\n],', paste(dist, collapse = ",\n"), "}\n", sep = "")
