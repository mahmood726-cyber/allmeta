# HTA Pro evidence-synthesis panel (HTA/src/engine/metaMethods.js, HTA/src/engine/nma.js): R reference.
#
# Pairwise panel, against metafor:
#   rma(yi, sei = , method = "REML" | "DL" | "PM" | "EE")  estimate, SE, z interval, tau^2, Q
#   I^2 = max(0, (Q - df) / Q) (Higgins & Thompson), H^2 = Q / df  - the page's stated definitions
#   prediction interval mu +/- t(k-1) sqrt(tau^2 + SE^2) (Cochrane Handbook 10.10.4.3; explicit formula)
#   cumul(), leave1out(), influence() (Cook's distance, DFFITS, DFBETAS, hat values, covariance ratio)
#   ranktest() (Begg & Mazumdar), regtest(model = "lm", predictor = "sei") (Egger),
#   trimfill(rma(method = "EE"), estimator = "L0")
# Network panel (two-arm studies, common-effect model), against netmeta:
#   netmeta(TE, seTE, treat1, treat2, studlab, common = TRUE)  effects against the reference, SEs, Q, df,
#   all pairwise differences, netrank() P-scores.  Contrasts: log odds ratios (0.5 added to every
#   cell of a study with a zero cell) and Hedges' g, both from metafor::escalc.
#
# Run:  Rscript hta-synthesis-r-validation.R > hta-synthesis-r-validation.json  (metafor >= 4.8, netmeta >= 3.0)
suppressPackageStartupMessages({ library(metafor); library(netmeta) })
set.seed(20261218)
num <- function(x) { if (length(x) == 0) return(character(0)); x <- as.numeric(x); s <- formatC(x, digits = 17, format = "g"); s[!is.finite(x)] <- "null"; s }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
sarr <- function(x) paste0('["', paste(x, collapse = '","'), '"]')
# metafor's stopping rules are absolute (REML: change in tau^2 below a threshold; PM: uniroot tol), which is coarse
# for outcomes recorded on a small scale.  So every tau^2 fit is run with tightened tolerances on the data
# divided by sc (a power of ten near the size of the standard errors) and the results are put back on the
# original scale: estimate and SE times sc, tau^2 times sc^2; Q, I^2, p-values and the influence
# diagnostics do not depend on the scale.
ctl <- list(maxiter = 10000, stepadj = 0.5, threshold = 1e-13)
ctl_pm <- list(tol = 1e-15, maxiter = 10000)
ctl_for <- function(method) if (method == "REML") ctl else if (method == "PM") ctl_pm else list()
unit <- function(sei) 10^round(log10(median(sei)))
fit1 <- function(yi, sei, method) {
  sc <- unit(sei)
  r <- tryCatch(rma(yi / sc, sei = sei / sc, method = method, control = ctl_for(method)), error = function(e) NULL)
  if (is.null(r)) return("null")
  r$b <- r$b * sc; r$se <- r$se * sc; r$ci.lb <- r$ci.lb * sc; r$ci.ub <- r$ci.ub * sc; r$tau2 <- r$tau2 * sc^2
  k <- length(yi); df <- k - 1; Q <- r$QE
  I2 <- if (df > 0) max(0, (Q - df) / Q) * 100 else 0
  pi <- if (k >= 3) r$b[1] + c(-1, 1) * qt(0.975, k - 1) * sqrt(r$tau2 + r$se^2) else c(NA, NA)
  sprintf('{"b":%s,"se":%s,"ci":%s,"z":%s,"p":%s,"tau2":%s,"Q":%s,"Qp":%s,"I2":%s,"H2":%s,"pi":%s}',
    num(r$b[1]), num(r$se), arr(c(r$ci.lb, r$ci.ub)), num(r$zval), num(r$pval), num(r$tau2), num(Q), num(if (df > 0) r$QEp else 1), num(I2), num(if (df > 0) Q / df else 1), arr(pi))
}
cat('{"generator":"hta-synthesis-r-validation.R","r_version":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '","netmeta":"', as.character(packageVersion("netmeta")), '",\n"pairwise":[\n', sep = "")
for (i in 1:50) {
  k <- c(2, 3, 4, 5, 6, 8, 10, 15, 25, 40)[(i %% 10) + 1]; message('pairwise ', i, ' k=', k)
  scale <- c(1, 1, 0.01, 50)[(i %% 4) + 1]
  tau <- sample(c(0, 0, 0.1, 0.3, 0.8), 1)
  sei <- runif(k, 0.05, 0.6); yi <- rnorm(k, runif(1, -0.5, 0.8), sqrt(sei^2 + tau^2))
  if (i %% 12 == 0) yi <- yi + 3 * sei                       # small-study effect
  yi <- signif(yi * scale, 6); sei <- signif(sei * scale, 6); year <- 2000 + sample(1:40, k)
  parts <- c(sprintf('"id":"M%d","yi":%s,"sei":%s,"year":%s', i, arr(yi), arr(sei), arr(year)),
             sprintf('"REML":%s,"DL":%s,"PM":%s,"FE":%s', fit1(yi, sei, "REML"), fit1(yi, sei, "DL"), fit1(yi, sei, "PM"), fit1(yi, sei, "EE")))
  sc <- unit(sei)
  r <- tryCatch(rma(yi / sc, sei = sei / sc, method = "REML", control = ctl), error = function(e) NULL)
  if (!is.null(r) && k >= 2) {
    o <- order(year)
    cu <- sapply(seq_len(k), function(j) { rr <- rma(yi[o][1:j] / sc, sei = sei[o][1:j] / sc, method = "REML", control = ctl); c(rr$b[1] * sc, rr$se * sc, rr$pval) })
    parts <- c(parts, sprintf('"cumul":{"b":%s,"se":%s,"p":%s}', arr(cu[1, ]), arr(cu[2, ]), arr(cu[3, ])))
  }
  if (!is.null(r) && k >= 3) {
    l1 <- leave1out(r)
    parts <- c(parts, sprintf('"loo":{"b":%s,"se":%s,"tau2":%s}', arr(l1$estimate * sc), arr(l1$se * sc), arr(l1$tau2 * sc^2)))
    rk <- ranktest(yi, sei = sei, exact = FALSE); rkx <- ranktest(yi, sei = sei)   # default: exact when there are no ties
    eg <- regtest(yi, sei = sei, model = "lm", predictor = "sei")
    parts <- c(parts, sprintf('"rank":{"tau":%s,"p_normal":%s,"p_default":%s},"egger":{"t":%s,"df":%s,"p":%s,"intercept":%s}',
      num(rk$tau), num(rk$pval), num(rkx$pval), num(eg$zval), num(eg$dfs), num(eg$pval), num(coef(summary(eg$fit))[2, 1])))
    tf <- tryCatch(trimfill(rma(yi, sei = sei, method = "EE"), estimator = "L0"), error = function(e) NULL)
    if (!is.null(tf)) parts <- c(parts, sprintf('"trimfill":{"k0":%s,"side":"%s","b":%s,"se":%s}', num(tf$k0), tf$side, num(tf$b[1]), num(tf$se)))
  }
  if (!is.null(r) && k >= 4) {
    inf <- influence(r)$inf
    parts <- c(parts, sprintf('"influence":{"cook":%s,"dffits":%s,"dfbetas":%s,"hat":%s,"covr":%s}', arr(inf$cook.d), arr(inf$dffits), arr(influence(r)$dfbs[[1]]), arr(inf$hat), arr(inf$cov.r)))
  }
  cat(if (i > 1) ",\n", "{", paste(parts, collapse = ","), "}", sep = "")
}
cat('\n],\n"network":[\n')

one_network <- function(i, type, first) {
  message('network ', i); nt <- sample(3:7, 1); trts <- LETTERS[1:nt]
  repeat {                                   # connected set of two-arm studies
    ns <- sample(nt:(3 * nt), 1)
    pairs <- t(sapply(1:ns, function(j) sample(trts, 2)))
    g <- unique(c(pairs)); comp <- trts[1]
    repeat { new <- unique(c(pairs[pairs[, 1] %in% comp, 2], pairs[pairs[, 2] %in% comp, 1])); if (all(new %in% comp)) break; comp <- union(comp, new) }
    if (length(comp) == nt) break
  }
  eff <- setNames(rnorm(nt, 0, 0.5), trts)
  rows <- character(0); TE <- seTE <- numeric(ns); t1 <- pairs[, 1]; t2 <- pairs[, 2]
  for (j in 1:ns) {
    n <- sample(20:400, 2, replace = TRUE)
    if (type == "binary") {
      p0 <- runif(1, 0.05, 0.6); pr <- plogis(qlogis(p0) + eff[pairs[j, ]] - eff[pairs[j, 1]])
      ev <- rbinom(2, n, pr); if (i %% 7 == 0 && j == 1) ev[1] <- 0; if (i %% 11 == 0 && j == 2) ev[2] <- n[2]
      # contrast: arm 2 (treatment2) against arm 1 (treatment1), log odds ratio
      es <- escalc("OR", ai = ev[2], n1i = n[2], ci = ev[1], n2i = n[1], add = 0.5, to = "only0")
      rows <- c(rows, sprintf('{"study":"S%d","treatment":"%s","n":%d,"events":%d}', j, pairs[j, ], n, ev))
    } else {
      m <- round(10 + 2 * (eff[pairs[j, ]]) + rnorm(2, 0, 0.3), 3); s <- round(runif(2, 1, 3), 3)
      es <- escalc("SMD", m1i = m[2], sd1i = s[2], n1i = n[2], m2i = m[1], sd2i = s[1], n2i = n[1])
      rows <- c(rows, sprintf('{"study":"S%d","treatment":"%s","n":%d,"mean":%s,"sd":%s}', j, pairs[j, ], n, num(m), num(s)))
    }
    TE[j] <- es$yi; seTE[j] <- sqrt(es$vi)
  }
  # the page's default reference: the treatment in most studies (first in order of appearance on ties)
  ord <- unique(c(t(pairs))); cnt <- sapply(ord, function(tt) sum(pairs == tt)); ref <- ord[which.max(cnt)]
  net <- netmeta(TE, seTE, treat1 = t2, treat2 = t1, studlab = paste0("S", 1:ns), common = TRUE, random = FALSE, reference.group = ref, warn = FALSE)
  others <- setdiff(ord, ref)
  ps <- netrank(net, small.values = "undesirable")$ranking.common
  cat(if (!first) ",\n", sprintf('{"id":"N%d","type":"%s","rows":[%s],"reference":"%s","treatments":%s,"effect":%s,"se":%s,"Q":%s,"df":%s,"all_treatments":%s,"TE":%s,"seTE":%s,"pscore":%s}',
    i, type, paste(rows, collapse = ","), ref, sarr(others), arr(net$TE.common[others, ref]), arr(net$seTE.common[others, ref]), num(net$Q), num(net$df.Q),
    sarr(rownames(net$TE.common)), paste0("[", paste(apply(net$TE.common, 1, arr), collapse = ","), "]"), paste0("[", paste(apply(net$seTE.common, 1, arr), collapse = ","), "]"),
    arr(ps[rownames(net$TE.common)])), sep = "")
}
for (i in 1:10) one_network(i, "binary", i == 1)                 # log odds ratios (network 7 has a zero cell)
set.seed(5309)                                                  # own seed: the continuous networks do not depend on the sets above
for (i in 11:20) one_network(i, "continuous", FALSE)            # Hedges' g
# ---- extra pairwise sets (own seed, so the sets above are unchanged): rank test with tied SEs (R then uses
#      the tie-corrected normal approximation instead of the exact distribution) and with 50 or more studies
set.seed(7781)
cat('\n],\n"extra":[\n')
for (i in 1:16) {
  k <- c(6, 12, 30, 55, 60, 9, 49, 50)[(i %% 8) + 1]; message('extra ', i, ' k=', k)
  sei <- signif(runif(k, 0.05, 0.6), 4); yi <- signif(rnorm(k, 0.2, sqrt(sei^2 + 0.04)) + (if (i %% 3 == 0) 1.5 * sei else 0), 6)
  if (i <= 8 && k < 50) sei[c(2, 3, k)] <- sei[1]                # tied sampling variances
  if (i %in% c(1, 2)) sei[5:6] <- sei[4]                         # a second tie group
  rk <- suppressWarnings(ranktest(yi, sei = sei)); eg <- regtest(yi, sei = sei, model = "lm", predictor = "sei")
  cat(if (i > 1) ",\n", sprintf('{"id":"X%d","yi":%s,"sei":%s,"REML":%s,"DL":%s,"PM":%s,"rank":{"tau":%s,"p":%s,"exact":%s},"egger":{"t":%s,"p":%s}}',
    i, arr(yi), arr(sei), fit1(yi, sei, "REML"), fit1(yi, sei, "DL"), fit1(yi, sei, "PM"), num(rk$tau), num(rk$pval),
    if (!anyDuplicated(sei)) "true" else "false", num(eg$zval), num(eg$pval)), sep = "")
}
cat("\n]}\n")
