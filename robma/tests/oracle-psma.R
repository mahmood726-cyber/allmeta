# Exact reference for the RoBMA-PSMA ensemble (shared/robma-psma.js). Written independently of the JS engine.
# RoBMA itself is NOT run (it needs a system JAGS install, which is not available).
#
#   Rscript --vanilla oracle-psma.R <out.json> [corpus|dev]
#
# Each model's marginal likelihood is the integral of its likelihood over the unit cube under the prior-quantile
# map theta = F^-1(v): mu = qnorm(v, 0, 1); tau = 1 / qgamma(1 - v, shape = 1, rate = 0.15) (InvGamma(1, 0.15));
# PET b = qcauchy((1 + v) / 2, 0, 1); PEESE g = qcauchy((1 + v) / 2, 0, 5); weights omega_1 = 1,
# omega_{m+1} = omega_m * v_m^(1 / (J - m)) (uniform on the ordered region, i.e. the cumulative unit
# Dirichlet; checked below against the order-statistic moments). The cube is split at the posterior
# mode +/- 8 SD (R's own optim / optimHess, in normal-score coordinates) into up to 3^d boxes covering the
# whole cube (no truncation), each integrated by cubature::hcubature. mu is integrated numerically in
# every model. Also: metafor::selmodel step-function ML fits, for the likelihood check.
args <- commandArgs(TRUE)
out <- if (length(args) >= 1) args[1] else "oracle-psma.json"
mode <- if (length(args) >= 2) args[2] else "corpus"
only <- if (length(args) >= 3 && mode != "recheck") strsplit(args[3], ",")[[1]] else NULL   # amendment A2: run a subset of datasets per process
suppressPackageStartupMessages({ library(metafor); library(cubature); library(jsonlite) })
REL_TOL <- 1e-6; MAX_EVAL <- 3e6   # amendment A1

WF <- list(
  list(id = "wf2s.05", sides = 2, steps = c(.05)),
  list(id = "wf2s.05.10", sides = 2, steps = c(.05, .10)),
  list(id = "wf1s.05", sides = 1, steps = c(.05)),
  list(id = "wf1s.025.05", sides = 1, steps = c(.025, .05)),
  list(id = "wf1s.05.5", sides = 1, steps = c(.05, .5)),
  list(id = "wf1s.025.05.5", sides = 1, steps = c(.025, .05, .5)))
BIAS <- c(list(list(id = "none", kind = "none", prior = 1/2)),
          lapply(WF, function(w) list(id = w$id, kind = "wf", wf = w, prior = 1/24)),
          list(list(id = "PET", kind = "PET", prior = 1/8), list(id = "PEESE", kind = "PEESE", prior = 1/8)))

pval <- function(y, se, sides) if (sides == 2) 2 * pnorm(-abs(y / se)) else pnorm(y / se, lower.tail = FALSE)
interval_of <- function(p, steps) findInterval(p, steps, left.open = TRUE) + 1   # p <= steps[1] -> 1

# log-likelihoods, vectorised over n parameter points
ll_reg <- function(y, se, mu, tau2, b, x) {
  ll <- 0; for (i in seq_along(y)) ll <- ll + dnorm(y[i], mu + b * x[i], sqrt(se[i]^2 + tau2), log = TRUE); ll
}
ll_wf <- function(y, se, wf, mu, tau2, om) {          # om: n x J, om[, 1] = 1
  J <- length(wf$steps) + 1; idx <- interval_of(pval(y, se, wf$sides), wf$steps); n <- length(mu); ll <- numeric(n)
  for (i in seq_along(y)) {
    s <- sqrt(se[i]^2 + tau2); G <- matrix(0, n, J + 1); G[, J + 1] <- 1
    for (m in seq_along(wf$steps)) {
      a <- if (wf$sides == 2) wf$steps[m] / 2 else wf$steps[m]; cc <- se[i] * qnorm(1 - a)
      G[, m + 1] <- if (wf$sides == 2) pnorm((mu - cc) / s) + pnorm((-cc - mu) / s) else pnorm((mu - cc) / s)
    }
    P <- G[, 2:(J + 1), drop = FALSE] - G[, 1:J, drop = FALSE]
    ll <- ll + log(om[cbind(seq_len(n), idx[i])]) + dnorm(y[i], mu, s, log = TRUE) - log(rowSums(P * om))
  }
  ll
}

# parameter map from the unit cube: V is d x n
model_ll <- function(model, y, se) {
  e <- model$effect; h <- model$hetero; b <- model$bias
  J <- if (b$kind == "wf") length(b$wf$steps) + 1 else 1
  d <- e + h + (if (b$kind %in% c("PET", "PEESE")) 1 else 0) + (J - 1)
  f <- function(V) {
    if (d == 0) n <- 1 else { V <- matrix(V, nrow = d); n <- ncol(V) }; r <- 1
    mu <- rep(0, n); tau2 <- rep(0, n)
    if (e) { mu <- qnorm(V[r, ]); r <- r + 1 }
    if (h) { tau2 <- (1 / qgamma(1 - V[r, ], shape = 1, rate = 0.15))^2; r <- r + 1 }
    if (b$kind == "none") return(ll_reg(y, se, mu, tau2, 0, se))
    if (b$kind == "PET") return(ll_reg(y, se, mu, tau2, qcauchy((1 + V[r, ]) / 2, 0, 1), se))
    if (b$kind == "PEESE") return(ll_reg(y, se, mu, tau2, qcauchy((1 + V[r, ]) / 2, 0, 5), se^2))
    om <- matrix(1, n, J)
    for (m in 1:(J - 1)) { om[, m + 1] <- om[, m] * V[r, ]^(1 / (J - m)); r <- r + 1 }
    ll_wf(y, se, b$wf, mu, tau2, om)
  }
  list(d = d, f = f, mu_of = function(V) { V <- matrix(V, nrow = d); if (e) qnorm(V[1, ]) else rep(0, ncol(V)) })
}

marginal <- function(model, y, se) {
  M <- model_ll(model, y, se); d <- M$d
  if (d == 0) { l <- M$f(matrix(0, 0, 1)); return(list(logML = l, muMean = 0, muSecond = 0, cubErr = 0, boxes = 0, evals = 0, ok = TRUE)) }
  # posterior mode in normal-score coordinates z = qnorm(v)
  lp <- function(z) { v <- pnorm(z); val <- sum(dnorm(z, log = TRUE)) + M$f(matrix(v, ncol = 1)); if (is.finite(val)) val else -1e300 }
  best <- NULL
  for (st in list(rep(0, d), rep(-1, d), rep(1, d))) {
    o <- optim(st, function(z) -lp(z), method = "BFGS", control = list(maxit = 2000, reltol = 1e-14))
    if (is.null(best) || o$value < best$value) best <- o
  }
  H <- optimHess(best$par, function(z) -lp(z)); S <- tryCatch(solve(H), error = function(e) diag(1, d))
  sd <- sqrt(pmax(diag(S), 1e-8)); sd[!is.finite(sd)] <- 1
  lo <- pnorm(pmax(best$par - 8 * sd, -8.5)); hi <- pnorm(pmin(best$par + 8 * sd, 8.5))
  llref <- M$f(matrix(pnorm(best$par), ncol = 1))
  g <- function(V) { l <- M$f(V); w <- exp(l - llref); w[!is.finite(w)] <- 0; rbind(w, w * M$mu_of(V), w * M$mu_of(V)^2) }
  cuts <- lapply(1:d, function(j) { b <- c(0, lo[j], hi[j], 1); b <- b[c(TRUE, diff(b) > 0)]; b })
  grid <- expand.grid(lapply(cuts, function(b) seq_len(length(b) - 1)))
  central <- sapply(1:d, function(j) which(cuts[[j]] == lo[j])[1]); central[is.na(central)] <- 1
  ord <- order(apply(grid, 1, function(r) sum(r != central)))
  tot <- c(0, 0, 0); err <- 0; evals <- 0; ok <- TRUE; scale <- NA
  for (gi in ord) {
    idx <- as.integer(grid[gi, ]); L <- sapply(1:d, function(j) cuts[[j]][idx[j]]); U <- sapply(1:d, function(j) cuts[[j]][idx[j] + 1])
    at <- if (is.na(scale)) 0 else 1e-10 * scale
    r <- hcubature(g, L, U, fDim = 3, tol = REL_TOL, absError = at, maxEval = MAX_EVAL, vectorInterface = TRUE, norm = "L2")
    if (is.na(scale)) scale <- r$integral[1]
    tot <- tot + r$integral; err <- err + r$error[1]; evals <- evals + r$functionEvaluations
    if (r$returnCode != 0) ok <- FALSE
  }
  list(logML = llref + log(tot[1]), muMean = tot[2] / tot[1], muSecond = tot[3] / tot[1], cubErr = err / tot[1],
       boxes = nrow(grid), evals = evals, ok = ok)
}

ensemble <- function(y, se) {
  rows <- list()
  for (e in 0:1) for (h in 0:1) for (b in BIAS) {
    t0 <- proc.time()[[3]]
    m <- marginal(list(effect = e, hetero = h, bias = b), y, se)
    rows[[length(rows) + 1]] <- list(effect = e, hetero = h, bias = b$id, kind = b$kind, prior = 0.25 * b$prior,
      logML = m$logML, muMean = m$muMean, muSecond = m$muSecond, cubRelErr = m$cubErr, boxes = m$boxes,
      evals = m$evals, ok = m$ok, seconds = proc.time()[[3]] - t0)
    cat(sprintf("  e%d h%d %-14s logML %.8f relerr %.1e evals %d %.1fs\n", e, h, b$id, m$logML, m$cubErr, m$evals, proc.time()[[3]] - t0))
  }
  lw <- sapply(rows, function(r) r$logML + log(r$prior)); mx <- max(lw); post <- exp(lw - mx) / sum(exp(lw - mx))
  for (j in seq_along(rows)) rows[[j]]$postProb <- post[j]
  lse <- function(a) { m <- max(a); m + log(sum(exp(a - m))) }
  incl <- function(sel) { pa <- sum(sapply(rows[sel], `[[`, "prior")); pb <- sum(sapply(rows[!sel], `[[`, "prior"))
    lse(lw[sel]) - lse(lw[!sel]) - (log(pa) - log(pb)) }
  eff <- sapply(rows, `[[`, "effect") == 1; het <- sapply(rows, `[[`, "hetero") == 1; bia <- sapply(rows, `[[`, "kind") != "none"
  mm <- sapply(rows, `[[`, "muMean")
  list(models = rows, logBf = list(effect = incl(eff), hetero = incl(het), bias = incl(bia)),
       muMA = sum(post * mm), muCond = sum(post[eff] * mm[eff]) / sum(post[eff]))
}

ml_checks <- function(y, se) {
  res <- rma(y, sei = se, method = "ML")
  lapply(WF, function(w) {
    warn <- character(0)
    fit <- withCallingHandlers(tryCatch(selmodel(res, type = "stepfun", steps = c(w$steps, 1),
             alternative = if (w$sides == 2) "two.sided" else "greater"), error = function(e) e),
             warning = function(wn) { warn <<- c(warn, conditionMessage(wn)); invokeRestart("muffleWarning") })
    counts <- as.integer(table(factor(interval_of(pval(y, se, w$sides), w$steps), levels = 1:(length(w$steps) + 1))))
    if (inherits(fit, "error")) return(list(id = w$id, counts = counts, error = conditionMessage(fit), warnings = warn))
    list(id = w$id, counts = counts, mu = unname(fit$beta[1]), tau2 = fit$tau2, delta = unname(fit$delta),
         logLik = as.numeric(logLik(fit)), warnings = warn, error = NULL)
  })
}

# ---- data
ds <- list()
add <- function(name, source, y, se) ds[[length(ds) + 1]] <<- list(name = name, source = source, yi = unname(y), sei = unname(se))
if (mode == "dev") {
  add("dev-example", "page default example", c(.10, .30, .50, .20, .90, .40, 1.10, .05), c(.20, .25, .18, .30, .22, .28, .35, .15))
  set.seed(1); se <- runif(10, .1, .4); add("dev-synthetic", "synthetic, seed 1, mu .2 tau .1", rnorm(10, .2, sqrt(se^2 + .01)), se)
} else {
  library(metadat)
  d <- dat.lehmann2018; add("lehmann2018", "metadat::dat.lehmann2018 (SMD)", d$yi, sqrt(d$vi))
  d <- dat.bangertdrowns2004; d <- d[!is.na(d$yi), ]; add("bangertdrowns2004", "metadat::dat.bangertdrowns2004 (SMD)", d$yi, sqrt(d$vi))
  d <- dat.baskerville2012; add("baskerville2012", "metadat::dat.baskerville2012 (SMD)", d$smd, d$se)
  d <- dat.raudenbush1985; add("raudenbush1985", "metadat::dat.raudenbush1985 (SMD)", d$yi, sqrt(d$vi))
  d <- dat.hackshaw1998; add("hackshaw1998", "metadat::dat.hackshaw1998 (log OR x sqrt(3)/pi)", d$yi * sqrt(3) / pi, sqrt(d$vi) * sqrt(3) / pi)
  set.seed(20261204)
  se <- runif(20, .08, .4); add("S1-no-selection", "synthetic mu .3 tau .1", rnorm(20, .3, sqrt(se^2 + .01)), se)
  y <- c(); s <- c(); while (length(y) < 30) { si <- runif(1, .08, .4); yi <- rnorm(1, rnorm(1, 0, .1), si)
    if (pnorm(yi / si, lower.tail = FALSE) < .05 || runif(1) < .2) { y <- c(y, yi); s <- c(s, si) } }
  add("S2-selection", "synthetic mu 0 tau .1, one-sided selection at .05 (keep 20% non-sig)", y, s)
  se <- runif(15, .08, .4); add("S3-null", "synthetic null, homogeneous", rnorm(15, 0, se), se)
  se <- runif(25, .05, .45); add("S4-small-study", "synthetic y = .1 + 1.5 se + e", .1 + 1.5 * se + rnorm(25, 0, se), se)
  y <- c(); s <- c(); while (length(y) < 12) { si <- runif(1, .08, .4); yi <- rnorm(1, rnorm(1, .5, .1), si)
    if (pnorm(yi / si, lower.tail = FALSE) < .025) { y <- c(y, yi); s <- c(s, si) } }
  add("S5-all-significant", "synthetic, only one-sided p < .025 kept", y, s)
  add("S6-k3", "synthetic minimal", c(.2, .5, .1), c(.15, .2, .25))
}

# recheck mode (amendment A5): recompute named models of corpus datasets at a tighter tolerance
#   Rscript --vanilla oracle-psma.R out.json recheck name@j,name@j,... relTol      (j = 1-based model index)
if (mode == "recheck") {
  REL_TOL <- as.numeric(args[4]); MAX_EVAL <- 5e7
  models <- list(); for (e in 0:1) for (h in 0:1) for (b in BIAS) models[[length(models) + 1]] <- list(effect = e, hetero = h, bias = b)
  req <- strsplit(strsplit(args[3], ",")[[1]], "@")
  res <- lapply(req, function(q) {
    D <- Filter(function(D) D$name == q[1], ds)[[1]]; j <- as.integer(q[2]); t0 <- proc.time()[[3]]
    m <- marginal(models[[j]], D$yi, D$sei)
    cat(q[1], j, sprintf("%.10f", m$logML), m$cubErr, m$evals, "\n")
    list(name = q[1], model = j, effect = models[[j]]$effect, hetero = models[[j]]$hetero, bias = models[[j]]$bias$id,
         logML = m$logML, muMean = m$muMean, muSecond = m$muSecond, cubRelErr = m$cubErr, evals = m$evals, ok = m$ok,
         relTol = REL_TOL, seconds = proc.time()[[3]] - t0)
  })
  writeLines(toJSON(list(meta = list(R = R.version.string, cubature = as.character(packageVersion("cubature")),
    relTol = REL_TOL, maxEval = MAX_EVAL, mode = mode), rechecks = res), auto_unbox = TRUE, digits = NA), out)
  quit(save = "no")
}

# check the weight construction: v_m^(1/(J-m)) stick map vs order statistics of J-1 uniforms (E[omega_{m+1}] = (J-m)/J)
if (!is.null(only)) ds <- Filter(function(D) D$name %in% only, ds)
stick_check <- sapply(2:4, function(J) {
  f <- function(V) { V <- matrix(V, nrow = J - 1); om <- matrix(1, ncol(V), J)
    for (m in 1:(J - 1)) om[, m + 1] <- om[, m] * V[m, ]^(1 / (J - m)); t(om[, -1, drop = FALSE]) }
  r <- hcubature(f, rep(0, J - 1), rep(1, J - 1), fDim = J - 1, tol = 1e-9, vectorInterface = TRUE)
  max(abs(r$integral - (J - (1:(J - 1))) / J))
})

result <- list(
  meta = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
              cubature = as.character(packageVersion("cubature")),
              metadat = if (requireNamespace("metadat", quietly = TRUE)) as.character(packageVersion("metadat")) else NA,
              relTol = REL_TOL, maxEval = MAX_EVAL, mode = mode, only = only, stickCheckMaxAbs = stick_check,
              note = "RoBMA not run: needs a system JAGS install (not available)."),
  datasets = lapply(ds, function(D) {
    cat(D$name, "k =", length(D$yi), "\n")
    D$ensemble <- ensemble(D$yi, D$sei); D$ml <- ml_checks(D$yi, D$sei); D }))
writeLines(toJSON(result, auto_unbox = TRUE, digits = NA, null = "null", na = "null"), out)
cat("wrote", out, "\n")
