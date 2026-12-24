## metasens 1.5-3 evidence register (lane rm): one script, prints observed vs expected per register No.
## Self-contained; needs meta + metasens only. Runs in about 5 minutes on native R.
suppressMessages({library(meta); library(metasens)}); options(warn = -1, width = 200)
cat(R.version.string, "| meta", as.character(packageVersion("meta")), "| metasens", as.character(packageVersion("metasens")), "| metafor", as.character(packageVersion("metafor")), "\n")
r <- function(expr) tryCatch(expr, error = function(e) cat("ERROR:", conditionMessage(e), "\n"))
hd <- function(no, txt) cat("\n==================== No ", no, ": ", txt, "\n", sep = "")
data(Fleiss1993bin, package = "meta"); d <- Fleiss1993bin; data(Crowther2003, package = "metasens")
mF <- metabin(d.asp, n.asp, d.plac, n.plac, data = d, sm = "OR", method = "Inverse")
mC <- metabin(pvh.e, n.e, pvh.c, n.c, data = Crowther2003, sm = "OR", method = "Inverse")
ex <- c(2, 7)
mE <- metabin(d.asp, n.asp, d.plac, n.plac, data = d, sm = "OR", method = "Inverse", exclude = seq_len(nrow(d)) %in% ex)   # 2 studies excluded
mD <- metabin(d.asp, n.asp, d.plac, n.plac, data = d[-ex, ], sm = "OR", method = "Inverse")                                  # same 2 rows deleted
d2 <- data.frame(TE = c(mD$TE, NA, 0.3), seTE = c(mD$seTE, 0.2, NA))   # 5 complete rows + one row with TE missing + one row with seTE missing
mN <- metagen(TE, seTE, data = d2); mK <- metagen(TE, seTE, data = d2[1:5, ])
cat("meta itself: excluded-object k =", mE$k, "TE.random =", mE$TE.random, "| deleted-rows object k =", mD$k, "TE.random =", mD$TE.random, " (identical, as they should be)\n")
hc <- function(c) c(TE.adjust = c$TE.adjust, seTE.adjust = c$seTE.adjust, N.unpubl.adj = c$N.unpubl.adj, pval.rsb.adj = c$pval.rsb.adj, gamma0.lo = c$gamma0.range[1], gamma1.hi = c$gamma1.range[2], n.TE = length(c$TE), n.studlab = length(c$studlab))

hd(1, "copas(): studies excluded with exclude= are still used")
cE <- copas(mE); cD <- copas(mD); print(rbind(observed.excluded = hc(cE), expected.rows.deleted = hc(cD)))

hd(2, "limitmeta(): excluded studies and rows with missing TE/seTE enter the radial regressions")
fl <- function(m, ma = "beta0") { l <- limitmeta(m, method.adjust = ma); c(TE.adjust = l$TE.adjust, seTE.adjust = l$seTE.adjust, alpha.r = unname(l$alpha.r), beta.r = unname(l$beta.r), Q.small = l$Q.small, Q.resid = l$Q.resid, G2 = l$G.squared) }
print(rbind(observed.excluded = fl(mE), expected.rows.deleted = fl(mD), observed.NA.rows = fl(mN), expected.NA.rows.deleted = fl(mK)))
for (ma in c("betalim", "mulim")) { cat(ma, ":\n"); print(rbind(observed.excluded = fl(mE, ma)[1:2], expected.rows.deleted = fl(mD, ma)[1:2])) }
cat("the spurious (0,0) points: w.random of the excluded-object =", round(mE$w.random, 3), "\n  x = 1/seTE.tau =", round(sqrt(mE$w.random), 3), " y = TE/seTE.tau =", round(mE$TE * sqrt(mE$w.random), 3), "\n")
cat("  var(sqrt(w.random)) used for the SE: with zeros", var(sqrt(mE$w.random)), " without", var(sqrt(mD$w.random)), "; k used =", mE$k, "\n")

hd(3, "lfkindex(): excluded studies used; rows with missing TE or seTE are not dropped correctly")
print(rbind(observed.excluded = unlist(lfkindex(mE)[1:2]), expected.rows.deleted = unlist(lfkindex(mD)[1:2]), observed.NA.rows = unlist(lfkindex(mN)[1:2]), expected.NA.rows.deleted = unlist(lfkindex(mK)[1:2])))
cat("vector input, one TE missing: observed", lfkindex(c(.1, NA, .3, .5, .8), c(.1, .2, .05, .2, .4))$lfkindex, " expected (row deleted)", lfkindex(c(.1, .3, .5, .8), c(.1, .05, .2, .4))$lfkindex, "\n")
cat("vector input, one seTE missing: observed", lfkindex(c(.1, .9, .3, .5, .8), c(.1, NA, .05, .2, .4))$lfkindex, " expected (row deleted)", lfkindex(c(.1, .3, .5, .8), c(.1, .05, .2, .4))$lfkindex, "\n")

hd(4, "orbbound(): excluded studies and rows with missing TE used in the bias bound")
print(rbind(observed.excluded = orbbound(mE, k.suspect = 1:3)$maxbias, expected.rows.deleted = orbbound(mD, k.suspect = 1:3)$maxbias))
print(rbind(observed.NA.rows = orbbound(mN, left = FALSE)$maxbias, expected.NA.rows.deleted = orbbound(mK, left = FALSE)$maxbias))

hd(5, "copas(): fitted points are not maxima of the package's own likelihood (start values / L-BFGS-B)")
ll1 <- metasens:::copas.loglik.without.beta; gr1 <- metasens:::copas.gradient.without.beta; ll2 <- metasens:::copas.loglik.with.beta
recopas <- function(cc) {   # multi-start re-maximisation at the (gamma0, gamma1) points copas() used; nll = minus log-likelihood of R/copas-internal.R
  TE <- cc$TE; se <- cc$seTE; b <- cc$rho.bound; n <- length(cc$TE.slope)
  g0 <- c(10, cc$x.slope * diff(range(cc$gamma0)) + min(cc$gamma0)); g1 <- c(0, cc$y.slope * diff(range(cc$gamma1)) + min(cc$gamma1))
  if (length(g0) != n || max(abs(pnorm(g0 + g1 / max(se)) - cc$publprob)) > 1e-8) return(NULL)
  rl <- if (cc$left) c(0, b) else c(-b, 0); sc <- max(abs(cc$TE.random), sd(TE), median(se))
  mus <- cc$TE.random + c(0, -2, 2) * cc$seTE.random; taus <- c(cc$tau, 0.01 * sc, cc$tau * 2 + 0.1 * sc)
  st <- expand.grid(mu = mus, rho = c(-.95, -.5, -.1, .1, .5, .95) * b, tau = taus); st2 <- expand.grid(mu = mus[1], rho = c(0.05, 0.5, 0.95) * (rl[1] + rl[2]), tau = taus, beta = c(0, -1, 1))
  fit <- function(p0, fn, gr, lo, up, g, ps) { o <- try(optim(p0, fn, gr, lower = lo, upper = up, gamma = g, TE = TE, seTE = se, method = "L-BFGS-B", control = list(parscale = ps, factr = 1e3, maxit = 1000, ndeps = rep(1e-6, length(p0)))), silent = TRUE)
    if (inherits(o, "try-error") || !is.finite(o$value)) NULL else o }
  out <- NULL
  for (i in seq_len(n)) { g <- c(g0[i], g1[i]); b1 <- b1r <- b2 <- NULL
    for (s in seq_len(nrow(st))) { p0 <- unlist(st[s, ]); o <- fit(p0, ll1, gr1, c(-Inf, -b, 0), c(Inf, b, Inf), g, c(sc, 1, sc)); if (!is.null(o) && (is.null(b1) || o$value < b1$value)) b1 <- o
      if (p0[2] >= rl[1] && p0[2] <= rl[2]) { o <- fit(p0, ll1, gr1, c(-Inf, rl[1] + (rl[1] == 0) * 1e-9, 0), c(Inf, rl[2] - (rl[2] == 0) * 1e-9, Inf), g, c(sc, 1, sc)); if (!is.null(o) && (is.null(b1r) || o$value < b1r$value)) b1r <- o } }
    for (s in seq_len(nrow(st2))) { o <- fit(unlist(st2[s, ]), ll2, NULL, c(-Inf, rl[1], 0, -Inf), c(Inf, rl[2], Inf, Inf), g, c(sc, 1, sc, 1)); if (!is.null(o) && (is.null(b2) || o$value < b2$value)) b2 <- o }
    if (cc$loglik1[i] < b1$value) b1 <- list(value = cc$loglik1[i], par = c(cc$TE.slope[i], cc$rho.slope[i], cc$tau.slope[i]))
    if (cc$loglik2[i] < b2$value) b2$value <- cc$loglik2[i]
    out <- rbind(out, data.frame(publprob = cc$publprob[i], TE.copas = cc$TE.slope[i], TE.best = b1$par[1], rho.copas = cc$rho.slope[i], rho.best = b1$par[2], tau.copas = cc$tau.slope[i], tau.best = b1$par[3],
      nll.copas = cc$loglik1[i], nll.best = b1$value, nll.beta.copas = cc$loglik2[i], nll.beta.best = b2$value, p.rsb.copas = cc$pval.rsb[i], p.rsb.best = 1 - pchisq(2 * (b1$value - b2$value), 1), p.rsb.nested = 1 - pchisq(2 * (b1r$value - b2$value), 1))) }
  out }
adjpick <- function(TE, p, sign.rsb = 0.1) { s <- p <= sign.rsb; dd <- seq_along(p) - cumsum(s); if (all(dd == 0)) NA else if (any(dd == 0)) TE[which(dd > 0)[1]] else TE[1] }   # rule of R/copas.R:881-909
cF <- copas(mF); rF <- recopas(cF); cat("Fleiss1993bin, the example of ?copas (log OR). nll = minus log-likelihood, smaller is better:\n"); print(round(rF, 4))
mML <- metagen(mF$TE, mF$seTE, method.tau = "ML")
cat("no-selection point (publprob = 1; documented as the usual random effects model): copas() TE =", cF$TE.slope[1], "tau =", cF$tau.slope[1], "nll =", cF$loglik1[1],
    "\n   expected = ML random-effects fit: meta(method.tau='ML') TE =", mML$TE.random, "tau =", mML$tau, "nll =", ll1(c(mML$TE.random, 0.5, mML$tau), gamma = c(10, 0), TE = mF$TE, seTE = mF$seTE), "\n")
cat("TE.adjust reported by copas():", cF$TE.adjust, "(OR", exp(cF$TE.adjust), ") ; with the likelihood maxima and the same selection rule:", adjpick(rF$TE.best, rF$p.rsb.best), "(OR", exp(adjpick(rF$TE.best, rF$p.rsb.best)), ")\n")
cat("same study data, different tau^2 estimator in the meta object (used only as optim start value):\n")
for (mt in c("REML", "DL", "PM", "ML")) { m <- metagen(mF$TE, mF$seTE, method.tau = mt); cc <- copas(m); cat("  method.tau =", mt, ": tau in x", round(m$tau, 4), "| copas TE.adjust", cc$TE.adjust, "| no-selection point TE", cc$TE.slope[1], "tau", cc$tau.slope[1], "nll", cc$loglik1[1], "\n") }
cat("  expected: identical TE.adjust (the Copas likelihood does not involve the estimator used by meta)\n")
cC <- copas(mC); rC <- recopas(cC); cat("Crowther2003 (log OR):\n"); print(round(rC, 4))
cat("8 simulated data sets (4 without selection, 4 with Copas selection gamma0=-1, gamma1=0.3, rho=0.8; k=10, tau=0.2):\n")
gen <- function(k, mu, tau, g0, g1, rho) { y <- s <- numeric(0)
  while (length(y) < k) { si <- runif(1, 0.1, 0.6); e <- rnorm(1); dl <- rho * e + sqrt(1 - rho^2) * rnorm(1); yi <- mu + tau * rnorm(1) + si * e
    if (is.na(g0) || g0 + g1 / si + dl > 0) { y <- c(y, yi); s <- c(s, si) } }
  list(y = y, s = s) }
set.seed(99); S5 <- NULL
for (i in 1:8) { dd <- if (i <= 4) gen(10, .3, .2, NA, NA, 0) else gen(10, .3, .2, -1, .3, .8); m <- try(metagen(dd$y, dd$s, method.tau = "DL"), silent = TRUE); if (inherits(m, "try-error")) next
  cc <- try(copas(m), silent = TRUE); if (inherits(cc, "try-error")) next; rr <- recopas(cc); if (is.null(rr)) next
  S5 <- rbind(S5, data.frame(data = i, slope.points = nrow(rr), points.not.at.max = sum(rr$nll.copas - rr$nll.best > 0.01), max.nll.gap = max(rr$nll.copas - rr$nll.best), max.TE.diff.in.RE.SE = max(abs(rr$TE.copas - rr$TE.best)) / m$seTE.random,
     max.p.rsb.diff = max(abs(rr$p.rsb.copas - rr$p.rsb.best)), TE.adjust.copas = cc$TE.adjust, TE.adjust.best = adjpick(rr$TE.best, rr$p.rsb.best), n.SE.reused = sum(diff(cc$seTE.slope) == 0, na.rm = TRUE), n.rho.at.bound = sum(abs(cc$rho.slope) > 0.9998))) }
print(S5, digits = 3); cat("expected: points.not.at.max = 0 everywhere, TE.adjust.copas = TE.adjust.best\n")

hd(6, "copas(): standard error silently copied from the previous slope point when the Hessian fails")
y6 <- c(0.62, 0.48, 0.15, 0.71, 0.33, 0.25, 0.9, 0.12, 0.55, 0.05); s6 <- c(.3, .25, .1, .35, .2, .15, .45, .08, .28, .06)
c6 <- copas(metagen(y6, s6, method.tau = "DL")); print(round(cbind(publprob = c6$publprob, TE.slope = c6$TE.slope, seTE.slope = c6$seTE.slope, lower = c6$lower.slope, upper = c6$upper.slope, rho.slope = c6$rho.slope, tau.slope = c6$tau.slope), 5))
cat("observed: identical seTE.slope at consecutive points with different TE, rho, tau (count =", sum(diff(c6$seTE.slope) == 0), "); expected: each point's own SE or NA. (see also column n.SE.reused under No 5)\n")
k3 <- copas(metagen(c(.2, .5, .9), c(.1, .2, .4))); cat("k = 3 example: seTE.slope =", round(k3$seTE.slope, 4), "\n")

hd(7, "copas(): results depend on the unit of the effect (TE*c, seTE*c); DL tau so that the meta object itself is exactly equivariant")
h7 <- function(c, s) c(TE.adjust = c$TE.adjust / s, seTE.adjust = c$seTE.adjust / s, N.unpubl.adj = c$N.unpubl.adj, pval.rsb.adj = c$pval.rsb.adj, n.points = length(c$TE.slope), TE.pt2 = c$TE.slope[2] / s, se.pt2 = c$seTE.slope[2] / s, p.rsb.pt2 = c$pval.rsb[2], p.rsb.min = min(c$pval.rsb), p.rsb.max = max(c$pval.rsb), gamma1.hi = c$gamma1.range[2] / s, slope = c$slope)
for (nm in c("Fleiss1993bin", "Crowther2003")) { m <- if (nm == "Fleiss1993bin") mF else mC; out <- NULL
  for (s in c(1e-2, 0.1, 1, 10, 100)) { mm <- metagen(m$TE * s, m$seTE * s, method.tau = "DL"); cc <- tryCatch(copas(mm), error = function(e) NULL); if (is.null(cc)) { cat("c =", s, "ERROR\n"); next }; out <- rbind(out, c(c = s, tau.DL = mm$tau / s, h7(cc, s))) }
  cat(nm, "(all columns rescaled to the original unit; expected: identical rows)\n"); print(signif(out, 5)) }
mRD <- metabin(d.asp, n.asp, d.plac, n.plac, data = d, sm = "RD", method = "Inverse", method.tau = "DL"); c7a <- copas(mRD); c7b <- copas(metagen(mRD$TE * 100, mRD$seTE * 100, method.tau = "DL"))
cat("Fleiss risk differences as proportions vs as percentage points: p.rsb along the slope\n"); print(round(rbind(publprob.prop = c7a$publprob, p.rsb.prop = c7a$pval.rsb), 4)); print(round(rbind(publprob.pct = c7b$publprob, p.rsb.pct = c7b$pval.rsb), 4))

hd(8, "copas(): residual-selection-bias test compares a model with rho in [-b, b] against a model with rho in a half range")
cat("see columns p.rsb.copas / p.rsb.best / p.rsb.nested under No 5 (p.rsb.nested restricts both models to the same rho half-range).\n")
cat("Fleiss: points where the unrestricted optimum has rho of the other sign:", sum(sign(rF$rho.best) != sign(-1 + 2 * cF$left) & abs(rF$rho.best) > 1e-6), "; there p.rsb.best vs p.rsb.nested:\n"); print(round(rF[sign(rF$rho.best) != sign(-1 + 2 * cF$left), c("publprob", "rho.best", "p.rsb.best", "p.rsb.nested")], 4))

hd(9, "copas(): nearly equal standard errors")
TE9 <- c(.31, .12, .45, .26, .05, .38, .22, .51)
cat("SE ratio 1.025: "); r({cc <- copas(metagen(TE9, c(.200, .202, .204, .201, .203, .205, .2015, .2035))); cat("ran\n")})
cat("equal SEs: "); r({cc <- copas(metagen(TE9, rep(.2, 8))); cat("ran\n")})
s9 <- sqrt(4 / c(50, 52, 48, 51, 49, 50, 53, 47)); c9 <- copas(metagen(TE9, s9)); cat("SE ratio", max(s9) / min(s9), "(SMD-type SEs, n per arm 47-53): default gamma0.range", c9$gamma0.range, "gamma1.range", c9$gamma1.range,
  "\n   range of TE.contour:", range(c9$TE.contour), " (TE.random =", c9$TE.random, ")\n   publprob along slope:", signif(c9$publprob, 3), "\n   N.unpubl:", signif(c9$N.unpubl, 3), "\n   TE.slope:", round(c9$TE.slope, 3), "\n")

hd(10, "copas(): optim() wrapped in silent try(); result of the previous call reused (R/copas.R:586-596, 747-763, 826-842)")
cat("run evidence is the first-cell failure under No 9 ('object junk0 not found' = the try() swallowed the optim error and no previous result existed).\n")
gridfail <- function(m, cc) { b <- cc$rho.bound; rho0 <- if (cc$left) b / 2 else -b / 2; nf <- 0
  for (i in seq_along(cc$gamma0)) for (j in seq_along(cc$gamma1)) { o <- try(optim(c(m$TE.random, rho0, m$tau), fn = ll1, gr = gr1, lower = c(-Inf, -b, 0), upper = c(Inf, b, Inf), gamma = c(cc$gamma0[i], cc$gamma1[j]), TE = cc$TE, seTE = cc$seTE, method = "L-BFGS-B"), silent = TRUE); nf <- nf + inherits(o, "try-error") }
  nf }
cat("failed optim calls when the 20x20 grid loop is replayed outside copas(): Fleiss", gridfail(mF, cF), ", Crowther", gridfail(mC, cC), ", SMD-type example", gridfail(metagen(TE9, s9), c9), " (no natural input with a failure after the first cell was found)\n")

hd(11, "copas(): rho.bound range check is dead code (R/copas.R:421)")
for (rb in list(5, -0.5, 0)) { cat("rho.bound =", rb, ": "); r({cc <- copas(mF, rho.bound = rb); cat("accepted, TE.adjust", cc$TE.adjust, "\n")}) }
cat("expected: 'no valid value for rho.bound' for all three\n")

hd(12, "copas(): arguments title, complab, outclab have no effect")
m12 <- metabin(d.asp, n.asp, d.plac, n.plac, data = d, sm = "OR", method = "Inverse", title = "OLD", complab = "OLDC", outclab = "OLDO")
c12 <- copas(m12, title = "NEW", complab = "NEWC", outclab = "NEWO"); cat("observed:", c12$title, c12$complab, c12$outclab, " expected: NEW NEWC NEWO ; limitmeta for comparison:", limitmeta(m12, title = "NEW")$title, "\n")
c12b <- copas(mF, title = "NEW"); cat("object without a title (meta default): observed '", c12b$title, "' expected 'NEW'\n", sep = "")

hd(13, "copas(): studlab not filtered when rows with missing values are dropped")
cN <- copas(mN); cat("length(TE) =", length(cN$TE), " length(studlab) =", length(cN$studlab), " (expected equal)\n")

hd(14, "print.copas(): backtransf ignored for measures other than ratios")
mz <- metacor(c(.3, .5, .4, .2, .6, .1, .35), c(50, 60, 70, 40, 20, 150, 90)); cz <- copas(mz); o1 <- capture.output(print(cz, backtransf = TRUE)); o2 <- capture.output(print(cz, backtransf = FALSE))
cat("identical print for backtransf TRUE and FALSE (sm = ZCOR):", identical(o1, o2), "\n"); cat(o1[1:4], sep = "\n"); cat("meta prints the same pooled value as COR =", tanh(mz$TE.random), "; copas prints Fisher z =", mz$TE.random, "\n")

hd(15, "lfkindex(): tied effect sizes make the index depend on row order")
TEt <- c(.1, .3, .3, .3, .5, .8); set <- c(.1, .05, .3, .15, .2, .4)
for (o in list(1:6, c(1, 3, 2, 4, 5, 6), c(1, 4, 3, 2, 5, 6), 6:1)) { l <- lfkindex(TEt[o], set[o]); cat("row order", o, ": LFK =", l$lfkindex, "(", l$interpretation, ")\n") }
cat("expected: one value for the same data\n")
own.lfk <- function(TE, se) { o <- order(TE); TE <- TE[o]; v <- se[o]^2; N <- 100 * max(v) / v; mid <- cumsum(N) - N / 2; z <- qnorm((mid - .5) / sum(N)); j <- which.min(abs(z)); dd <- TE - TE[j]; 5 / (2 * length(TE)) * sum(z + (max(z) - min(z)) / (max(dd) - min(dd)) * dd) }
cat("(without ties the index agrees with an independent implementation of the same algorithm: Fleiss", lfkindex(mF)$lfkindex, "vs", own.lfk(mF$TE, mF$seTE), ")\n")

hd("16-17", "limitmeta(): CI coverage under the model in ?limitmeta, y_i = beta + sqrt(s_i^2 + tau^2) * (alpha + eps_i), target beta + tau*alpha; short run, 300 replicates per row")
simlim <- function(al, k, tau2, nrep, tmax.min, seed) { set.seed(seed); tau <- sqrt(tau2); beta <- 0.3; target <- beta + tau * al; z <- qnorm(.975)
  cv <- matrix(NA, nrep, 4, dimnames = list(NULL, c("beta0", "betalim", "mulim", "RE"))); est <- cv; tauhat <- rep(NA_real_, nrep); nf <- nl <- 0; chk <- 0; t0 <- Sys.time(); done <- 0
  for (i in 1:nrep) { if (as.numeric(difftime(Sys.time(), t0, units = "mins")) > tmax.min) break
    s <- runif(k, .1, .5); y <- beta + sqrt(s^2 + tau2) * (al + rnorm(k)); done <- i
    m <- try(metagen(y, s, method.tau.ci = ""), silent = TRUE); if (inherits(m, "try-error")) { nf <- nf + 1; next }
    l <- try(limitmeta(m), silent = TRUE); if (inherits(l, "try-error")) { nl <- nl + 1; next }
    tauhat[i] <- m$tau; x <- 1 / s; yl <- l$TE.limit / s
    bl <- unname(coef(lm(yl ~ x))[2]); sbl <- 1 / sd(x) / sqrt(k - 1); ml <- sum(l$TE.limit * x^2) / sum(x^2); sml <- 1 / sqrt(sum(x^2))
    if (i <= 5) { a <- limitmeta(m, method.adjust = "betalim"); b <- limitmeta(m, method.adjust = "mulim"); chk <- max(chk, abs(a$TE.adjust - bl), abs(a$seTE.adjust - sbl), abs(b$TE.adjust - ml), abs(b$seTE.adjust - sml)) }
    est[i, ] <- c(l$TE.adjust, bl, ml, m$TE.random)
    cv[i, ] <- c(l$lower.adjust <= target && target <= l$upper.adjust, abs(bl - target) <= z * sbl, abs(ml - target) <= z * sml, m$lower.random <= target && target <= m$upper.random) }
  n <- sum(!is.na(cv[, 1])); t0s <- which(tauhat == 0); tp <- which(tauhat > 0)
  data.frame(alpha = al, k = k, tau2 = tau2, target = target, reps = n, cov.beta0 = mean(cv[, 1], na.rm = TRUE), cov.betalim = mean(cv[, 2], na.rm = TRUE), cov.mulim = mean(cv[, 3], na.rm = TRUE), cov.unadj.RE = mean(cv[, 4], na.rm = TRUE),
    mcse.beta0 = sqrt(mean(cv[, 1], na.rm = TRUE) * (1 - mean(cv[, 1], na.rm = TRUE)) / n), bias.beta0 = mean(est[, 1], na.rm = TRUE) - target, bias.betalim = mean(est[, 2], na.rm = TRUE) - target, bias.mulim = mean(est[, 3], na.rm = TRUE) - target,
    share.tauhat0 = length(t0s) / n, cov.beta0.tauhat0 = if (length(t0s)) mean(cv[t0s, 1]) else NA, cov.beta0.tauhat.pos = if (length(tp)) mean(cv[tp, 1]) else NA,
    metagen.fail = nf, limitmeta.fail = nl, formula.check.maxdiff = chk, minutes = round(as.numeric(difftime(Sys.time(), t0, units = "mins")), 1)) }
R16 <- rbind(simlim(0, 10, 0.05, 300, 3, 31), simlim(1, 10, 0.05, 300, 3, 32)); print(R16, digits = 3)
cat("expected coverage 0.95 (Monte-Carlo SE about 0.013 here). betalim and mulim CIs are the package's formulas applied to limitmeta()$TE.limit (formula.check.maxdiff = difference to limitmeta(method.adjust=) on the first 5 replicates).\nFull runs with 1000 replicates per scenario: rm_limcov3_a/b/c.\n")
lb <- limitmeta(mF, method.adjust = "betalim"); lm0 <- limitmeta(mF, method.adjust = "mulim"); l0 <- limitmeta(mF)
cat("Fleiss: SE beta0", l0$seTE.adjust, "| SE betalim", lb$seTE.adjust, "= 1/sd(1/seTE)/sqrt(k-1) =", 1 / sd(1 / mF$seTE) / sqrt(mF$k - 1), "| SE mulim", lm0$seTE.adjust, "= common-effect SE of the original data", mF$seTE.common, "| random-effects SE", mF$seTE.random, "\n")
mt0 <- metagen(c(.21, .2, .25, .19, .5, .6), c(.1, .12, .2, .15, .3, .4)); cat("tau = 0 example: the three methods give the same estimate", sapply(c("beta0", "betalim", "mulim"), function(a) limitmeta(mt0, method.adjust = a)$TE.adjust), "with SEs", sapply(c("beta0", "betalim", "mulim"), function(a) limitmeta(mt0, method.adjust = a)$seTE.adjust), "\n")

hd(18, "limitmeta(): giving level.ma replaces a Hartung-Knapp interval of the unadjusted estimate by a normal one")
mh <- metagen(mF$TE, mF$seTE, method.random.ci = "HK"); l18a <- limitmeta(mh); l18b <- limitmeta(mh, level.ma = 0.95)
cat("meta (HK):", mh$lower.random, mh$upper.random, "| limitmeta(x):", l18a$lower.random, l18a$upper.random, "| limitmeta(x, level.ma = 0.95) observed:", l18b$lower.random, l18b$upper.random, " expected: unchanged\n")
r({c18 <- copas(mh, level.ma = 0.9); u <- update(mh, level.ma = 0.9); cat("(copas handles this correctly: 90% HK", c18$lower.random, c18$upper.random, "vs meta", u$lower.random, u$upper.random, ")\n")})

hd(19, "limitmeta(): equal standard errors, k = 2")
cat("equal SEs: "); r({l <- limitmeta(metagen(c(.2, .5, .1, .4, .3), rep(.2, 5))); cat("TE.adjust", l$TE.adjust, "\n")})
cat("k = 2: "); r({l <- limitmeta(metagen(c(.2, .9), c(.1, .4))); cat("TE.adjust", l$TE.adjust, "SE", l$seTE.adjust, "CI", l$lower.adjust, l$upper.adjust, "Q.resid", l$Q.resid, "G2", l$G.squared, " (regression through 2 points; no warning)\n")})
cat("copas k = 2: "); r({cc <- copas(metagen(c(.2, .9), c(.1, .4))); cat("ran\n")})
cat("lfkindex k = 1: "); r(print(lfkindex(.3, .1)$lfkindex))

hd(30, "limitmeta(): stops when the REML fit of its internal metagen() on the shrunken data does not converge (tau of that fit is never used)")
for (s in c(1, 10, 100, 1000)) { cat("Fleiss log OR x", s, "(DL tau in the meta object): "); r({l <- limitmeta(metagen(mF$TE * s, mF$seTE * s, method.tau = "DL")); cat("ran, TE.adjust/c =", l$TE.adjust / s, "\n")}) }
cat("expected: TE.adjust/c =", limitmeta(metagen(mF$TE, mF$seTE, method.tau = "DL"))$TE.adjust, "for every c; see also column limitmeta.fail under No 16-17\n")
set.seed(30); nerr <- 0; ntry <- 0; first <- NULL; t30 <- Sys.time()
while (ntry < 150 && as.numeric(difftime(Sys.time(), t30, units = "mins")) < 2) { ntry <- ntry + 1; s30 <- round(runif(10, .1, .5), 3); y30 <- round(0.3 + sqrt(s30^2 + 0.05) * rnorm(10), 3); m30 <- metagen(y30, s30, method.tau = "DL")
  l30 <- try(limitmeta(m30), silent = TRUE); if (inherits(l30, "try-error")) { nerr <- nerr + 1; if (is.null(first)) first <- list(y = y30, s = s30, msg = conditionMessage(attr(l30, "condition"))) } }
cat("random data sets (k = 10, SE ~ U(0.1, 0.5), tau^2 = 0.05, no small-study effect; meta object fitted with DL):", nerr, "of", ntry, "limitmeta() calls stop with an error\n")
if (!is.null(first)) { cat("first failing data set: TE =", first$y, "\n   seTE =", first$s, "\n   message:", first$msg, "\n")
  mm <- metagen(first$y, first$s, method.tau = "DL"); TEl <- (function(m) { st <- sqrt(1 / m$w.random); f <- lm(I(m$TE / st) ~ I(1 / st)); coef(f)[2] + sqrt(m$tau^2 / st^2) * (m$TE - coef(f)[2]) })(mm)
  cat("   the internal call is metagen(TE.limit, seTE) with the default REML estimator (R/limitmeta.R:207): "); r({metagen(TEl, first$s); cat("ran\n")}); cat("   same call with method.tau = 'DL': "); r({mx <- metagen(TEl, first$s, method.tau = "DL"); cat("ran; mu-lim =", mx$TE.common, "\n")}) }


hd(31, "copas() and orbbound(): meta object with subgroups")
msg <- metabin(d.asp, n.asp, d.plac, n.plac, data = d, sm = "OR", method = "Inverse", subgroup = rep(c("a", "b"), c(4, 3)))
cat("copas(x): "); r({cs <- copas(msg); cat("ran\n")}); cat("orbbound(x): "); r({os <- orbbound(msg); cat("ran\n")})
cat("with left = FALSE given: "); r({cs <- copas(msg, left = FALSE); cat("copas TE.adjust", cs$TE.adjust, "; orbbound", orbbound(msg, left = FALSE)$maxbias, "\n")})
cat("cause: metabias(x, method = 'linreg', k.min = 3)$estimate is"); r(print(metabias(msg, method = "linreg", k.min = 3)$estimate)); cat("limitmeta and lfkindex run on the same object:", limitmeta(msg)$TE.adjust, lfkindex(msg)$lfkindex, "\n")

hd(32, "print.limitmeta() / print.orbbound(): Freeman-Tukey proportions (sm = 'PFT') print NA")
mpf <- metaprop(c(10, 20, 30, 12, 25, 8), c(50, 60, 70, 40, 90, 30), sm = "PFT"); lpf <- limitmeta(mpf)
cat("values on the PFT scale: adjusted", lpf$TE.adjust, "unadjusted", lpf$TE.random, "; harmonic mean n", 1 / mean(1 / mpf$n), "\n"); print(lpf)
cat("meta::backtransf(c(a, b), 'PFT', n) with scalar n:", meta::backtransf(c(lpf$TE.adjust, lpf$TE.random), "PFT", 1 / mean(1 / mpf$n)), " one at a time:", meta::backtransf(lpf$TE.adjust, "PFT", 1 / mean(1 / mpf$n)), meta::backtransf(lpf$TE.random, "PFT", 1 / mean(1 / mpf$n)), "\n")
print(orbbound(mpf, left = FALSE), common = FALSE)

hd(20, "radialregression(): se.intercept (not used by any exported function)")
rr <- metasens:::radialregression(mF$TE, mF$seTE, mF$k); x <- 1 / mF$seTE; k <- mF$k
cat("observed se.intercept", rr$se.intercept, "= se.slope * mean(x^2); expected se.slope * sqrt(mean(x^2)) =", rr$se.slope * sqrt(mean(x^2)), "= known-variance formula sqrt(mean(x^2)/((k-1)var(x))) =", sqrt(mean(x^2) / ((k - 1) * var(x))), "\n")

hd(21, "print.limitmeta(): df.Q computed but k - 1 used (paste row 11)")
l21 <- limitmeta(mF); cat("x$df.Q =", l21$df.Q, " k - 1 =", l21$k - 1, " excluded-object: df.Q", limitmeta(mE)$df.Q, "k - 1", mE$k - 1, " -> same number, no effect on output\n")

hd(22, "print.orbbound(): the bias bound is back-transformed as if it were an effect")
mp <- metaprop(c(10, 20, 30, 12), c(50, 60, 70, 40), sm = "PLOGIT", method = "Inverse"); ob <- orbbound(mp, k.suspect = c(1, 2))
cat("maxbias on the logit scale:", ob$maxbias, "\n"); print(ob); cat("observed: maxbias column 0.5000 for 0 missing studies (= plogis(0)); expected 0 (or the difference of the back-transformed estimates:", plogis(ob$random$TE) - plogis(ob$random$TE[1]), ")\n")
mr <- metarate(c(10, 20, 30, 12), c(500, 600, 700, 400)); r({ob2 <- orbbound(mr, k.suspect = 1); cat("IRLN rates: printed maxbias for k.suspect = 0 is exp(0) = 1:\n"); print(ob2, common = FALSE)})

hd(23, "orbbound(): the bound computed with tau is also added to the common-effect estimate")
o23 <- orbbound(mF, k.suspect = 1); s <- mF$seTE; q <- mF$k / (mF$k + 1); bq <- dnorm(qnorm(q)) / q; sig <- sqrt(s^2 + mF$tau^2)
cat("observed bound used for both models:", o23$maxbias[2], "= formula with sigma_i^2 = s_i^2 + tau^2:", bq * sum(1 / sig) / sum(1 / sig^2), "\n   common-effect estimate + bound:", o23$common$TE[2], "\n   expected for the common-effect model (tau = 0):", bq * sum(1 / s) / sum(1 / s^2), "= orbbound(x, tau = 0):", orbbound(mF, k.suspect = 1, tau = 0)$maxbias[2], "\n")

hd(24, "forest.orbbound(): transformed values plotted under a back-transformed label")
m24 <- metagen(ob$random$TE, rep(ob$random$seTE, 3), sm = "proportion"); cat("forest.orbbound() builds metagen(TE, seTE, sm = 'proportion') (R/forest.orbbound.R:118-171); values it plots:", round(m24$TE, 3), "; CI", round(m24$lower, 3), round(m24$upper, 3), "; true proportions:", round(plogis(ob$random$TE), 3), "\n")
grDevices::pdf(NULL); r({forest(ob); cat("forest(orbbound) drew without error or warning\n")}); invisible(grDevices::dev.off())

hd(25, "metamiss(): vector IMOR.e / IMOR.c")
mb <- metabin(d.asp, n.asp, d.plac, n.plac, data = d, sm = "OR"); me <- rep(5, 7); mc <- rep(7, 7)
cat("IMOR.e = rep(2, 7): "); r({x <- metamiss(mb, me, mc, IMOR.e = rep(2, 7)); cat("ran, TE.random", x$TE.random, "\n")}); cat("expected = scalar IMOR.e = 2 result:", metamiss(mb, me, mc, IMOR.e = 2)$TE.random, "\n")

hd(26, "metamiss(): continuity correction (e + 0.5)/(n + 0.5)")
db <- data.frame(e1 = c(10, 20, 15), n1 = c(10, 40, 30), e2 = c(5, 22, 18), n2 = c(10, 40, 30)); mz1 <- metabin(e1, n1, e2, n2, data = db, sm = "OR")
x26 <- metamiss(mz1, c(0, 0, 0), c(0, 0, 0), method.miss = "p"); cat("study 1 has 10/10 events; NO missing participants at all:\n"); print(cbind(metamiss.TE = x26$TE, metabin.TE = mz1$TE, metamiss.se = x26$seTE, metabin.se = mz1$seTE, p.e = x26$p.e))
cat("pooled: metamiss k =", x26$k, "TE.common =", x26$TE.common, "| metabin k =", mz1$k, "TE.common (IV) =", metabin(e1, n1, e2, n2, data = db, sm = "OR", method = "Inverse")$TE.common, "\n")
dz <- transform(db, e1 = c(0, 20, 15)); mz2 <- metabin(e1, n1, e2, n2, data = dz, sm = "OR"); x26b <- metamiss(mz2, c(0, 0, 0), c(0, 0, 0), method.miss = "p")
cat("study 1 with 0/10 events, no missing: metamiss TE", x26b$TE[1], "se", x26b$seTE[1], " metabin TE", mz2$TE[1], "se", mz2$seTE[1], "\n")

dz4 <- data.frame(e1 = c(0, 20, 15, 0), n1 = c(10, 40, 30, 12), e2 = c(5, 22, 18, 0), n2 = c(10, 40, 30, 12))
for (sm in c("OR", "RR", "RD")) { mz <- metabin(e1, n1, e2, n2, data = dz4, sm = sm, method = "Inverse"); x <- metamiss(mz, rep(0, 4), rep(0, 4), method.miss = "p")
  cat(sm, "(zero-cell study 1, double-zero study 4, no missing participants): metabin k", mz$k, "TE", round(mz$TE, 4), "common", mz$TE.common, "\n      observed metamiss k", x$k, "TE", round(x$TE, 4), "common", x$TE.common, " expected: equal to metabin\n") }

hd(27, "metamiss(): summary measures other than OR, RR, RD")
for (s in c("ASD", "DOR", "VE")) { cat(s, ": "); r({x <- metamiss(metabin(d.asp, n.asp, d.plac, n.plac, data = d, sm = s), me, mc, method.miss = "1"); cat("ran\n")}) }

hd(28, "metamiss(): meta-analysis created with subset=")
db2 <- data.frame(e1 = c(12, 20, 15, 9), n1 = c(40, 40, 30, 35), e2 = c(5, 22, 18, 14), n2 = c(40, 42, 30, 36), m1 = c(4, 0, 6, 3), m2 = c(2, 5, 0, 3))
cat("subset = c(T,T,F,T): "); r({ms <- metabin(e1, n1, e2, n2, data = db2, sm = "OR", subset = c(TRUE, TRUE, FALSE, TRUE)); x <- metamiss(ms, m1, m2, IMOR.e = 2); cat("ran: k", x$k, "\n")})
cat("expected = same call on db2[-3, ]: TE.random", metamiss(metabin(e1, n1, e2, n2, data = db2[-3, ], sm = "OR"), m1, m2, IMOR.e = 2)$TE.random, "\n")
cat("GH method with subset: "); r({ms <- metabin(e1, n1, e2, n2, data = db2, sm = "OR", subset = c(TRUE, TRUE, FALSE, TRUE)); x <- metamiss(ms, m1, m2, method.miss = "GH"); cat("ran: k", x$k, "\n")})

hd(29, "x$hakn under meta 9.0-0 (paste row 12)")
cat("elements of a meta object matching 'hakn':", grep("hakn", names(mh), value = TRUE), "\n")
r({c29 <- copas(mh, level.ma = 0.9); cat("copas(HK object, level.ma = 0.9) ran\n")}); r({o29 <- orbbound(mh); cat("orbbound(HK object) ran\n")})

hd("C", "checks that came out correct")
set.seed(2); mx <- 0
for (i in 1:50) { p <- c(rnorm(1, -.1, .1), runif(1, -.9, .9), runif(1, .02, .3)); g <- c(runif(1, -1.5, 1), runif(1, 0, .15)); eps <- 1e-6
  num <- sapply(1:3, function(j) { a <- b <- p; a[j] <- a[j] + eps; b[j] <- b[j] - eps; (ll1(a, g, mF$TE, mF$seTE) - ll1(b, g, mF$TE, mF$seTE)) / (2 * eps) }); mx <- max(mx, abs(num - gr1(p, g, mF$TE, mF$seTE)) / (1 + abs(num))) }
cat("Copas analytic gradient vs central differences, 50 random points: max relative difference", mx, "\n")
cm <- copas(metagen(-mF$TE, mF$seTE)); cg <- copas(metagen(mF$TE, mF$seTE)); cat("mirror (TE -> -TE): TE.adjust", cg$TE.adjust, -cm$TE.adjust, "p.rsb", cg$pval.rsb.adj, cm$pval.rsb.adj, "left", cg$left, cm$left, "\n")
set.seed(8); o <- sample(7); mo <- metagen(mF$TE[o], mF$seTE[o]); mg <- metagen(mF$TE, mF$seTE); cat("row order: copas", copas(mo)$TE.adjust, copas(mg)$TE.adjust, "limitmeta", limitmeta(mo)$TE.adjust, limitmeta(mg)$TE.adjust, "lfk", lfkindex(mo)$lfkindex, lfkindex(mg)$lfkindex, "orbbound", orbbound(mo)$maxbias[2], orbbound(mg)$maxbias[2], "\n")
own <- function(TE, se, tau) { w <- 1 / (se^2 + tau^2); x <- sqrt(w); y <- TE * x; f <- lm(y ~ x); Sxx <- sum((x - mean(x))^2); c(unname(coef(f)[2] + tau * coef(f)[1]), sqrt(1 / Sxx + tau^2 * mean(x^2) / Sxx - 2 * tau * mean(x) / Sxx)) }
cat("limitmeta beta0 and SE vs own weighted regression:", l0$TE.adjust, l0$seTE.adjust, "|", own(mF$TE, mF$seTE, mF$tau), "\n")
cat("limitmeta mirror:", limitmeta(mg)$TE.adjust, -limitmeta(metagen(-mF$TE, mF$seTE))$TE.adjust, "; lfk mirror:", lfkindex(mg)$lfkindex, -lfkindex(metagen(-mF$TE, mF$seTE))$lfkindex, "\n")
for (s in c(1e-4, 1e-2, 10, 1e3)) r({ ms <- metagen(mF$TE * s, mF$seTE * s, method.tau = "DL"); md <- metagen(mF$TE, mF$seTE, method.tau = "DL"); cat("unit c =", s, ": limitmeta diff", limitmeta(ms)$TE.adjust / s - limitmeta(md)$TE.adjust, "SE diff", limitmeta(ms)$seTE.adjust / s - limitmeta(md)$seTE.adjust, "lfk diff", lfkindex(ms)$lfkindex - lfkindex(md)$lfkindex, "orbbound diff", orbbound(ms)$maxbias[2] / s - orbbound(md)$maxbias[2], "\n") })
for (s in c(1e-4, 1e-2, 10, 1e3)) r({ms <- metagen(mF$TE * s, mF$seTE * s); md <- metagen(mF$TE, mF$seTE); cat("unit c =", s, "with meta's default REML: tau/c", ms$tau / s, "vs", md$tau, " (upstream meta/metafor, not metasens)\n")})
dbm <- data.frame(e1 = c(12, 20, 15), n1 = c(40, 40, 30), e2 = c(5, 22, 18), n2 = c(40, 42, 30), m1 = c(4, 0, 6), m2 = c(2, 5, 0)); mbm <- metabin(e1, n1, e2, n2, data = dbm, sm = "OR")
hand <- function(e, n, m, I) { p <- e / n; a <- m / (n + m); g <- p * I / (p * I + 1 - p); c(p * (1 - a) + a * g, p * (1 - p) / n * (1 - a + a * I / (p * I + 1 - p)^2)^2 + a * (1 - a) / (n + m) * (g - p)^2) }
xi <- metamiss(mbm, m1, m2, IMOR.e = 2, IMOR.c = 0.5); h1 <- t(mapply(hand, dbm$e1, dbm$n1, dbm$m1, 2)); h2 <- t(mapply(hand, dbm$e2, dbm$n2, dbm$m2, 0.5))
cat("metamiss IMOR (2, 0.5) vs hand: max |TE diff|", max(abs(xi$TE - (qlogis(h1[, 1]) - qlogis(h2[, 1])))), "max |SE diff|", max(abs(xi$seTE - sqrt(h1[, 2] / (h1[, 1] * (1 - h1[, 1]))^2 + h2[, 2] / (h2[, 1] * (1 - h2[, 1]))^2))), "\n")
gh <- metamiss(mbm, m1, m2, method.miss = "GH"); lo <- with(dbm, log(e1 * (n2 - e2) / ((n1 + m1 - e1) * (e2 + m2))) - qnorm(.975) * sqrt(1 / e1 + 1 / (n1 + m1 - e1) + 1 / (e2 + m2) + 1 / (n2 - e2))); up <- with(dbm, log((e1 + m1) * (n2 + m2 - e2) / ((n1 - e1) * e2)) + qnorm(.975) * sqrt(1 / (e1 + m1) + 1 / (n1 - e1) + 1 / e2 + 1 / (n2 + m2 - e2)))
cat("metamiss Gamble-Hollis SE vs hand: max diff", max(abs(gh$seTE - (up - lo) / (2 * qnorm(.975)))), "\n")
x0 <- metamiss(mbm, m1, m2, method.miss = "0"); x1 <- metamiss(mbm, m1, m2, method.miss = "1")
cat("metamiss '0' vs 2x2 tables with missing = no event: max TE diff", max(abs(x0$TE - with(dbm, log((e1 / (n1 + m1 - e1)) / (e2 / (n2 + m2 - e2)))))), "; '1' vs missing = event:", max(abs(x1$TE - with(dbm, log(((e1 + m1) / (n1 - e1)) / ((e2 + m2) / (n2 - e2)))))), "\n")
cat("END\n")
