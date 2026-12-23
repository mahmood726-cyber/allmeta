# Empirical priors for the heterogeneity variance (Turner et al. 2015 for log odds ratios, Rhodes et al. 2015 for
# standardised mean differences): R reference for bma-tau-priors/empirical-priors.js.
#
#   BAYESMETA_SRC=/path/to/bayesmeta/R ALMEP_PART=0 Rscript empirical-priors-reference.R > part0.txt   # tables
#   ... ALMEP_PART=1, 2, 3                                                                               # posteriors
#   ... ALMEP_PART=4 (optionally ALMEP_SET=1..13 for one data set at a time)                           # Rhodes, looser tolerance
#   node empirical-priors-reference-build.mjs part0.txt part1.txt part2.txt part3.txt part4_*.txt
#
# Part 0: every setting of bayesmeta::TurnerEtAlPrior and RhodesEtAlPrior (parameters, density, CDF, quantiles).
# Part 4: the 52 fits with a Rhodes prior again as bayesmeta(..., rel.tol.integrate = 1e-6). With bayesmeta's default
# (2^16 * .Machine$double.eps = 1.5e-11) integrate() stops in every one of them, here and on desktop R 4.6.0.
# Parts 1 to 3: 13 data sets x 8 priors. For each, bayesmeta(y, sigma, tau.prior = <prior>$dprior) (flat prior on mu),
# and the same posterior by adaptive quadrature written here (stats::integrate on u = log tau, uniroot).
# Quadrature is separate from the page; the interval search follows the same strategy.
# Outputs: mean, SD, median, central and shortest 95% intervals of mu, tau and of the effect in
# a new study (theta). Below tau_c (tau_c^2 = 1e-20 min(v)) the likelihood is constant in double precision, so that
# part of the integral is L(0) times the prior CDF, exactly.
src <- Sys.getenv("BAYESMETA_SRC"); part <- as.integer(Sys.getenv("ALMEP_PART", "0"))
if (nzchar(src)) { for (f in list.files(src, full.names = TRUE)) source(f); ver <- "3.5 (CRAN source)"
  d <- file.path(dirname(src), "DESCRIPTION"); if (file.exists(d)) ver <- paste(read.dcf(d)[1, "Version"], "(CRAN source)") } else { suppressMessages(library(bayesmeta)); ver <- as.character(packageVersion("bayesmeta")) }
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (is.nan(x)) '"NaN"' else if (!is.finite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", x)
J <- function(x) { if (is.null(x)) return("null")
  if (is.list(x)) return(paste0("{", paste(vapply(names(x), function(n) paste0('"', n, '":', J(x[[n]])), ""), collapse = ","), "}"))
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", x)), '"'); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]"))
  if (length(x) == 1) num(x) else paste0("[", paste(vapply(x, num, ""), collapse = ","), "]") }
out <- function(tag, x) cat(tag, " ", J(x), "\n", sep = "")
out("ALMEPINFO", list(R = R.version.string, bayesmeta = ver, part = part))
comps <- c("pharmacological", "non-pharmacological", "placebo / control")
TAUS <- c(0.001, 0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5); PS <- c(0.025, 0.25, 0.5, 0.75, 0.975)
rec.prior <- function(p, args) c(args, list(tau2 = unname(p$parameters["tau^2", ]), tau = unname(p$parameters["tau", ]), outcome.type = p$outcome.type, comparison.type = p$comparison.type,
  area = if (is.null(p$medical.area)) NA_character_ else p$medical.area, label = attr(p$dprior, "bayesmeta.label"), d = p$dprior(TAUS), logd = p$dprior(TAUS, log = TRUE), p = p$pprior(TAUS), q = p$qprior(PS)))
if (part == 0) {
  t.out <- eval(formals(TurnerEtAlPrior)$outcome); r.out <- eval(formals(RhodesEtAlPrior)$outcome)
  out("ALMEPLEVELS", list(turner = t.out[-1], rhodes = r.out[-1], comparators = comps, areas = eval(formals(RhodesEtAlPrior)$area), taus = TAUS, ps = PS))
  out("ALMEPTURNER", rec.prior(TurnerEtAlPrior(), list(marginal = TRUE)))
  for (o in t.out[-1]) for (a in comps) for (b in comps) { args <- list(outcome = o, comparator1 = a, comparator2 = b)
    r <- tryCatch(rec.prior(TurnerEtAlPrior(o, a, b), args), error = function(e) c(args, list(error = conditionMessage(e)))); out("ALMEPTURNER", r) }
  out("ALMEPRHODES", rec.prior(RhodesEtAlPrior(), list(marginal = TRUE)))
  for (ar in eval(formals(RhodesEtAlPrior)$area)) for (o in r.out[-1]) for (a in comps) for (b in comps) { args <- list(outcome = o, comparator1 = a, comparator2 = b, area.arg = ar)
    r <- tryCatch(rec.prior(RhodesEtAlPrior(o, a, b, ar), args), error = function(e) c(args, list(error = conditionMessage(e)))); out("ALMEPRHODES", r) }
}
if (part > 0) {
suppressMessages({library(metafor); library(metadat)})
datasets <- list(
  list(id = "page default (5 trials)", y = c(-0.42, -0.25, -0.55, -0.18, -0.38), v = c(0.012, 0.018, 0.025, 0.030, 0.022)),
  list(id = "two studies, agreeing", y = c(-0.30, -0.26), v = c(0.04, 0.09)),
  list(id = "two studies, conflicting", y = c(-0.90, 0.35), v = c(0.02, 0.03)),
  list(id = "three studies, one outlier", y = c(0.10, 0.15, 1.60), v = c(0.01, 0.02, 0.015)),
  list(id = "homogeneous, k = 8", y = c(0.21, 0.19, 0.20, 0.22, 0.18, 0.20, 0.21, 0.19), v = rep(0.01, 8)),
  list(id = "identical effects, k = 8", y = rep(0.20, 8), v = rep(0.01, 8)),
  list(id = "large scale (mmHg)", y = c(-12.1, -4.3, -9.8, -15.2, -1.0, -7.7), v = c(9.0, 16.0, 6.25, 25.0, 12.25, 4.0)),
  list(id = "small variances", y = c(0.012, 0.015, 0.009, 0.020, 0.011, 0.014), v = c(1e-6, 2e-6, 1.5e-6, 4e-6, 1e-6, 3e-6)),
  list(id = "very heterogeneous, k = 4", y = c(-2.1, 0.4, 1.9, -0.6), v = c(0.05, 0.04, 0.06, 0.05)))
add <- function(id, d) datasets[[length(datasets) + 1]] <<- list(id = id, y = as.numeric(d$yi), v = as.numeric(d$vi))
add("dat.bcg (log OR, k = 13)", escalc(measure = "OR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg))
add("dat.hackshaw1998 (log OR, k = 37)", dat.hackshaw1998)
add("dat.normand1999 (SMD, k = 9)", escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999))
add("dat.hart1999 (log OR, k = 6)", escalc(measure = "OR", ai = x1i, n1i = n1i, ci = x2i, n2i = n2i, data = dat.hart1999))
priors <- list(
  list(id = "turner.marginal", f = "turner", args = list()),
  list(id = "turner.mortality", f = "turner", args = list("all-cause mortality", "pharmacological", "placebo / control")),
  list(id = "turner.pain", f = "turner", args = list("pain", "non-pharmacological", "pharmacological")),
  list(id = "turner.morbidity", f = "turner", args = list("cause-specific mortality / major morbidity event / composite (mortality or morbidity)", "pharmacological", "pharmacological")),
  list(id = "rhodes.marginal", f = "rhodes", args = list()),
  list(id = "rhodes.obstetric.respiratory", f = "rhodes", args = list("obstetric outcome", "pharmacological", "pharmacological", "respiratory")),
  list(id = "rhodes.resource.cancer", f = "rhodes", args = list("resource use and hospital stay / process", "non-pharmacological", "placebo / control", "cancer")),
  list(id = "rhodes.mental", f = "rhodes", args = list("mental health outcome", "non-pharmacological", "placebo / control", "other")))
Cond <- function(u, y, v) { k <- length(y); big <- u > log(1e100); t2 <- exp(2 * pmin(u, log(1e100)))
  V <- outer(v, t2, "+"); W <- 1/V; sw <- colSums(W); m <- colSums(W * y)/sw
  ll <- -0.5*colSums(log(2*pi*V)) - 0.5*colSums((outer(y, m, "-"))^2 * W) + 0.5*log(2*pi/sw); ls2 <- -log(sw)
  if (any(big)) { ub <- u[big]; m[big] <- mean(y); ls2[big] <- 2*ub - log(k)
    ll[big] <- -0.5*k*log(2*pi) - k*ub - 0.5*sum((y - mean(y))^2)*exp(-2*ub) + 0.5*(log(2*pi) + 2*ub - log(k)) }
  rbind(ll = ll, m = m, ls2 = ls2) }
own <- function(y, v, fam, par) {      # par: location and scale of log(tau)
  k <- length(y); HI <- 340
  ld <- if (fam == "turner") function(u) dnorm(u, par[1], par[2], log = TRUE) else function(u) dt((u - par[1]) / par[2], 5, log = TRUE) - log(par[2])
  pc <- if (fam == "turner") function(u) pnorm(u, par[1], par[2]) else function(u) pt((u - par[1]) / par[2], 5)
  uc <- 0.5 * log(1e-20 * min(v)); c0 <- Cond(uc, y, v)
  lg <- function(u) Cond(u, y, v)["ll", ] + ld(u)
  grid <- seq(uc, 60, length.out = 6001); peak <- grid[which.max(lg(grid))]
  peak <- suppressWarnings(optimize(lg, c(max(uc, peak - 0.05), min(60, peak + 0.05)), maximum = TRUE, tol = 1e-10))$maximum
  off <- max(lg(peak), c0["ll", 1] + log(pc(uc)))
  A0 <- exp(c0["ll", 1] - off) * pc(uc)
  integ <- function(g, lo, hi) { cuts <- sort(unique(pmin(pmax(c(lo, peak + c(-30, -12, -6, -3, -1.5, -0.5, 0, 0.5, 1.5, 3, 6, 12, 30), par[1] + par[2] * c(-8, -3, -1, 0, 1, 3, 8), hi), lo), hi))); s <- 0
    for (i in seq_len(length(cuts) - 1)) if (cuts[i + 1] > cuts[i]) s <- s + integrate(g, cuts[i], cuts[i + 1], rel.tol = 1e-13, abs.tol = 0, subdivisions = 2000L, stop.on.error = FALSE)$value
    s }
  w <- function(u) exp(lg(u) - off)
  Z <- A0 + integ(w, uc, HI)
  m0 <- c0["m", 1]; s0 <- exp(0.5 * c0["ls2", 1])
  # heavy upper tail: with the log-t(5) prior the density of tau falls like 1 / (tau (log tau)^6) times tau^-(k-1)
  tau.var.finite <- fam == "turner" || k >= 3
  res <- list(logZ = off + log(Z), mass.below.tauc = A0 / Z)
  E <- function(h, h0) (A0 * h0 + integ(function(u) w(u) * h(u), uc, HI)) / Z
  # mu
  mu.mean <- E(function(u) Cond(u, y, v)["m", ], m0)
  mu.sd <- if (tau.var.finite) sqrt(max(0, E(function(u) { cc <- Cond(u, y, v); exp(cc["ls2", ]) + cc["m", ]^2 }, s0^2 + m0^2) - mu.mean^2)) else Inf
  th.sd <- if (tau.var.finite) sqrt(max(0, E(function(u) { cc <- Cond(u, y, v); exp(cc["ls2", ]) + exp(2 * u) + cc["m", ]^2 }, s0^2 + m0^2) - mu.mean^2)) else Inf
  tau.mean <- E(function(u) exp(u), 0)
  tau.sd <- if (tau.var.finite) sqrt(max(0, E(function(u) exp(2 * u), 0) - tau.mean^2)) else Inf
  cdf.mu <- function(x) E(function(u) { cc <- Cond(u, y, v); pnorm((x - cc["m", ]) * exp(-0.5 * cc["ls2", ])) }, pnorm((x - m0) / s0))
  den.mu <- function(x) E(function(u) { cc <- Cond(u, y, v); dnorm((x - cc["m", ]) * exp(-0.5 * cc["ls2", ])) * exp(-0.5 * cc["ls2", ]) }, dnorm((x - m0) / s0) / s0)
  cdf.th <- function(x) E(function(u) { cc <- Cond(u, y, v); pnorm((x - cc["m", ]) / sqrt(exp(cc["ls2", ]) + exp(2 * u))) }, pnorm((x - m0) / s0))
  den.th <- function(x) E(function(u) { cc <- Cond(u, y, v); s <- sqrt(exp(cc["ls2", ]) + exp(2 * u)); dnorm((x - cc["m", ]) / s) / s }, dnorm((x - m0) / s0) / s0)
  cdf.tau <- function(t) { lt <- log(t); if (lt <= uc) return(exp(c0["ll", 1] - off) * pc(lt) / Z); (A0 + integ(w, uc, lt)) / Z }
  den.tau <- function(t) w(log(t)) / t / Z
  qreal <- function(cdf, p, centre, scale) { a <- centre - scale; b <- centre + scale
    while (cdf(a) > p) a <- centre - 2 * (centre - a); while (cdf(b) < p) b <- centre + 2 * (b - centre)
    uniroot(function(x) cdf(x) - p, c(a, b), tol = 1e-14)$root }
  qtau <- function(p) { if (p <= A0 / Z) return(exp(uniroot(function(lt) cdf.tau(exp(lt)) - p, c(-800, uc), tol = 1e-13)$root))
    exp(uniroot(function(lt) cdf.tau(exp(lt)) - p, c(uc, 60), tol = 1e-14)$root) }
  shortest <- function(q, den, lower0 = NULL) {      # connected interval of 95% probability with the smallest width
    width <- function(p) q(p + 0.95) - q(p); ps <- seq(0.0005, 0.0495, length.out = 15); ws <- vapply(ps, width, 0); i <- which.min(ws)
    g <- function(p) den(q(p)) - den(q(p + 0.95))
    lo <- if (i == 1) 1e-7 else ps[i - 1]; hi <- if (i == length(ps)) 0.05 - 1e-7 else ps[i + 1]
    # A singular density at zero does not exclude a narrower interior interval.
    p <- if (g(lo) < 0 && g(hi) > 0) uniroot(g, c(lo, hi), tol = 1e-12)$root else optimize(width, c(lo, hi), tol = 1e-10)$minimum
    interior <- c(q(p), q(p + 0.95))
    if (!is.null(lower0)) { boundary <- c(lower0, q(0.95)); if (diff(boundary) <= diff(interior)) return(boundary) }
    interior }
  sc <- max(s0, 1e-12) * 10
  qm <- function(p) qreal(cdf.mu, p, mu.mean, sc); qt <- function(p) qreal(cdf.th, p, mu.mean, sc)
  res$mu <- list(mean = mu.mean, sd = mu.sd, q = vapply(c(0.025, 0.5, 0.975), qm, 0), shortest = shortest(qm, den.mu), p.below.0 = cdf.mu(0))
  res$tau <- list(mean = tau.mean, sd = tau.sd, q = vapply(c(0.025, 0.5, 0.975), qtau, 0), shortest = shortest(qtau, den.tau, lower0 = 0))
  res$theta <- list(mean = mu.mean, sd = th.sd, q = vapply(c(0.025, 0.5, 0.975), qt, 0), shortest = shortest(qt, den.th))
  res }
# Part 4: the Rhodes fits again with a looser tolerance of bayesmeta's integrals (rel.tol.integrate = 1e-6; the default
# is 2^16 * .Machine$double.eps = 1.5e-11, with which every one of them stops, on a desktop R as well).
bm.rec <- function(b) { S <- b$summary; r <- list()
  for (nm in c("tau", "mu", "theta")) r[[nm]] <- list(mode = S["mode", nm], median = S["median", nm], mean = S["mean", nm], sd = S["sd", nm], shortest = c(S["95% lower", nm], S["95% upper", nm]),
    q = tryCatch(if (nm == "tau") b$qposterior(tau.p = c(0.025, 0.5, 0.975)) else if (nm == "mu") b$qposterior(mu.p = c(0.025, 0.5, 0.975)) else b$qposterior(mu.p = c(0.025, 0.5, 0.975), predict = TRUE), error = function(e) rep(NA_real_, 3)))
  r }
# ALMEP_SET = 1..13 runs one data set; a fit is given 5 minutes.
only <- as.integer(Sys.getenv("ALMEP_SET", "0"))
if (part == 4) for (di in seq_along(datasets)) for (pr in priors) { if (pr$f != "rhodes" || (only > 0 && di != only)) next
  ds <- datasets[[di]]; t0 <- Sys.time()
  P <- do.call(RhodesEtAlPrior, pr$args); rec <- list(set = ds$id, prior = pr$id, rel.tol.integrate = 1e-6)
  b <- tryCatch(withCallingHandlers({ setTimeLimit(elapsed = 300, transient = TRUE); bayesmeta(y = ds$y, sigma = sqrt(ds$v), tau.prior = P$dprior, rel.tol.integrate = 1e-6) }, warning = function(w) { rec$warning <<- conditionMessage(w); invokeRestart("muffleWarning") }), error = function(e) e)
  setTimeLimit(elapsed = Inf)
  if (inherits(b, "error")) rec$error <- conditionMessage(b) else rec <- c(rec, bm.rec(b))
  rec$seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
  out("ALMEPTOL", rec) }
for (di in seq_along(datasets)) { if ((di - 1) %% 3 + 1 != part) next
  ds <- datasets[[di]]
  for (pr in priors) {
    P <- if (pr$f == "turner") do.call(TurnerEtAlPrior, pr$args) else do.call(RhodesEtAlPrior, pr$args)
    par <- unname(P$parameters["tau", ])
    rec <- list(set = ds$id, y = ds$y, v = ds$v, prior = pr$id, family = pr$f, args = unlist(pr$args), par.tau = par)
    t0 <- Sys.time()
    b <- tryCatch(withCallingHandlers(bayesmeta(y = ds$y, sigma = sqrt(ds$v), tau.prior = P$dprior), warning = function(w) { rec$bm.warning <<- conditionMessage(w); invokeRestart("muffleWarning") }), error = function(e) e)
    if (inherits(b, "error")) rec$bm.error <- conditionMessage(b) else {
      S <- b$summary
      for (nm in c("tau", "mu", "theta")) rec[[paste0("bm.", nm)]] <- list(mode = S["mode", nm], median = S["median", nm], mean = S["mean", nm], sd = S["sd", nm], shortest = c(S["95% lower", nm], S["95% upper", nm]),
        q = tryCatch(if (nm == "tau") b$qposterior(tau.p = c(0.025, 0.5, 0.975)) else if (nm == "mu") b$qposterior(mu.p = c(0.025, 0.5, 0.975)) else b$qposterior(mu.p = c(0.025, 0.5, 0.975), predict = TRUE), error = function(e) rep(NA_real_, 3)))
      rec$bm.p.below.0 <- tryCatch(b$pposterior(mu = 0), error = function(e) NA_real_) }
    rec$bm.seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs")); t0 <- Sys.time()
    o <- tryCatch(own(ds$y, ds$v, pr$f, par), error = function(e) list(error = conditionMessage(e)))
    rec$own <- o; rec$own.seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
    out("ALMEPFIT", rec) } }
}
cat("ALMEPDONE\n")
