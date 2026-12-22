# living-meta vs R on REAL data: the same reference (functions `one`, exact_tau2, exact_pm below are copied unchanged from
# living-meta-r-validation.R) run over 46 published data sets of the metadat package (binary, continuous, correlation,
# proportion and given-yi/vi sets, k = 4 to 160). Prints the JSON fixture:
#   Rscript living-meta-real-corpus-r-validation.R > living-meta-real-corpus-r-validation.json
# (original header follows)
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
suppressMessages({ library(metafor); library(meta); library(metadat) })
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


D <- function(name) get(name, envir = asNamespace("metadat"))
lg <- function(or, lo, up) data.frame(yi = log(or), vi = ((log(up) - log(lo)) / (2 * qnorm(0.975)))^2)
specs <- list(
  bcg = function() escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = D("dat.bcg")),
  anand1999 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.anand1999")),
  bassler2004 = function() { d <- D("dat.bassler2004"); escalc(measure = "OR", ai = Ee, n1i = Ne, ci = Ec, n2i = Nc, data = d) },
  damico2009 = function() { d <- D("dat.damico2009"); escalc(measure = "OR", ai = xt, n1i = nt, ci = xc, n2i = nc, data = d) },
  egger2001 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.egger2001")),
  graves2010 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.graves2010")),
  hahn2001 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.hahn2001")),
  hine1989 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.hine1989")),
  lau1992 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.lau1992")),
  lee2004 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.lee2004")),
  li2007 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.li2007")),
  linde2005 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.linde2005")),
  laopaiboon2015 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.laopaiboon2015")),
  nielweise2007 = function() escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = D("dat.nielweise2007")),
  dorn2007 = function() { d <- D("dat.dorn2007"); escalc(measure = "OR", ai = x.a, n1i = n.a, ci = x.p, n2i = n.p, data = d) },
  axfors2021 = function() { d <- D("dat.axfors2021"); escalc(measure = "OR", ai = hcq_arm_event, n1i = hcq_arm_total, ci = control_arm_event, n2i = control_arm_total, data = d) },
  hartmannboyce2018 = function() { d <- D("dat.hartmannboyce2018"); escalc(measure = "RR", ai = x.nrt, n1i = n.nrt, ci = x.ctrl, n2i = n.ctrl, data = d) },
  bornmann2007 = function() { d <- D("dat.bornmann2007"); escalc(measure = "OR", ai = waward, n1i = wtotal, ci = maward, n2i = mtotal, data = d) },
  furukawa2003 = function() { d <- D("dat.furukawa2003"); escalc(measure = "SMD", m1i = Me, sd1i = Se, n1i = Ne, m2i = Mc, sd2i = Sc, n2i = Nc, data = d) },
  spooner2002 = function() { d <- D("dat.spooner2002"); escalc(measure = "SMD", m1i = Me, sd1i = Se, n1i = Ne, m2i = Mc, sd2i = Sc, n2i = Nc, data = d) },
  normand1999 = function() escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = D("dat.normand1999")),
  gibson2002 = function() { d <- D("dat.gibson2002"); escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = d) },
  curtis1998 = function() escalc(measure = "ROM", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = D("dat.curtis1998")),
  michael2013 = function() D("dat.michael2013")[, c("yi", "vi")],
  raudenbush1985 = function() D("dat.raudenbush1985")[, c("yi", "vi")],
  bangertdrowns2004 = function() D("dat.bangertdrowns2004")[, c("yi", "vi")],
  baskerville2012 = function() { d <- D("dat.baskerville2012"); data.frame(yi = d$smd, vi = d$se^2) },
  hackshaw1998 = function() D("dat.hackshaw1998")[, c("yi", "vi")],
  konstantopoulos2011 = function() D("dat.konstantopoulos2011")[, c("yi", "vi")],
  assink2016 = function() D("dat.assink2016")[, c("yi", "vi")],
  tannersmith2016 = function() D("dat.tannersmith2016")[, c("yi", "vi")],
  knapp2017 = function() D("dat.knapp2017")[, c("yi", "vi")],
  begg1989 = function() D("dat.begg1989")[, c("yi", "vi")],
  dumouchel1994 = function() { d <- D("dat.dumouchel1994"); lg(d$or, d$lower, d$upper) },
  cohen1981 = function() escalc(measure = "ZCOR", ri = ri, ni = ni, data = D("dat.cohen1981")),
  craft2003 = function() escalc(measure = "ZCOR", ri = ri, ni = ni, data = D("dat.craft2003")),
  crede2010 = function() escalc(measure = "ZCOR", ri = ri, ni = ni, data = D("dat.crede2010")),
  mcdaniel1994 = function() escalc(measure = "ZCOR", ri = ri, ni = ni, data = D("dat.mcdaniel1994")),
  molloy2014 = function() escalc(measure = "ZCOR", ri = ri, ni = ni, data = D("dat.molloy2014")),
  nakagawa2007 = function() { d <- D("dat.nakagawa2007"); escalc(measure = "ZCOR", ri = Correlation, ni = SampleSize, data = d) },
  white2020 = function() { d <- D("dat.white2020"); escalc(measure = "ZCOR", ri = r, ni = n, data = d) },
  debruin2009 = function() escalc(measure = "PLO", xi = xi, ni = ni, data = D("dat.debruin2009")),
  pritz1997 = function() escalc(measure = "PLO", xi = xi, ni = ni, data = D("dat.pritz1997")),
  crisafulli2020 = function() { d <- D("dat.crisafulli2020"); escalc(measure = "PLO", xi = cases, ni = total, data = d) },
  hannum2020 = function() escalc(measure = "PLO", xi = xi, ni = ni, data = D("dat.hannum2020")),
  obrien2003 = function() { d <- D("dat.obrien2003"); escalc(measure = "PLO", xi = cases, ni = total, data = d) })
rows <- character(0); id <- 0; used <- character(0)
for (nm in names(specs)) {
  d <- tryCatch(specs[[nm]](), error = function(e) NULL)
  if (is.null(d)) { cat("skipped (cannot build):", nm, "\n", file = stderr()); next }
  ok <- is.finite(d$yi) & is.finite(d$vi) & d$vi > 0; y <- as.numeric(d$yi)[ok]; v <- as.numeric(d$vi)[ok]
  if (length(y) < 3) { cat("skipped (k < 3):", nm, "\n", file = stderr()); next }
  id <- id + 1; used <- c(used, nm)
  rows <- c(rows, sub('^\\{"id":[0-9]+,', paste0('{"id":', id, ',"name":"', nm, '",'), one(id, y, v)))
}
cat('{"R":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","meta":"', as.character(packageVersion("meta")), '","datasets":', paste0('["', paste(used, collapse = '","'), '"]'), ',"cases":[', paste(rows, collapse = ","), ']}\n', sep = "")
