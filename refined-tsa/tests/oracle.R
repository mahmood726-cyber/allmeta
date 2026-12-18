# refined-tsa/tests/oracle.R -- reference values for the refined TSA page.
#
# Writes one JSON file (default refined-tsa/tests/fixtures/oracle.json) with:
#   * versions of R, RTSA, metafor, metadat, mvtnorm, jsonlite;
#   * corpus: 12 binary datasets from metadat (open data, GPL-2 package), each with the rows fed to RTSA and the RTSA()
#     retrospective analysis under 10 pre-registered configurations (or the error RTSA raised);
#   * metafor prediction intervals per cumulative look (t with k-1 df);
#   * boundary probes: RTSA::boundaries() designs and analyses;
#   * an independent exact reference for efficacy boundaries and for futility designs (recursive numerical integration
#     written here in R, separate from the page's JavaScript), cross-checked against mvtnorm (Miwa) on the first looks;
#   * ris() probes (prospective information sizes, tau^2 = 0, integer roots).
# Usage: Rscript --vanilla oracle.R [out.json]
suppressMessages({ library(RTSA); library(metafor); library(metadat); library(jsonlite); library(mvtnorm) })
args <- commandArgs(trailingOnly = TRUE)
out_file <- if (length(args)) args[1] else "refined-tsa/tests/fixtures/oracle.json"

num <- function(x) { if (is.null(x)) return(NULL); x <- as.numeric(x); x[is.nan(x)] <- NA; x }
safe <- function(expr) tryCatch(list(ok = TRUE, value = suppressWarnings(expr)), error = function(e) list(ok = FALSE, error = conditionMessage(e)))
# Amendment A2: every RTSA call and every exact-reference design is limited in elapsed time; a timeout is recorded
# as such (error text starts "TIMEOUT").
timed <- function(expr, secs) {
  setTimeLimit(elapsed = secs, transient = TRUE); on.exit(setTimeLimit(elapsed = Inf), add = TRUE)
  r <- safe(expr)
  if (!r$ok && grepl("elapsed time limit", r$error)) r$error <- paste0("TIMEOUT after ", secs, " s")
  r
}
RTSA_SECS <- 300; EXACT_SECS <- 900

# ---------------------------------------------------------------- corpus
mk <- function(eI, nI, eC, nC, yr = NULL) {
  # Amendment A3: counts are stored as double. RTSA's Mantel-Haenszel variance multiplies counts and overflows R's
  # 32-bit integer arithmetic for large trials when they are stored as integers (see int_runs below).
  d <- data.frame(eI = as.numeric(eI), nI = as.numeric(nI), eC = as.numeric(eC), nC = as.numeric(nC))
  if (!is.null(yr)) d$order <- rank(yr, ties.method = "first")
  d$study <- seq_len(nrow(d)); d
}
corpus <- list(
  bcg            = with(dat.bcg, mk(tpos, tpos + tneg, cpos, cpos + cneg, year)),
  egger2001      = with(dat.egger2001, mk(ai, n1i, ci, n2i, year)),
  li2007         = with(dat.li2007, mk(ai, n1i, ci, n2i, year)),
  lee2004        = with(dat.lee2004, mk(ai, n1i, ci, n2i, year)),
  nielweise2007  = with(dat.nielweise2007, mk(ai, n1i, ci, n2i, year)),
  lau1992        = with(dat.lau1992, mk(ai, n1i, ci, n2i, year)),
  anand1999      = with(dat.anand1999, mk(ai, n1i, ci, n2i, year)),
  laopaiboon2015 = with(dat.laopaiboon2015, mk(ai, n1i, ci, n2i, year)),
  hahn2001       = with(dat.hahn2001, mk(ai, n1i, ci, n2i)),
  graves2010     = with(dat.graves2010, mk(ai, n1i, ci, n2i)),
  damico2009     = with(dat.damico2009, mk(xt, nt, xc, nc, year)),
  hine1989       = with(dat.hine1989, mk(ai, n1i, ci, n2i))
)
configs <- list(
  A1  = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "none", fixed = FALSE, random_adj = "tau2", re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = NULL),
  A2  = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "none", fixed = FALSE, random_adj = "D2",   re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = NULL),
  A3  = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "none", fixed = FALSE, random_adj = "I2",   re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = NULL),
  A4  = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "none", fixed = TRUE,  random_adj = "tau2", re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = NULL),
  A5  = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "none", fixed = FALSE, random_adj = "tau2", re_method = "DL",      es_alpha = "esOF", es_beta = NULL),
  A6  = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "non-binding", fixed = FALSE, random_adj = "D2", re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = "esOF"),
  A7  = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "binding", fixed = FALSE, random_adj = "D2", re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = "esOF"),
  A8  = list(mc = 0.8, alpha = 0.025, beta = 0.1, side = 1, futility = "none", fixed = FALSE, random_adj = "D2", re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = NULL),
  A9  = list(mc = 0.7, alpha = 0.05,  beta = 0.2, side = 2, futility = "none", fixed = FALSE, random_adj = "D2", re_method = "DL_HKSJ", es_alpha = "esOF", es_beta = NULL),
  A10 = list(mc = 0.8, alpha = 0.05,  beta = 0.1, side = 2, futility = "none", fixed = FALSE, random_adj = "D2", re_method = "DL_HKSJ", es_alpha = "esPoc", es_beta = NULL)
)

run_rtsa <- function(d, cf) {
  r <- timed(RTSA(type = "analysis", data = d, outcome = "RR", mc = cf$mc, side = cf$side, alpha = cf$alpha, beta = cf$beta,
                 futility = cf$futility, es_alpha = cf$es_alpha, es_beta = cf$es_beta, fixed = cf$fixed,
                 random_adj = cf$random_adj, re_method = cf$re_method), RTSA_SECS)
  if (!r$ok) return(list(error = r$error))
  x <- r$value; rd <- x$results$results_df; sy <- x$results$metaanalysis$synthesize
  nt <- x$ris$NR_tau
  # Amendment A1: exact reference for the analysis efficacy boundaries (no binding futility), per-side spending at
  # u / max(u) as RTSA's analysis boundaries.
  ex_up <- NULL
  if (cf$futility != "binding") {
    u <- x$bounds$inf_frac; tau <- if (max(u) > 1) u / max(u) else u
    inc <- pmax(0, diff(c(0, sapply(tau, function(t) side_spend(cf$es_alpha, cf$alpha, t, cf$side, "per-side")))))
    ex_up <- tryCatch(num(ref_eff(u, inc, cf$side)), error = function(e) NULL)
  }
  list(
    RIS = num(x$results$RIS), HARIS = num(x$results$HARIS), SMA_RIS = num(x$results$SMA_RIS), SMA_HARIS = num(x$results$SMA_HARIS),
    root = num(x$bounds$root), fixed_used = isTRUE(x$settings$fixed),
    NF_full = num(x$ris$NF$NF_full), NR_D2_full = num(x$ris$NR_D2$NR_D2_full), NR_I2_full = num(x$ris$NR_I2$NR_I2_full),
    NR_tau_full = num(nt$NR_tau_full), minTrial = num(nt$NR_tau$minTrial), nPax = if (!is.null(nt$NR_tau$nPax)) num(nt$NR_tau$nPax) else NULL,
    war_het = x$ris$war_het,
    tau2 = num(sy$U[1]), I2 = num(sy$U[3]), D2 = num(sy$U[4]),
    df = lapply(as.list(rd), num),
    exact_upper = ex_up,
    bounds = list(inf_frac = num(x$bounds$inf_frac), upper = num(x$bounds$alpha_ubound), lower = num(x$bounds$alpha_lbound),
                  fut_upper = num(x$bounds$beta_ubound), fut_lower = num(x$bounds$beta_lbound)),
    seq_inf = list(stop_time = num(x$results$seq_inf$stop_time), stop_direction = x$results$seq_inf$stop_direction),
    names_results = names(x$results), names_rd = names(rd)
  )
}

# metafor prediction intervals at each cumulative look (k >= 2)
pi_looks <- function(d) {
  if (!is.null(d$order)) d <- d[order(d$order), ]
  d <- d[!(d$eI == 0 & d$eC == 0), ]
  es <- escalc("RR", ai = d$eI, n1i = d$nI, ci = d$eC, n2i = d$nC, to = "only0", add = 0.5)
  out <- list()
  for (k in 2:nrow(d)) {
    e <- es[1:k, ]
    f1 <- safe(rma(yi, vi, data = e, method = "DL", test = "knha"))
    f2 <- safe(rma(yi, vi, data = e, method = "REML", control = list(maxiter = 1000, stepadj = 0.5)))
    p1 <- if (f1$ok) { pr <- predict(f1$value); list(mu = num(f1$value$b), tau2 = num(f1$value$tau2), se = num(f1$value$se), pi_lb = num(pr$pi.lb), pi_ub = num(pr$pi.ub)) } else list(error = f1$error)
    p2 <- if (f2$ok) { m <- f2$value; q <- qt(0.975, k - 1); h <- q * sqrt(m$tau2 + m$se^2); list(mu = num(m$b), tau2 = num(m$tau2), se = num(m$se), pi_lb = num(m$b - h), pi_ub = num(m$b + h), pi_z_lb = num(predict(m)$pi.lb)) } else list(error = f2$error)
    out[[k - 1]] <- list(k = k, dl_knha = p1, reml = p2)
  }
  out
}

# ---------------------------------------------------------------- independent exact reference (R)
jt_pts <- function(mu, lo, hi, r) {
  j <- 1:(6 * r - 1)
  x <- ifelse(j < r, mu - 3 - 4 * log(r / j), ifelse(j <= 5 * r, mu - 3 + 3 * (j - r) / (2 * r), mu + 3 + 4 * log(r / (6 * r - j))))
  x <- x[x > lo & x < hi]
  c(if (is.finite(lo)) lo, x, if (is.finite(hi)) hi)
}
simpson <- function(pts) {
  if (length(pts) < 2) return(list(z = numeric(0), w = numeric(0)))
  m <- 2 * length(pts) - 1; z <- numeric(m); z[seq(1, m, 2)] <- pts
  z[seq(2, m - 1, 2)] <- (pts[-length(pts)] + pts[-1]) / 2
  w <- numeric(m)
  for (k in seq(1, m - 2, 2)) { h <- (z[k + 2] - z[k]) / 6; w[k] <- w[k] + h; w[k + 1] <- w[k + 1] + 4 * h; w[k + 2] <- w[k + 2] + h }
  list(z = z, w = w)
}
grid_u <- function(mu, ivs, r) {
  z <- numeric(0); w <- numeric(0)
  for (iv in ivs) { g <- simpson(jt_pts(mu, iv[1], iv[2], r)); z <- c(z, g$z); w <- c(w, g$w) }
  list(z = z, w = w)
}
RREF <- 96
st_start <- function(I1, th, ivs) { mu <- th * sqrt(I1); g <- grid_u(mu, ivs, RREF); list(z = g$z, w = g$w, h = dnorm(g$z - mu), I = I1) }
st_cross <- function(s, Ik, cc, th, upper = TRUE) {
  if (is.null(s)) { mu <- th * sqrt(Ik); return(pnorm(cc - mu, lower.tail = !upper)) }
  if (is.infinite(cc)) { m <- sum(s$w * s$h); return(if (upper == (cc < 0)) m else 0) }
  d <- Ik - s$I; x <- (cc * sqrt(Ik) - s$z * sqrt(s$I) - th * d) / sqrt(d)
  sum(s$w * s$h * pnorm(x, lower.tail = !upper))
}
st_adv <- function(s, Ik, th, ivs) {
  if (is.null(s)) return(st_start(Ik, th, ivs))
  d <- Ik - s$I; g <- grid_u(th * sqrt(Ik), ivs, RREF)
  K <- outer(g$z * sqrt(Ik) - th * d, s$z * sqrt(s$I), "-") / sqrt(d)
  h <- as.numeric(dnorm(K) %*% (s$w * s$h)) * sqrt(Ik) / sqrt(d)
  list(z = g$z, w = g$w, h = h, I = Ik)
}
region <- function(side, b, l) {
  if (side == 1) return(list(c(if (!is.null(l) && is.finite(l)) l else -Inf, b)))
  if (!is.null(l) && is.finite(l) && l > 0) return(if (l < b) list(c(-b, -l), c(l, b)) else list())
  list(c(-b, b))
}
ref_root <- function(f, lo, hi) { u <- uniroot(f, c(lo, hi), tol = 1e-14, maxiter = 2000); u$root }
ref_eff <- function(I, inc, side, fut = NULL) {
  K <- length(I); b <- numeric(K); s <- NULL
  for (k in 1:K) {
    if (!(inc[k] > 0)) b[k] <- Inf
    else if (k == 1) b[k] <- qnorm(inc[k], lower.tail = FALSE)
    else b[k] <- ref_root(function(cc) st_cross(s, I[k], cc, 0, TRUE) - inc[k], -10, 40)
    if (k < K) s <- st_adv(s, I[k], 0, region(side, b[k], if (is.null(fut)) NULL else fut[k]))
  }
  b
}
ref_beta <- function(I, tau, eff, beta, theta, rm, es = "esOF") {
  K <- length(I); cum <- sapply(seq_len(K), function(i) if (i <= rm) 0 else spend(es, beta, tau[i]))
  za <- numeric(K); s <- NULL
  for (k in 1:K) {
    inc <- if (k == 1) cum[1] else cum[k] - cum[k - 1]
    if (!(inc > 1e-15)) za[k] <- -Inf
    else if (k == 1) za[k] <- theta * sqrt(I[k]) + qnorm(inc)
    else za[k] <- tryCatch(ref_root(function(cc) st_cross(s, I[k], cc, theta, FALSE) - inc, -40, 40), error = function(e) eff[k])
    if (k < K) s <- st_adv(s, I[k], theta, list(c(if (is.finite(za[k])) za[k] else -Inf, eff[k])))
  }
  za
}
spend <- function(es, a, t) { t <- pmin(pmax(t, 0), 1); if (t <= 0) return(0); if (es == "esOF") 2 * pnorm(qnorm(1 - a / 2) / sqrt(t), lower.tail = FALSE) else a * log(1 + (exp(1) - 1) * t) }
side_spend <- function(es, alpha, t, side, conv) if (side == 1) spend(es, alpha, t) else if (conv == "per-side") spend(es, alpha / 2, t) else spend(es, alpha, t) / 2
ref_design <- function(timing, alpha, beta, side, futility, es_alpha, es_beta, conv = "per-side") {
  if (max(timing) < 1) timing <- c(timing, 1)
  K <- length(timing)
  cum <- sapply(timing, function(t) side_spend(es_alpha, alpha, t, side, conv)); inc <- pmax(0, diff(c(0, cum)))
  delta <- abs(qnorm(alpha / side) + qnorm(beta))
  b <- ref_eff(timing, inc, side)
  pw <- function(R, bb, ll, bind) { I <- timing * R; s <- NULL; p <- 0
    for (k in 1:K) { p <- p + st_cross(s, I[k], bb[k], delta, TRUE); if (k < K) s <- st_adv(s, I[k], delta, region(side, bb[k], if (bind) ll[k] else NULL)) }; p }
  if (futility == "none") return(list(upper = b, root = ref_root(function(R) pw(R, b, NULL, FALSE) - (1 - beta), 0.2, 20), fut = NULL))
  fd <- function(bb) {
    g <- function(rm) function(R) bb[K] - ref_beta(timing * R, timing, bb, beta, delta, rm, es_beta)[K]
    scan <- function(gf) { xs <- seq(0.9, 3, by = 0.05); v <- sapply(xs, gf); i <- which(diff(sign(v)) != 0)[1]; if (is.na(i)) NA else ref_root(gf, xs[i], xs[i + 1]) }
    R <- scan(g(0)); za <- ref_beta(timing * R, timing, bb, beta, delta, 0, es_beta); rm <- 0
    if (side == 2) { rm <- sum(za < 0); if (rm > 0) { R <- scan(g(rm)); za <- ref_beta(timing * R, timing, bb, beta, delta, rm, es_beta) } }
    list(R = R, za = za)
  }
  f <- fd(b)
  if (futility == "binding") {
    for (it in 1:100) {
      lb <- ifelse(is.finite(f$za), f$za, NA)
      bn <- ref_eff(timing, inc, side, lb); fn <- fd(bn)
      dd <- max(abs(fn$R - f$R), abs(bn[is.finite(bn) & is.finite(b)] - b[is.finite(bn) & is.finite(b)]))
      b <- bn; f <- fn; if (dd < 1e-10) break
    }
  }
  list(upper = b, root = f$R, fut = ifelse(is.finite(f$za), f$za, NA))
}
# mvtnorm (Miwa) check of per-look upper crossing probabilities for efficacy-only designs, first looks only
mvt_cross <- function(I, b, side, kmax = 6) {
  K <- min(length(I), kmax); out <- numeric(K)
  for (k in 1:K) {
    if (!is.finite(b[k])) { out[k] <- 0; next }
    if (k == 1) { out[k] <- pnorm(b[1], lower.tail = FALSE); next }
    S <- outer(I[1:k], I[1:k], function(a, c) sqrt(pmin(a, c) / pmax(a, c)))
    lo <- if (side == 2) c(-b[seq_len(k - 1)], b[k]) else c(rep(-Inf, k - 1), b[k])
    hi <- c(b[seq_len(k - 1)], Inf)
    out[k] <- as.numeric(pmvnorm(lower = lo, upper = hi, corr = S, algorithm = Miwa(steps = 4096)))
  }
  out
}

# ---------------------------------------------------------------- boundary probes
eq <- function(K) seq_len(K) / K
probes <- list(
  B01 = list(timing = eq(2),  alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B02 = list(timing = eq(3),  alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B03 = list(timing = eq(4),  alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B04 = list(timing = eq(5),  alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B05 = list(timing = eq(10), alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B06 = list(timing = eq(20), alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B07 = list(timing = eq(5),  alpha = 0.01, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B08 = list(timing = eq(10), alpha = 0.01, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B09 = list(timing = eq(20), alpha = 0.01, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B10 = list(timing = eq(10), alpha = 0.001, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B11 = list(timing = c(0.1, 0.3, 0.6, 1), alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  B12 = list(timing = c(0.05, 0.15, 0.4, 0.7, 1), alpha = 0.05, beta = 0.2, side = 2, futility = "none", es_alpha = "esOF"),
  B13 = list(timing = eq(5),  alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esPoc"),
  B14 = list(timing = eq(3),  alpha = 0.025, beta = 0.1, side = 1, futility = "none", es_alpha = "esOF"),
  B15 = list(timing = eq(5),  alpha = 0.025, beta = 0.1, side = 1, futility = "none", es_alpha = "esOF"),
  B16 = list(timing = eq(3),  alpha = 0.05, beta = 0.1, side = 2, futility = "non-binding", es_alpha = "esOF", es_beta = "esOF"),
  B17 = list(timing = eq(4),  alpha = 0.05, beta = 0.1, side = 2, futility = "non-binding", es_alpha = "esOF", es_beta = "esOF"),
  B18 = list(timing = eq(5),  alpha = 0.05, beta = 0.2, side = 2, futility = "non-binding", es_alpha = "esOF", es_beta = "esOF"),
  B19 = list(timing = eq(4),  alpha = 0.025, beta = 0.1, side = 1, futility = "non-binding", es_alpha = "esOF", es_beta = "esOF"),
  B20 = list(timing = eq(3),  alpha = 0.025, beta = 0.1, side = 1, futility = "binding", es_alpha = "esOF", es_beta = "esOF"),
  B21 = list(timing = eq(4),  alpha = 0.025, beta = 0.1, side = 1, futility = "binding", es_alpha = "esOF", es_beta = "esOF"),
  B22 = list(timing = eq(5),  alpha = 0.025, beta = 0.2, side = 1, futility = "binding", es_alpha = "esOF", es_beta = "esOF"),
  B23 = list(timing = eq(3),  alpha = 0.05, beta = 0.1, side = 2, futility = "binding", es_alpha = "esOF", es_beta = "esOF"),
  B24 = list(timing = eq(4),  alpha = 0.05, beta = 0.1, side = 2, futility = "binding", es_alpha = "esOF", es_beta = "esOF"),
  B25 = list(timing = eq(5),  alpha = 0.05, beta = 0.2, side = 2, futility = "binding", es_alpha = "esOF", es_beta = "esOF"),
  B26 = list(timing = eq(4),  alpha = 0.05, beta = 0.1, side = 2, futility = "non-binding", es_alpha = "esPoc", es_beta = "esPoc")
)
run_probe <- function(p) {
  r <- timed(boundaries(timing = p$timing, alpha = p$alpha, beta = p$beta, side = p$side, futility = p$futility,
                       es_alpha = p$es_alpha, es_beta = p$es_beta, type = "design"), RTSA_SECS)
  rt <- if (r$ok) list(inf_frac = num(r$value$inf_frac), upper = num(r$value$alpha_ubound), fut_upper = num(r$value$beta_ubound),
                       fut_lower = num(r$value$beta_lbound), root = num(r$value$root), tIe = num(r$value$tIe[[2]]), pwr = num(r$value$pwr[[2]])) else list(error = r$error)
  t0 <- Sys.time()
  ex <- timed(ref_design(p$timing, p$alpha, p$beta, p$side, p$futility, p$es_alpha, if (is.null(p$es_beta)) "esOF" else p$es_beta), EXACT_SECS)
  exl <- if (ex$ok) list(upper = num(ex$value$upper), root = num(ex$value$root), fut = num(ex$value$fut)) else list(error = ex$error)
  mv <- NULL
  if (ex$ok && p$futility != "binding") {
    tt <- if (max(p$timing) < 1) c(p$timing, 1) else p$timing
    mv <- list(cross = num(mvt_cross(tt, ex$value$upper, p$side)),
               target = num(diff(c(0, sapply(tt, function(t) side_spend(p$es_alpha, p$alpha, t, p$side, "per-side"))))[1:min(length(tt), 6)]))
  }
  list(spec = p, rtsa = rt, exact = exl, mvtnorm = mv, exact_secs = as.numeric(Sys.time() - t0, units = "secs"))
}

# analysis-type probes: boundaries(type = "analysis") at observed fractions with the design root
aprobes <- list(
  C01 = list(timing = c(0.2, 0.45, 0.8), alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  C02 = list(timing = c(0.15, 0.5, 0.9, 1.0), alpha = 0.05, beta = 0.1, side = 2, futility = "none", es_alpha = "esOF"),
  C03 = list(timing = c(0.2, 0.45, 0.8), alpha = 0.05, beta = 0.1, side = 2, futility = "non-binding", es_alpha = "esOF", es_beta = "esOF"),
  C04 = list(timing = c(0.3, 0.6), alpha = 0.025, beta = 0.1, side = 1, futility = "none", es_alpha = "esOF")
)
run_aprobe <- function(p) {
  d <- safe(boundaries(timing = p$timing, alpha = p$alpha, beta = p$beta, side = p$side, futility = p$futility,
                       es_alpha = p$es_alpha, es_beta = p$es_beta, type = "design"))
  if (!d$ok) return(list(spec = p, error = d$error))
  R <- d$value$root; tt <- c(p$timing[p$timing < R], R)
  a <- safe(boundaries(timing = tt, alpha = p$alpha, beta = p$beta, side = p$side, futility = p$futility,
                       es_alpha = p$es_alpha, es_beta = p$es_beta, type = "analysis", design_R = R))
  if (!a$ok) return(list(spec = p, root = num(R), error = a$error))
  mx <- max(tt); tau <- if (mx > 1) tt / mx else tt
  inc <- pmax(0, diff(c(0, sapply(tau, function(t) side_spend(p$es_alpha, p$alpha, t, p$side, "per-side")))))
  list(spec = p, root = num(R), u = num(tt), upper = num(a$value$alpha_ubound), fut_upper = num(a$value$beta_ubound),
       fut_lower = num(a$value$beta_lbound), exact_upper = num(ref_eff(tt, inc, p$side)))
}

# ---------------------------------------------------------------- ris() probes
zz <- function(alpha, beta, side, mc) (qnorm(1 - alpha / side) + qnorm(1 - beta))^2 / log(mc)^2
risp <- list(
  R01 = list(outcome = "RR", mc = 0.8, pC = 0.1, tau2 = 0.05),
  R02 = list(outcome = "RR", mc = 0.8, pC = 0.1, tau2 = 0.2),
  R03 = list(outcome = "RR", mc = 0.75, pC = 0.3, tau2 = 0.01),
  R04 = list(outcome = "OR", mc = 0.8, pC = 0.2, tau2 = 0.05),
  R05 = list(outcome = "RR", mc = 0.8, pC = 0.1, D2 = 0.5),
  R06 = list(outcome = "RR", mc = 0.8, pC = 0.1, I2 = 0.3),
  R07 = list(outcome = "RR", mc = 0.8, pC = 0.1, tau2 = 0),
  R08 = list(outcome = "RR", mc = 0.8, pC = 0.1, tau2 = 3 / zz(0.05, 0.1, 2, 0.8)),
  R09 = list(outcome = "RR", mc = 0.8, pC = 0.1, tau2 = 2 / zz(0.05, 0.1, 2, 0.8) * (1 + 1e-7)),
  R10 = list(outcome = "RR", mc = 0.8, pC = 0.1, tau2 = 2 / zz(0.05, 0.1, 2, 0.8) * (1 - 1e-7)),
  R11 = list(outcome = "OR", mc = 0.7, pC = 0.15, tau2 = 1 / zz(0.05, 0.1, 2, 0.7) * (1 + 1e-6)),
  R12 = list(outcome = "RR", mc = 0.8, pC = 0.1, tau2 = 0.05, side = 1, alpha = 0.025)
)
run_ris <- function(p) {
  side <- if (is.null(p$side)) 2 else p$side; alpha <- if (is.null(p$alpha)) 0.05 else p$alpha
  r <- safe(ris(outcome = p$outcome, mc = p$mc, pC = p$pC, side = side, alpha = alpha, beta = 0.1, fixed = FALSE,
                tau2 = p$tau2, I2 = p$I2, D2 = p$D2))
  if (!r$ok) return(list(spec = p, error = r$error))
  x <- r$value
  list(spec = p, NF = num(x$NF), NR_D2 = num(x$NR_D2), NR_I2 = num(x$NR_I2), minTrial = num(x$NR_tau$minTrial),
       nPax = if (!is.null(x$NR_tau$nPax)) num(x$NR_tau$nPax) else NULL,
       exact_root = if (!is.null(p$tau2)) num(p$tau2 * zz(alpha, 0.1, side, p$mc)) else NULL)
}

# ---------------------------------------------------------------- design-based analysis probe (living workflow)
design_probe <- function() {
  d <- corpus$lee2004
  des <- safe(RTSA(type = "design", outcome = "RR", mc = 0.8, pC = 0.1, side = 2, alpha = 0.05, beta = 0.1,
                   timing = c(0.25, 0.5, 0.75, 1), fixed = TRUE))
  if (!des$ok) return(list(error = des$error))
  an <- safe(RTSA(type = "analysis", design = des$value, data = d))
  list(design_RIS = num(des$value$results$RIS), design_SMA_RIS = num(des$value$results$SMA_RIS), design_root = num(des$value$bounds$root),
       analysis = if (an$ok) list(df = lapply(as.list(an$value$results$results_df), num), bounds_inf_frac = num(an$value$bounds$inf_frac),
                                   upper = num(an$value$bounds$alpha_ubound), root = num(an$value$bounds$root)) else list(error = an$error))
}

res <- list(
  versions = list(R = R.version.string, RTSA = as.character(packageVersion("RTSA")), metafor = as.character(packageVersion("metafor")),
                  metadat = as.character(packageVersion("metadat")), mvtnorm = as.character(packageVersion("mvtnorm")),
                  jsonlite = as.character(packageVersion("jsonlite")), exact_reference_mesh_r = RREF),
  created = format(Sys.time(), "%Y-%m-%d %H:%M:%S %Z"),
  configs = configs,
  corpus = lapply(names(corpus), function(n) {
    d <- corpus[[n]]
    cat("dataset", n, "\n")
    list(name = n, rows = d, pi = pi_looks(d), runs = lapply(names(configs), function(cn) { t0 <- Sys.time(); x <- run_rtsa(d, configs[[cn]]); cat("  ", cn, round(as.numeric(Sys.time() - t0, units = "secs"), 1), "s", if (!is.null(x$error)) x$error, "\n"); flush(stdout()); x }) |> setNames(names(configs)))
  }),
  probes = lapply(names(probes), function(n) { cat("probe", n, "\n"); c(list(id = n), run_probe(probes[[n]])) }),
  aprobes = lapply(names(aprobes), function(n) c(list(id = n), run_aprobe(aprobes[[n]]))),
  ris = lapply(names(risp), function(n) c(list(id = n), run_ris(risp[[n]]))),
  design_probe = design_probe(),
  # Amendment A3: the same dataset with integer storage (as metadat ships it), RTSA defaults (A1) and fixed = TRUE (A4)
  int_runs = list(
    bcg_A1 = run_rtsa(with(dat.bcg, { d <- data.frame(eI = tpos, nI = tpos + tneg, eC = cpos, nC = cpos + cneg); d$order <- rank(year, ties.method = "first"); d$study <- seq_len(nrow(d)); d }), configs$A1),
    bcg_A4 = run_rtsa(with(dat.bcg, { d <- data.frame(eI = tpos, nI = tpos + tneg, eC = cpos, nC = cpos + cneg); d$order <- rank(year, ties.method = "first"); d$study <- seq_len(nrow(d)); d }), configs$A4),
    storage = typeof(dat.bcg$tpos))
)
names(res$corpus) <- names(corpus)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, null = "null", na = "null"), out_file)
cat("wrote", out_file, "\n")
