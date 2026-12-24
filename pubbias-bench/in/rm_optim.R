## Does copas() return the maximum of its own likelihood? Multi-start re-maximisation of metasens:::copas.loglik.* at the
## (gamma0, gamma1) points copas() itself used. nll = minus log-likelihood as defined in R/copas-internal.R (smaller is better).
suppressMessages({library(meta); library(metasens)}); options(warn = -1, width = 250)
cat(R.version.string, "meta", as.character(packageVersion("meta")), "metasens", as.character(packageVersion("metasens")), "\n")
ll1 <- metasens:::copas.loglik.without.beta; gr1 <- metasens:::copas.gradient.without.beta; ll2 <- metasens:::copas.loglik.with.beta
recopas <- function(cc) {
  TE <- cc$TE; se <- cc$seTE; b <- cc$rho.bound; left <- cc$left; n <- length(cc$TE.slope)
  g0 <- c(10, cc$x.slope * diff(range(cc$gamma0)) + min(cc$gamma0)); g1 <- c(0, cc$y.slope * diff(range(cc$gamma1)) + min(cc$gamma1))
  if (length(g0) != n || max(abs(pnorm(g0 + g1 / max(se)) - cc$publprob)) > 1e-8) return(NULL)
  rl <- if (left) c(0, b) else c(-b, 0)
  sc <- max(abs(cc$TE.random), sd(TE), median(se))
  mus <- cc$TE.random + c(0, -2, 2) * cc$seTE.random; taus <- c(cc$tau, 0.01 * sc, cc$tau * 2 + 0.1 * sc)
  st <- expand.grid(mu = mus, rho = c(-.95, -.5, -.1, .1, .5, .95) * b, tau = taus)
  st2 <- expand.grid(mu = mus[1], rho = c(0.05, 0.5, 0.95) * (rl[1] + rl[2]), tau = taus, beta = c(0, -1, 1))
  fit <- function(p0, fn, gr, lo, up, g, ps) { o <- try(optim(p0, fn, gr, lower = lo, upper = up, gamma = g, TE = TE, seTE = se, method = "L-BFGS-B", control = list(parscale = ps, factr = 1e3, maxit = 1000, ndeps = rep(1e-6, length(p0)))), silent = TRUE)
    if (inherits(o, "try-error") || !is.finite(o$value)) NULL else o }
  out <- NULL
  for (i in seq_len(n)) { g <- c(g0[i], g1[i]); b1 <- b1r <- b2 <- NULL
    for (s in seq_len(nrow(st))) { p0 <- unlist(st[s, ]); o <- fit(p0, ll1, gr1, c(-Inf, -b, 0), c(Inf, b, Inf), g, c(sc, 1, sc)); if (!is.null(o) && (is.null(b1) || o$value < b1$value)) b1 <- o
      if (p0[2] >= rl[1] && p0[2] <= rl[2]) { o <- fit(p0, ll1, gr1, c(-Inf, rl[1] + (rl[1] == 0) * 1e-9, 0), c(Inf, rl[2] - (rl[2] == 0) * 1e-9, Inf), g, c(sc, 1, sc)); if (!is.null(o) && (is.null(b1r) || o$value < b1r$value)) b1r <- o } }
    for (s in seq_len(nrow(st2))) { o <- fit(unlist(st2[s, ]), ll2, NULL, c(-Inf, rl[1], 0, -Inf), c(Inf, rl[2], Inf, Inf), g, c(sc, 1, sc, 1)); if (!is.null(o) && (is.null(b2) || o$value < b2$value)) b2 <- o }
    # the package's own optimum is also a candidate (so the multi-start result can never be worse than the package's)
    if (cc$loglik1[i] < b1$value) b1 <- list(value = cc$loglik1[i], par = c(cc$TE.slope[i], cc$rho.slope[i], cc$tau.slope[i]))
    if (cc$loglik2[i] < b2$value) b2$value <- cc$loglik2[i]
    out <- rbind(out, data.frame(i = i, publprob = cc$publprob[i], TE.pkg = cc$TE.slope[i], TE.ms = b1$par[1], rho.pkg = cc$rho.slope[i], rho.ms = b1$par[2], tau.pkg = cc$tau.slope[i], tau.ms = b1$par[3],
      nll1.pkg = cc$loglik1[i], nll1.ms = b1$value, nll2.pkg = cc$loglik2[i], nll2.ms = b2$value, nll1r.ms = b1r$value,
      p.pkg = cc$pval.rsb[i], p.ms = 1 - pchisq(2 * (b1$value - b2$value), 1), p.nested = 1 - pchisq(2 * (b1r$value - b2$value), 1))) }
  out }
adjpick <- function(TE, p, sign.rsb = 0.1) { s <- p <= sign.rsb; d <- seq_along(p) - cumsum(s); if (all(d == 0)) NA else if (any(d == 0)) TE[which(d > 0)[1]] else TE[1] }
data(Fleiss1993bin, package = "meta"); data(Crowther2003, package = "metasens")
mF <- metabin(d.asp, n.asp, d.plac, n.plac, data = Fleiss1993bin, sm = "OR", method = "Inverse")
mC <- metabin(pvh.e, n.e, pvh.c, n.c, data = Crowther2003, sm = "OR", method = "Inverse")
cat("\n== Fleiss1993bin (the example in ?copas), log OR\n"); cF <- copas(mF); rF <- recopas(cF); print(round(rF, 4))
cat("ML random-effects fit by meta (method.tau='ML'): TE", metagen(mF$TE, mF$seTE, method.tau = "ML")$TE.random, "tau", metagen(mF$TE, mF$seTE, method.tau = "ML")$tau, "\n")
cat("TE.adjust copas():", cF$TE.adjust, " using the multi-start optima:", adjpick(rF$TE.ms, rF$p.ms), "\n")
cat("\n== Crowther2003, log OR\n"); cC <- copas(mC); rC <- recopas(cC); print(round(rC, 4))
cat("\n== simulated data sets\n")
set.seed(4711)
gen <- function(k, mu, tau, g0, g1, rho) { y <- s <- numeric(0)
  while (length(y) < k) { si <- runif(1, 0.1, 0.6); e <- rnorm(1); d <- rho * e + sqrt(1 - rho^2) * rnorm(1); yi <- mu + tau * rnorm(1) + si * e
    if (is.na(g0) || g0 + g1 / si + d > 0) { y <- c(y, yi); s <- c(s, si) } }
  list(y = y, s = s) }
t0 <- Sys.time(); S <- NULL; nd <- 120
for (r in 1:nd) { sel <- r %% 2 == 0; k <- c(8, 15)[1 + (r %% 4 >= 2)]; tau <- c(0, 0.1, 0.3)[1 + r %% 3]
  d <- if (sel) gen(k, 0.3, tau, -1, 0.3, 0.8) else gen(k, 0.3, tau, NA, NA, 0)
  m <- try(metagen(d$y, d$s, method.tau.ci = ""), silent = TRUE); if (inherits(m, "try-error")) next
  cc <- try(copas(m), silent = TRUE); if (inherits(cc, "try-error")) { cat("copas error rep", r, ":", conditionMessage(attr(cc, "condition")), "\n"); next }
  rr <- recopas(cc); if (is.null(rr)) next
  worse <- rr$nll1.pkg - rr$nll1.ms; a.pkg <- cc$TE.adjust; a.ms <- adjpick(rr$TE.ms, rr$p.ms); a.ms2 <- adjpick(rr$TE.ms, rr$p.pkg)
  outside <- if (cc$left) rr$rho.pkg < 0 else rr$rho.pkg > 0
  S <- rbind(S, data.frame(rep = r, sel = sel, k = k, tau = tau, tauhat = m$tau, npts = nrow(rr), n.nonglobal = sum(worse > 0.01), max.nll.gap = max(worse), max.dTE.inSE = max(abs(rr$TE.pkg - rr$TE.ms)) / m$seTE.random,
     nonglobal.pt1 = worse[1] > 0.01, dTE.pt1 = rr$TE.pkg[1] - rr$TE.ms[1], n.nll2.worse = sum(rr$nll2.pkg - rr$nll2.ms > 0.01), max.dp = max(abs(rr$p.pkg - rr$p.ms)), n.negLR = sum(rr$nll1.pkg < rr$nll2.pkg - 1e-6), n.rho.outside = sum(outside), max.dp.nested = max(abs(rr$p.pkg - rr$p.nested)),
     TEadj.pkg = a.pkg, TEadj.ms = a.ms, TEadj.ms.pkgp = a.ms2, seRan = m$seTE.random, n.SEdup = sum(diff(cc$seTE.slope) == 0, na.rm = TRUE)))
  if (as.numeric(difftime(Sys.time(), t0, units = "mins")) > 22) { cat("time limit reached at rep", r, "\n"); break } }
print(S, digits = 3)
cat("\nSummary over", nrow(S), "simulated data sets (", sum(S$npts), "slope points )\n")
cat("data sets with at least one slope point where copas()'s likelihood is worse than the multi-start optimum by > 0.01:", sum(S$n.nonglobal > 0), "\n")
cat("slope points not at the optimum:", sum(S$n.nonglobal), "of", sum(S$npts), "; no-selection point (publprob = 1) not at the ML optimum:", sum(S$nonglobal.pt1), "data sets\n")
cat("largest difference of TE at a slope point, in units of the random-effects SE: quantiles\n"); print(quantile(S$max.dTE.inSE, c(.5, .75, .9, .95, 1)))
cat("with-beta model (no gradient) worse than multi-start by > 0.01 at >= 1 point:", sum(S$n.nll2.worse > 0), "data sets; max |p.rsb(pkg) - p.rsb(multi-start)| quantiles:\n"); print(quantile(S$max.dp, c(.5, .75, .9, .95, 1)))
cat("data sets with a negative LR statistic (model without beta fits better than the model with beta; p.rsb set to 1):", sum(S$n.negLR > 0), "\n")
cat("data sets where copas()'s fitted rho lies outside the half-range used for the with-beta model at >= 1 point:", sum(S$n.rho.outside > 0), "; max |p.rsb(pkg) - p.rsb(nested, same rho range)| quantiles:\n"); print(quantile(S$max.dp.nested, c(.5, .75, .9, .95, 1)))
same <- function(a, b) (is.na(a) & is.na(b)) | (!is.na(a) & !is.na(b) & abs(a - b) < 1e-3)
cat("TE.adjust differs (> 0.001 or NA status) between copas() and the multi-start optima:", sum(!same(S$TEadj.pkg, S$TEadj.ms)), "of", nrow(S), "data sets; NA status differs in", sum(is.na(S$TEadj.pkg) != is.na(S$TEadj.ms)), "\n")
d <- abs(S$TEadj.pkg - S$TEadj.ms) / S$seRan; cat("|difference| in random-effects SE units where both exist: quantiles\n"); print(quantile(d, c(.5, .75, .9, .95, 1), na.rm = TRUE))
cat("data sets with at least one seTE.slope identical to its predecessor (reused SE):", sum(S$n.SEdup > 0), "\n")
cat("by estimated tau = 0 at the start (tauhat == 0):\n"); print(aggregate(cbind(nonglobal = n.nonglobal > 0, pt1 = nonglobal.pt1) ~ I(tauhat == 0), data = S, FUN = mean))
