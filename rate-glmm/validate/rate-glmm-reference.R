# Reference results for the rate-glmm page: Poisson-normal GLMMs for incidence rates.
#
#   Rscript rate-glmm/validate/rate-glmm-reference.R        # writes rate-glmm-reference.json here
#
# For each data set and model the file holds
#   metafor : what metafor::rma.glmm reports (lme4::glmer underneath, default optimiser stops)
#   refined : the optimum of the same lme4 objective (inner iteration tightened to 1e-12) after Newton
#             steps on numDeriv derivatives, with standard errors from the numDeriv Hessian there.
#             For nAGQ = 1, -deviance/2 is lme4's log-likelihood; for nAGQ > 1 lme4 leaves the
#             constant terms (factorials, binomial coefficients) out of the deviance.
#   independent : the same model written out in plain R below (no lme4): optimum by Newton, standard
#             errors from the Hessian, log-likelihood with all constants
#   meta    : meta::metarate / meta::metainc with method = "GLMM" (same model through metafor)
# Needs metafor, lme4, numDeriv, meta, metadat. Unit test: hub/shared/tests/unit/rate-glmm-metafor.test.mjs.
suppressPackageStartupMessages({ library(metafor); library(lme4); library(numDeriv); library(meta); library(metadat) })

# Minimal JSON writer (no jsonlite needed): numbers at 17 significant digits; NaN, Inf and NA as strings.
to_json <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, to_json, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, to_json, ""), collapse = ","), "]"))
  }
  one <- function(v) {
    if (is.character(v)) return(paste0('"', gsub('"', '\\\\"', v), '"'))
    if (is.logical(v)) return(if (is.na(v)) '"NA"' else if (v) "true" else "false")
    if (is.na(v) && !is.nan(v)) return('"NA"')
    if (is.nan(v)) return('"NaN"')
    if (is.infinite(v)) return(if (v > 0) '"Inf"' else '"-Inf"')
    sprintf("%.17g", v)
  }
  if (length(x) == 1 && is.null(attr(x, "vec"))) return(one(x))
  paste0("[", paste(vapply(x, one, ""), collapse = ","), "]")
}
vec <- function(x) { x <- as.vector(x); attr(x, "vec") <- TRUE; x }   # force a JSON array, also for length 1

sets <- list(
  # Warfarin against control or aspirin, stroke in atrial fibrillation (Hart et al. 1999), metadat::dat.hart1999
  hart1999 = with(dat.hart1999, data.frame(study = as.character(study), x1 = x1i, t1 = t1i, x2 = x2i, t2 = t2i, stringsAsFactors = FALSE)),
  # Catheter-related bloodstream infection per catheter-day (Niel-Weise et al. 2008), metadat::dat.nielweise2008
  nielweise2008 = with(dat.nielweise2008, data.frame(study = as.character(authors), x1 = x1i, t1 = t1i, x2 = x2i, t2 = t2i, stringsAsFactors = FALSE)),
  # Test data: a zero count in one group
  zero = data.frame(study = paste0("Z", 1:8), x1 = c(12, 5, 30, 0, 9, 41, 3, 18), t1 = c(1000, 800, 1500, 300, 950, 2000, 700, 1200),
    x2 = c(20, 4, 22, 2, 15, 30, 9, 10), t2 = c(1100, 820, 1400, 310, 900, 2100, 650, 1250), stringsAsFactors = FALSE),
  # Test data: sparse, with one study that has no event in either group
  sparse = data.frame(study = paste0("S", 1:7), x1 = c(1, 0, 3, 0, 2, 6, 1), t1 = c(210.5, 150, 480.2, 95, 330, 1020.7, 60),
    x2 = c(4, 2, 5, 0, 1, 14, 0), t2 = c(205, 160.4, 470, 99.5, 310, 990, 75.3), stringsAsFactors = FALSE),
  # Test data: large counts, rates nearly equal (between-study variance at or near zero)
  homog = data.frame(study = paste0("H", 1:6), x1 = c(101, 198, 52, 148, 251, 77), t1 = c(1000, 2000, 500, 1500, 2500, 750),
    x2 = c(118, 245, 61, 176, 305, 88), t2 = c(1000, 2000, 500, 1500, 2500, 750), stringsAsFactors = FALSE),
  # Test data: three studies
  three = data.frame(study = c("A", "B", "C"), x1 = c(15, 4, 28), t1 = c(410, 310, 520), x2 = c(7, 9, 12), t2 = c(400, 305, 540), stringsAsFactors = FALSE))

# ---- Independent implementation of the marginal likelihood (plain R, no lme4) ----
# One cluster: eta = eta0 + Z %*% b, b ~ N(0, I_q), q = 1 or 2; Poisson (log link) or binomial (logit link).
# Adaptive Gauss-Hermite quadrature with nq nodes per dimension at the conditional mode; nq = 1 is Laplace.
# The conditional mode is found by Newton's method to machine precision. Constants are included.
gauss_hermite <- function(n) {
  if (n == 1) return(list(x = 0, w = sqrt(pi)))
  i <- seq_len(n - 1); J <- matrix(0, n, n); J[cbind(i, i + 1)] <- J[cbind(i + 1, i)] <- sqrt(i / 2)
  e <- eigen(J, symmetric = TRUE); list(x = e$values, w = sqrt(pi) * e$vectors[1, ]^2)
}
cluster_ll <- function(family, y, n, eta0, Z, nq) {
  Z <- as.matrix(Z); q <- ncol(Z)
  c0 <- if (family == "poisson") -sum(lgamma(y + 1)) else sum(lchoose(n, y))
  ll <- function(b) { e <- eta0 + c(Z %*% b); (if (family == "poisson") sum(y * e - exp(e)) else sum(y * e - n * log1p(exp(e)))) - sum(b^2) / 2 }
  b <- rep(0, q)
  for (it in 1:200) {
    e <- eta0 + c(Z %*% b)
    if (family == "poisson") { mu <- exp(e); w <- mu } else { p <- plogis(e); mu <- n * p; w <- mu * (1 - p) }
    g <- c(crossprod(Z, y - mu)) - b; H <- crossprod(Z, w * Z) + diag(q)
    step <- solve(H, g); f <- 1; cur <- ll(b)
    repeat { nb <- b + f * step; if (is.finite(ll(nb)) && ll(nb) >= cur - 1e-14 * abs(cur)) break; f <- f / 2; if (f < 1e-12) break }
    if (f < 1e-12) break
    done <- max(abs(nb - b)) < 1e-14 * (1 + sum(abs(nb))); b <- nb
    if (done) break
  }
  e <- eta0 + c(Z %*% b)
  w <- if (family == "poisson") exp(e) else n * plogis(e) * (1 - plogis(e))
  H <- crossprod(Z, w * Z) + diag(q); L <- t(chol(H))               # H = L L'
  gh <- gauss_hermite(nq)
  if (q == 1) {
    s <- 1 / L[1, 1]; v <- log(gh$w) + sapply(gh$x, function(x) ll(b + sqrt(2) * s * x)) + gh$x^2
    return(c0 + max(v) + log(sum(exp(v - max(v)))) + log(s) - log(pi) / 2)
  }
  grid <- expand.grid(a = seq_len(nq), c = seq_len(nq))
  v <- apply(grid, 1, function(r) { x <- c(gh$x[r[1]], gh$x[r[2]]); d <- backsolve(t(L), x); log(gh$w[r[1]]) + log(gh$w[r[2]]) + ll(b + sqrt(2) * d) + sum(x^2) })
  c0 + max(v) + log(sum(exp(v - max(v)))) - log(pi) - sum(log(diag(L)))
}
# Maximise a log-likelihood by Newton's method on numDeriv derivatives; SEs from the Hessian at the optimum.
newton_max <- function(fn, par) {
  for (it in 1:8) {
    g <- grad(fn, par, method.args = list(r = 4)); H <- hessian(fn, par, method.args = list(r = 4))
    if (max(abs(g)) < 1e-9) break
    step <- tryCatch(solve(H, g), error = function(e) NULL); if (is.null(step)) break
    f <- 1; f0 <- fn(par)
    repeat { new <- par - f * step; f1 <- tryCatch(fn(new), error = function(e) -Inf); if (is.finite(f1) && f1 >= f0 - 1e-12) break; f <- f / 2; if (f < 1e-10) break }
    if (f < 1e-10) break
    par <- new
  }
  H <- hessian(fn, par, method.args = list(r = 4))
  list(par = par, logLik = fn(par), gradient = grad(fn, par, method.args = list(r = 4)), cov = tryCatch(solve(-H), error = function(e) matrix(NA, length(par), length(par))))
}

# Independent log-likelihoods of the four models. par = c(sigma, fixed effects) in lme4's order.
ll_single <- function(x, t, nq) function(par) sum(sapply(seq_along(x), function(i) cluster_ll("poisson", x[i], NULL, log(t[i]) + par[2], par[1], nq)))
ll_cmel <- function(x1, t1, x2, t2, nq) function(par) sum(sapply(seq_along(x1), function(i) cluster_ll("binomial", x1[i], x1[i] + x2[i], log(t1[i] / t2[i]) + par[2], par[1], nq)))
ll_umfs <- function(x1, t1, x2, t2, nq) function(par) sum(sapply(seq_along(x1), function(i)   # par = c(sigma, theta, alpha_1..k)
  cluster_ll("poisson", c(x1[i], x2[i]), NULL, c(log(t1[i]) + par[2 + i] + par[2], log(t2[i]) + par[2 + i]), c(par[1] / 2, -par[1] / 2), nq)))
ll_umrs <- function(x1, t1, x2, t2, nq) function(par) sum(sapply(seq_along(x1), function(i)   # par = c(s_int, s_slope, theta, a0)
  cluster_ll("poisson", c(x1[i], x2[i]), NULL, c(log(t1[i]) + par[4] + par[3], log(t2[i]) + par[4]), cbind(c(par[1], par[1]), c(par[2] / 2, -par[2] / 2)), nq)))
# Started from the refined lme4 optimum; skipped (NULL) for the slowest combinations.
indep <- function(fn, start, ib, it, do = TRUE) { if (!do) return(NULL); r <- newton_max(fn, start)
  list(beta = unname(r$par[ib]), se = sqrt(r$cov[ib, ib]), tau2 = unname(r$par[it]^2), logLik = r$logLik, gradient = vec(r$gradient)) }
# Wald test of equal rate ratios in the UM.RS model with one ratio per study: par = c(s_int, a0, theta_1..k).
ll_umrs_sat <- function(x1, t1, x2, t2) function(par) sum(sapply(seq_along(x1), function(i)
  cluster_ll("poisson", c(x1[i], x2[i]), NULL, c(log(t1[i]) + par[2] + par[2 + i], log(t2[i]) + par[2]), c(par[1], par[1]), 1)))
wald_umrs <- function(x1, t1, x2, t2) { k <- length(x1)
  r <- newton_max(ll_umrs_sat(x1, t1, x2, t2), c(0.3, mean(log(x2 / t2)), log(x1 / t1) - log(x2 / t2)))
  th <- r$par[-(1:2)]; Vi <- solve(r$cov[-(1:2), -(1:2)]); one <- rep(1, k)
  list(Wald = c(th %*% Vi %*% th - (one %*% Vi %*% th)^2 / (one %*% Vi %*% one)), logLik = r$logLik, sigma = abs(r$par[1]), gradient = vec(r$gradient)) }

# lme4 stops its inner iteration (the conditional modes) at tolPwrss = 1e-7, which leaves noise of about
# 1e-4 in the Laplace deviance. The refined optimum uses the same objective with the inner iteration run
# to 1e-11 (1e-10 or 1e-9 where lme4 then fails to converge), so it is the exact optimum of the stated approximation.
refine_tight <- function(mk, par) {
  for (tol in c(1e-11, 1e-10, 1e-9, 1e-8)) {
    r <- tryCatch({ dev <- mk(glmerControl(tolPwrss = tol)); out <- refine(dev, par); out$atStart <- dev(par); out$tolPwrss <- tol; out }, error = function(e) NULL)
    if (!is.null(r)) return(r)
  }
  stop("no tolerance worked")
}

# Newton refinement of an lme4 deviance function from the glmer optimum.
refine <- function(devfun, par) {
  for (it in 1:25) {
    g <- grad(devfun, par, method.args = list(r = 6)); H <- hessian(devfun, par, method.args = list(r = 6))
    if (max(abs(g)) < 1e-8) break
    step <- tryCatch(solve(H, g), error = function(e) NULL)
    if (is.null(step)) break
    f <- 1; d0 <- devfun(par)
    repeat { new <- par - f * step; d1 <- tryCatch(devfun(new), error = function(e) Inf); if (is.finite(d1) && d1 <= d0 + 1e-12) break; f <- f / 2; if (f < 1e-8) break }
    if (f < 1e-8) break
    par <- new
  }
  g <- grad(devfun, par, method.args = list(r = 6)); H <- hessian(devfun, par, method.args = list(r = 6))
  list(par = par, deviance = devfun(par), gradient = g, cov = tryCatch(2 * solve(H), error = function(e) matrix(NA, length(par), length(par))))
}

report <- function(res) {
  pr <- predict(res)
  list(beta = c(res$beta), se = c(res$se), ci.lb = c(res$ci.lb), ci.ub = c(res$ci.ub), pval = c(res$pval), tau2 = res$tau2,
    sigma2 = if (is.null(res$sigma2)) NA else res$sigma2, ll = c(res$fit.stats["ll", "ML"]), QE.Wld = res$QE.Wld, QEp.Wld = res$QEp.Wld,
    QE.LRT = res$QE.LRT, QEp.LRT = res$QEp.LRT, QE.df = res$QE.df, I2 = res$I2, H2 = res$H2, pi.lb = pr$pi.lb, pi.ub = pr$pi.ub, k = res$k)
}

cases <- list()
for (id in names(sets)) {
  d <- sets[[id]]
  # ---- single rates: group 1 and group 2 of every data set ----
  for (grp in 1:2) {
    x <- d[[paste0("x", grp)]]; t <- d[[paste0("t", grp)]]; study <- factor(seq_along(x)); off <- log(t)
    for (nq in c(7, 1, 21)) {
      res <- suppressWarnings(rma.glmm(measure = "IRLN", xi = x, ti = t, nAGQ = nq))
      mk <- function(tight) suppressWarnings(suppressMessages(glmer(x ~ 1 + (1 | study), offset = off, family = poisson, nAGQ = nq, devFunOnly = TRUE, control = tight)))
      rf <- refine_tight(mk, c(sqrt(res$tau2), c(res$beta)))
      one <- list(set = id, kind = "single", group = grp, model = "IRLN", nAGQ = nq, x = vec(x), t = vec(t), metafor = report(res),
        independent = indep(ll_single(x, t, nq), rf$par, 2, 1, nq != 21),
        refined = list(beta = rf$par[2], se = sqrt(rf$cov[2, 2]), tau2 = rf$par[1]^2, deviance = rf$deviance, gradient = vec(rf$gradient),
          devianceAtMetafor = rf$atStart, tolPwrss = rf$tolPwrss))
      if (nq == 7) {
        mr <- suppressWarnings(metarate(x, t, method = "GLMM"))
        one$meta <- list(TE.random = mr$TE.random, seTE.random = mr$seTE.random, tau2 = mr$tau2, TE.common = mr$TE.common, seTE.common = mr$seTE.common)
        rt <- suppressWarnings(rma.glmm(measure = "IRLN", xi = x, ti = t, test = "t", level = 90))
        one$metaforT90 <- report(rt)
      }
      cases[[length(cases) + 1]] <- one
    }
  }
  # ---- rate ratios ----
  keep <- !(d$x1 == 0 & d$x2 == 0); k <- sum(keep)
  x1 <- d$x1[keep]; x2 <- d$x2[keep]; t1 <- d$t1[keep]; t2 <- d$t2[keep]
  y <- c(rbind(x1, x2)); off <- log(c(rbind(t1, t2))); study <- factor(rep(seq_len(k), each = 2)); group1 <- rep(c(1, 0), k); group <- rep(c(0.5, -0.5), k)
  for (model in c("UM.FS", "CM.EL", "UM.RS")) for (nq in if (model == "UM.RS") 1 else c(7, 1)) {
    res <- suppressWarnings(rma.glmm(measure = "IRR", x1i = d$x1, t1i = d$t1, x2i = d$x2, t2i = d$t2, model = model, nAGQ = nq))
    if (model == "UM.FS") {
      mk <- function(tight) suppressWarnings(suppressMessages(glmer(y ~ -1 + group1 + study + (group - 1 | study), offset = off, family = poisson, nAGQ = nq, devFunOnly = TRUE, control = tight)))
      fe <- suppressWarnings(suppressMessages(fixef(glmer(y ~ -1 + group1 + study + (group - 1 | study), offset = off, family = poisson, nAGQ = nq))))
      start <- c(sqrt(res$tau2), fe); rf <- refine_tight(mk, start); ib <- 2; it <- 1
    } else if (model == "CM.EL") {
      st <- factor(seq_len(k)); offc <- log(t1 / t2)
      mk <- function(tight) suppressWarnings(suppressMessages(glmer(cbind(x1, x2) ~ 1 + (1 | st), offset = offc, family = binomial, nAGQ = nq, devFunOnly = TRUE, control = tight)))
      start <- c(sqrt(res$tau2), c(res$beta)); rf <- refine_tight(mk, start); ib <- 2; it <- 1
    } else {
      const <- rep(1, 2 * k)
      fitr <- suppressWarnings(suppressMessages(glmer(y ~ -1 + group1 + const + (group || study), offset = off, family = poisson, nAGQ = 1)))
      mk <- function(tight) suppressWarnings(suppressMessages(glmer(y ~ -1 + group1 + const + (group || study), offset = off, family = poisson, nAGQ = 1, devFunOnly = TRUE, control = tight)))
      start <- c(getME(fitr, "theta"), fixef(fitr)); rf <- refine_tight(mk, start); ib <- 3; it <- 2
    }
    fn <- switch(model, UM.FS = ll_umfs(x1, t1, x2, t2, nq), CM.EL = ll_cmel(x1, t1, x2, t2, nq), UM.RS = ll_umrs(x1, t1, x2, t2, nq))
    one <- list(set = id, kind = "ratio", model = model, nAGQ = nq, x1 = vec(d$x1), t1 = vec(d$t1), x2 = vec(d$x2), t2 = vec(d$t2), metafor = report(res),
      independent = indep(fn, unname(rf$par), ib, it, !(model == "UM.FS" && k > 6)),
      waldIndependent = if (model == "UM.RS" && all(x1 > 0) && all(x2 > 0) && k <= 6) wald_umrs(x1, t1, x2, t2) else NULL,
      refined = list(beta = unname(rf$par[ib]), se = sqrt(rf$cov[ib, ib]), tau2 = unname(rf$par[it]^2), deviance = rf$deviance, gradient = vec(rf$gradient),
        devianceAtMetafor = rf$atStart, tolPwrss = rf$tolPwrss, sigma2 = if (model == "UM.RS") unname(rf$par[1]^2) else NA))
    if (nq == 7 || model == "UM.RS") {
      mi <- suppressWarnings(metainc(d$x1, d$t1, d$x2, d$t2, method = "GLMM", model.glmm = model))
      one$meta <- list(TE.random = mi$TE.random, seTE.random = mi$seTE.random, tau2 = mi$tau2, TE.common = mi$TE.common, seTE.common = mi$seTE.common)
    }
    cases[[length(cases) + 1]] <- one
  }
}

res <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), lme4 = as.character(packageVersion("lme4")),
  meta = as.character(packageVersion("meta")), numDeriv = as.character(packageVersion("numDeriv")), metadat = as.character(packageVersion("metadat"))),
  sets = lapply(sets, function(s) list(study = vec(s$study), x1 = vec(s$x1), t1 = vec(s$t1), x2 = vec(s$x2), t2 = vec(s$t2))),
  cases = cases)
out <- Sys.getenv("ALM_OUT", "rate-glmm-reference.json")
writeLines(to_json(res), out)
cat("wrote", out, "with", length(cases), "cases\n")
