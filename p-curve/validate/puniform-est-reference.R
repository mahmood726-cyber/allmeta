# Reference for the panel "p-uniform: all six estimators" of the p-curve page (p-curve/puniform-est.js):
# puniform 0.2.8, puniform(yi =, vi =, side =, method =) for the methods P, LNP, LN1MINP, KS, AD and ML.
#
# For every data set, side and alpha two things are stored:
#   pkg   what puniform() returns for each method (or the error), as shipped;
#   ex    the same quantities solved to machine precision by code written here that shares nothing with the
#         package or with the page: conditional p-values from pnorm(log.p = TRUE), bisection down to neighbouring
#         doubles, the Kolmogorov-Smirnov minimum as the crossing of D+ and D-, the Anderson-Darling minimum from
#         a scan of 4,000 points and optimize(), the likelihood from dnorm / pnorm in logs.
# Run:  PUNIFORM_SRC=<puniform>/R PUNIFORM_DATA=<puniform>/data ADGOF_SRC=<ADGofTest>/R Rscript puniform-est-reference.R > out.txt
#       node puniform-est-reference-build.mjs out.txt      (with both packages installed, leave the variables empty)
# PUNIEST_PART=1..4 runs a quarter of the data sets.
options(digits = 17, warn = 1)
src <- Sys.getenv("PUNIFORM_SRC"); part <- as.integer(Sys.getenv("PUNIEST_PART", "0"))
if (nzchar(src)) {
  for (f in list.files(Sys.getenv("ADGOF_SRC"), full.names = TRUE)) source(f)
  ADGofTest <- environment()   # puniform calls ADGofTest::ad.test
  for (f in setdiff(list.files(src), c("RcppExports.R", "zzz.R"))) { txt <- readLines(file.path(src, f)); txt <- gsub("ADGofTest::", "", txt, fixed = TRUE); eval(parse(text = txt)) }
  load(file.path(Sys.getenv("PUNIFORM_DATA"), "data.mccall93.RData")); ver <- "0.2.8 (CRAN source)"
} else { library(puniform); data(data.mccall93); get_cv_P <- puniform:::get_cv_P; escompute <- puniform:::escompute; ver <- as.character(packageVersion("puniform")) }
suppressMessages({ library(metafor); library(metadat) })
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (is.nan(x)) '"NaN"' else if (!is.finite(x)) (if (x > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", x)
J <- function(x) { if (is.null(x)) return("null")
  if (is.list(x)) return(paste0("{", paste(vapply(names(x), function(n) paste0('"', n, '":', J(x[[n]])), ""), collapse = ","), "}"))
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", x)), '"'); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]"))
  if (length(x) == 1) num(x) else paste0("[", paste(vapply(x, num, ""), collapse = ","), "]") }
out <- function(tag, x) cat(tag, " ", J(x), "\n", sep = "")
out("PUINFO", list(R = R.version.string, puniform = ver, part = part))
if (part <= 1) out("PUCV", list(k = 1:100, cv = vapply(1:100, get_cv_P, 0), cv101 = get_cv_P(101), cv250 = get_cv_P(250)))

# ---------- data sets ----------
sets <- list()
add <- function(id, yi, vi, sides = c("right", "left"), alphas = 0.05, label = NULL) { ok <- is.finite(yi) & is.finite(vi) & vi > 0
  sets[[length(sets) + 1]] <<- list(id = id, y = as.numeric(yi[ok]), v = as.numeric(vi[ok]), sides = sides, alphas = alphas, label = label) }
es <- escompute(ri = data.mccall93$ri, ni = data.mccall93$ni, alpha = 0.025, side = "right", measure = "COR")
add("mccall93", es$yi, es$vi, alphas = c(0.05, 0.10), label = "McCall and Carriger 1993 (Fisher z)")
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg", d$yi, d$vi, label = "BCG vaccine trials (log risk ratio)")
add("lehmann2018", dat.lehmann2018$yi, dat.lehmann2018$vi, label = "Lehmann et al. 2018, red and attractiveness (SMD)")
add("bangertdrowns2004", dat.bangertdrowns2004$yi, dat.bangertdrowns2004$vi, label = "Bangert-Drowns et al. 2004 (SMD)")
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = dat.molloy2014); add("molloy2014", d$yi, d$vi, label = "Molloy et al. 2014 (Fisher z)")
add("hackshaw1998", dat.hackshaw1998$yi, dat.hackshaw1998$vi, label = "Hackshaw et al. 1998 (log odds ratio)")
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.egger2001); add("egger2001", d$yi, d$vi)
add("baskerville2012", dat.baskerville2012$smd, dat.baskerville2012$se^2)
d <- escalc(measure = "SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999); add("normand1999", d$yi, d$vi)
add("konstantopoulos2011", dat.konstantopoulos2011$yi, dat.konstantopoulos2011$vi)
# constructed sets: z values chosen, effects and variances follow
zc <- qnorm(0.975)
mk <- function(z, s) list(y = z * s, v = s^2)
base.z <- c(2.05, 2.31, 2.60, 3.10, 2.02, 4.40, 2.85, 1.20, 0.40, -0.70); base.s <- c(0.21, 0.15, 0.30, 0.12, 0.25, 0.10, 0.18, 0.22, 0.28, 0.20)
b <- mk(base.z, base.s); add("base", b$y, b$v, alphas = c(0.05, 0.10, 0.01))
add("base mmHg (x 40)", b$y * 40, b$v * 1600, sides = "right")
add("base tiny units (x 0.001)", b$y * 0.001, b$v * 1e-6, sides = "right")
add("base shifted left", -b$y, b$v, sides = "left")
b <- mk(2.4, 0.2); add("one study", b$y, b$v, sides = "right")
b <- mk(c(2.1, 3.3), c(0.2, 0.1)); add("two studies", b$y, b$v, sides = "right")
b <- mk(zc + c(0.001, 0.004, 0.010, 0.020, 0.035), c(0.2, 0.15, 0.25, 0.1, 0.3)); add("just significant", b$y, b$v, sides = "right")
b <- mk(zc + c(1e-6, 2e-6, 5e-6), c(0.2, 0.15, 0.25)); add("barely significant (1e-6 above the critical value)", b$y, b$v, sides = "right")
b <- mk(c(6, 8.5, 11, 14, 9.2, 7.1), c(0.1, 0.12, 0.08, 0.05, 0.2, 0.15)); add("very large z", b$y, b$v, sides = "right")
b <- mk(c(25, 39.5, 41, 30, 45), c(0.02, 0.01, 0.015, 0.03, 0.012)); add("huge z (25 to 45)", b$y, b$v, sides = "right")
b <- mk(c(2.2, 2.5, 3.0, 12, 2.1, 2.3), c(0.2, 0.2, 0.2, 0.01, 0.3, 0.25)); add("one precise large study among small ones", b$y, b$v, sides = "right")
b <- mk(c(2.5, 2.5, 2.5, 2.5), c(0.2, 0.2, 0.2, 0.2)); add("identical studies", b$y, b$v, sides = "right")
set.seed(20261216)
sim <- function(k, mu, tau, smin, smax) { y <- v <- numeric(0)
  while (length(y) < k) { s <- runif(1, smin, smax); e <- rnorm(1, mu + rnorm(1, 0, tau), s); if (e / s > zc || runif(1) < 0.2) { y <- c(y, e); v <- c(v, s^2) } }
  list(y = y, v = v) }
b <- sim(40, 0.3, 0, 0.1, 0.4); add("simulated, k = 40, effect 0.3", b$y, b$v, sides = "right")
b <- sim(40, 0, 0, 0.1, 0.4); add("simulated, k = 40, no effect", b$y, b$v, sides = "right")
b <- sim(60, 0.4, 0.3, 0.1, 0.4); add("simulated, k = 60, heterogeneous", b$y, b$v, sides = "right")
b <- sim(150, 0.2, 0.1, 0.08, 0.5); add("simulated, k = 150", b$y, b$v, sides = "right")
b <- sim(420, 0.5, 0.1, 0.05, 0.3); add("simulated, k = 420, effect 0.5", b$y, b$v, sides = "right")
b <- sim(900, 0.25, 0.1, 0.05, 0.3); add("simulated, k = 900", b$y, b$v, sides = "right")

# ---------- exact solution, independent of the package ----------
bis <- function(f, lo, hi) { flo <- f(lo); for (i in 1:2200) { m <- (lo + hi) / 2; if (m == lo || m == hi) break; if ((f(m) < 0) == (flo < 0)) lo <- m else hi <- m }; (lo + hi) / 2 }
rootm <- function(f, start, step, lo = NULL, hi = NULL) {   # f rises with d
  if (is.null(lo)) { lo <- if (is.null(hi)) start else hi; w <- step; while (!(f(lo) < 0)) { lo <- lo - w; w <- 2 * w; if (w > 1e16 * step) return(NA_real_) } }
  if (is.null(hi)) { hi <- if (is.null(lo)) start else max(lo, start); w <- step; while (!(f(hi) > 0)) { hi <- hi + w; w <- 2 * w; if (w > 1e16 * step) return(NA_real_) } }
  bis(f, lo, hi) }
exact <- function(y, v, alpha) {
  s <- sqrt(v); zcv <- qnorm(alpha / 2, lower.tail = FALSE); k <- length(y)
  cc <- y / s - zcv                                        # distance of each z from the critical value, kept exact
  # Far in the tail (x > 30) the Mills ratio Q(x) / phi(x) comes from its asymptotic series; differences of two
  # log tails are then formed without cancellation.
  S1 <- function(x) 1/x^2 - 3/x^4 + 15/x^6 - 105/x^8 + 945/x^10 - 10395/x^12        # 1 - x Q(x) / phi(x)
  l1me <- function(x) ifelse(x < -log(2), log1p(-exp(x)), log(-expm1(x)))            # log(1 - e^x)
  dl <- function(b) { a <- b + cc
    ifelse(b > 30, -cc * (a + b) / 2 + log(b / a) + log1p(-S1(a)) - log1p(-S1(b)), pnorm(a, lower.tail = FALSE, log.p = TRUE) - pnorm(b, lower.tail = FALSE, log.p = TRUE)) }
  lq <- function(d) dl(zcv - d / s)
  l1q <- function(d) { b <- zcv - d / s; a <- b + cc   # log P(b < Z < a) - log P(Z > b)
    ifelse(b >= 0, l1me(dl(b)),
      ifelse(a <= 0, pnorm(a, log.p = TRUE) + l1me(pnorm(b, log.p = TRUE) - pnorm(a, log.p = TRUE)), log(pnorm(a) - pnorm(b))) - pnorm(b, lower.tail = FALSE, log.p = TRUE)) }
  sq <- function(d) sum(exp(lq(d))); snl <- function(d) -sum(lq(d)); snl1 <- function(d) -sum(l1q(d))
  st <- max(y); step <- max(s); res <- list(k = k, zcv = zcv)
  cv <- get_cv_P(k)
  res$P <- list(est = rootm(function(d) sq(d) - k / 2, st, step), lb = rootm(function(d) sq(d) - cv, st, step), ub = rootm(function(d) sq(d) - (k - cv), st, step), cv = cv, s0 = sq(0))
  g1 <- qgamma(0.025, k); g2 <- qgamma(0.975, k)
  res$LNP <- list(est = rootm(function(d) k - snl(d), st, step), lb = rootm(function(d) g2 - snl(d), st, step), ub = rootm(function(d) g1 - snl(d), st, step),
    L0 = snl(0), p0 = pgamma(snl(0), k, lower.tail = FALSE))
  res$LN1MINP <- list(est = rootm(function(d) snl1(d) - k, st, step), lb = rootm(function(d) snl1(d) - g1, st, step), ub = rootm(function(d) snl1(d) - g2, st, step),
    L0 = snl1(0), p0 = pgamma(snl1(0), k))
  dpm <- function(d) { q <- sort(exp(lq(d))); c(max((1:k) / k - q), max(q - (0:(k - 1)) / k)) }
  eks <- rootm(function(d) { u <- dpm(d); u[2] - u[1] }, st, step)
  res$KS <- list(est = eks, stat = max(dpm(eks)))
  ad <- function(d) { o <- order(lq(d)); a <- lq(d)[o]; b <- l1q(d)[o]; -k - mean((2 * (1:k) - 1) * (a + rev(b))) }
  a0 <- rootm(function(d) sq(d) - 0.001 * k, st, step); a1 <- rootm(function(d) sq(d) - 0.999 * k, st, step)
  gr <- seq(a0, a1, length.out = 4001); fv <- vapply(gr, ad, 0); i <- which.min(fv)
  o <- optimize(ad, c(gr[max(1, i - 1)], gr[min(4001, i + 1)]), tol = 1e-13 * (1 + abs(gr[i])))
  loc <- sum(diff(sign(diff(fv))) > 0)
  res$AD <- list(est = o$minimum, stat = o$objective, grid.minima = loc)
  ll <- function(d) { b <- zcv - d / s; a <- b + cc
    sum(ifelse(b > 30, -cc * (a + b) / 2 + log(sqrt(2 * pi)) + log(b) - log1p(-S1(b)), dnorm(a, log = TRUE) + log(sqrt(2 * pi)) - pnorm(b, lower.tail = FALSE, log.p = TRUE))) }   # without the constant
  sc <- function(d) { b <- zcv - d / s   # hazard minus b: from the series far in the tail
    ex <- ifelse(b > 30, b * S1(b) / (1 - S1(b)), exp(dnorm(b, log = TRUE) - pnorm(b, lower.tail = FALSE, log.p = TRUE)) - b)
    sum((cc - ex) / s) }
  eml <- rootm(function(d) -sc(d), st, step); lmax <- ll(eml); cr <- qchisq(0.95, 1)
  res$ML <- list(est = eml, lb = rootm(function(d) cr - 2 * (lmax - ll(d)), st, step, hi = eml), ub = rootm(function(d) 2 * (lmax - ll(d)) - cr, st, step, lo = eml), L0 = 2 * (lmax - ll(0)))
  w <- 1 / v
  res$fns <- list(sq = sq, snl = snl, snl1 = snl1, ll = ll, lmax = lmax)
  res }

FIELDS <- c("est", "ci.lb", "ci.ub", "ksig", "approx.est", "approx.ci.lb", "ext.lb", "L.0", "pval.0", "approx.0.imp", "L.pb", "pval.pb", "approx.pb", "est.fe", "se.fe", "zval.fe", "pval.fe", "ci.lb.fe", "ci.ub.fe", "Qstat", "Qpval")
for (si in seq_along(sets)) { if (part > 0 && (si - 1) %% 4 + 1 != part) next
  S <- sets[[si]]
  out("PUSET", list(id = S$id, y = S$y, v = S$v, label = S$label))
  for (side in S$sides) for (alpha in S$alphas) {
    sg <- if (side == "left") -1 else 1; ym <- sg * S$y; sig <- pnorm(ym / sqrt(S$v), lower.tail = FALSE) < alpha / 2
    rec <- list(set = S$id, side = side, alpha = alpha, ksig = sum(sig))
    if (sum(sig) > 0) {
      ex <- tryCatch(exact(ym[sig], S$v[sig], alpha), error = function(e) list(error = conditionMessage(e)))
      if (is.null(ex$error)) { fe <- sum(ym / S$v) / sum(1 / S$v); f <- ex$fns; ex$fns <- NULL
        ex$fe <- list(est = fe, se = sqrt(1 / sum(1 / S$v)), Q = sum((ym - fe)^2 / S$v))
        ex$P$spb <- f$sq(fe); ex$LNP$Lpb <- f$snl(fe); ex$LNP$ppb <- pgamma(f$snl(fe), ex$k); ex$LN1MINP$Lpb <- f$snl1(fe); ex$LN1MINP$ppb <- pgamma(f$snl1(fe), ex$k, lower.tail = FALSE)
        ex$ML$Lpb <- 2 * (f$lmax - f$ll(fe)); ex$ML$lmax <- f$lmax }
      rec$ex <- ex }
    out("PUEX", rec)
    for (m in c("P", "LNP", "LN1MINP", "KS", "AD", "ML")) {
      r <- list(set = S$id, side = side, alpha = alpha, method = m); wn <- character(0); t0 <- Sys.time()
      p <- tryCatch(withCallingHandlers({ setTimeLimit(elapsed = 60, transient = TRUE); puniform(yi = S$y, vi = S$v, side = side, method = m, alpha = alpha) },
        warning = function(w) { wn <<- c(wn, conditionMessage(w)); invokeRestart("muffleWarning") }), error = function(e) e)
      setTimeLimit(elapsed = Inf)
      if (inherits(p, "error")) r$error <- conditionMessage(p) else for (f in FIELDS) r[[f]] <- as.numeric(p[[f]])
      if (length(wn)) r$warning <- paste(unique(wn), collapse = " | ")
      r$seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs"))
      out("PUPKG", r) } } }
cat("PUDONE\n")
