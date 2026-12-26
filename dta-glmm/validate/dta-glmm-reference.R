# Reference results for the allmeta page dta-glmm: bivariate binomial-normal model for diagnostic
# test accuracy (Chu and Cole 2006), exact binomial likelihood within studies:
#   TP_i ~ Binomial(diseased_i, expit(muA + a_i)),  TN_i ~ Binomial(healthy_i, expit(muB + b_i)),
#   (a_i, b_i) ~ bivariate normal(0, Sigma).
#
# For every data set this script saves
#   glmer       : lme4::glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study),
#                 family = binomial), which is the Laplace approximation (nAGQ = 1; lme4 cannot use
#                 more quadrature points with two random effects);
#   refined     : the optimum of lme4's own objective with its inner tolerance tightened and
#                 Newton refinement;
#   independent : the same marginal likelihood written out in plain R (no lme4): its value at the
#                 refined parameters for 1, 5 and 9 quadrature points per dimension, and (for the
#                 smaller sets) its own Newton optimum with standard errors.
# Parameters: (l11, l21, l22, muA, muB) with Sigma = L L', L = [l11 0; l21 l22] (lme4's theta).
#
# Run: Rscript dta-glmm-reference.R   (needs lme4, numDeriv, mada, metadat; writes dta-glmm-reference.json)
suppressPackageStartupMessages({ library(lme4); library(numDeriv); library(mada); library(metadat) })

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
  for (it in 1:40) {
    g <- grad(fn, par, method.args = list(r = 6)); H <- hessian(fn, par, method.args = list(r = 6))
    if (max(abs(g)) < 1e-9) break
    step <- tryCatch(solve(H, g), error = function(e) NULL); if (is.null(step)) break
    f <- 1; f0 <- fn(par)
    repeat { new <- par - f * step; f1 <- tryCatch(fn(new), error = function(e) -Inf); if (is.finite(f1) && f1 >= f0 - 1e-12) break; f <- f / 2; if (f < 1e-10) break }
    if (f < 1e-10) break
    par <- new
  }
  H <- hessian(fn, par, method.args = list(r = 6))
  list(par = par, logLik = fn(par), gradient = grad(fn, par, method.args = list(r = 6)), cov = tryCatch(solve(-H), error = function(e) matrix(NA, length(par), length(par))))
}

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
# lme4 stops its inner iteration at tolPwrss = 1e-7, which leaves noise in the Laplace deviance;
# the refined optimum uses the tightest inner tolerance that lme4 accepts.
refine_tight <- function(mk, par) {
  for (tol in c(1e-11, 1e-10, 1e-9, 1e-8)) {
    r <- tryCatch({ dev <- mk(glmerControl(tolPwrss = tol, check.nobs.vs.nRE = "ignore")); out <- refine(dev, par); out$atStart <- dev(par); out$tolPwrss <- tol; out }, error = function(e) NULL)
    if (!is.null(r)) return(r)
  }
  NULL
}

ll_indep <- function(d, nq) function(par) {
  Z <- matrix(c(par[1], par[2], 0, par[3]), 2, 2); s <- 0
  for (i in seq_len(nrow(d))) s <- s + cluster_ll("binomial", c(d$TP[i], d$TN[i]), c(d$TP[i] + d$FN[i], d$FP[i] + d$TN[i]), c(par[4], par[5]), Z, nq)
  s
}
newton_light <- function(fn, par, maxit = 8) {
  for (it in seq_len(maxit)) {
    g <- grad(fn, par, method.args = list(r = 4)); H <- hessian(fn, par, method.args = list(r = 4))
    if (max(abs(g)) < 1e-8) break
    step <- tryCatch(solve(H, g), error = function(e) NULL); if (is.null(step)) break
    f <- 1; f0 <- fn(par)
    repeat { new <- par - f * step; f1 <- tryCatch(fn(new), error = function(e) -Inf); if (is.finite(f1) && f1 >= f0 - 1e-12) break; f <- f / 2; if (f < 1e-10) break }
    if (f < 1e-10) break
    par <- new
  }
  H <- hessian(fn, par, method.args = list(r = 4))
  list(par = vec(par), logLik = fn(par), gradient = vec(grad(fn, par, method.args = list(r = 4))), cov = vec(tryCatch(solve(-H), error = function(e) matrix(NA, 5, 5))))
}

run_set <- function(id, d, newton1 = TRUE, newton5 = FALSE) {
  k <- nrow(d)
  long <- data.frame(study = factor(rep(seq_len(k), each = 2)), sens = rep(c(1, 0), k), spec = rep(c(0, 1), k),
    true = c(rbind(d$TP, d$TN)), n = c(rbind(d$TP + d$FN, d$FP + d$TN)))
  long <- long[long$n > 0, ]
  # A study with no diseased or no non-diseased participants gives one row only. lme4 then stops by default
  # ("number of observations < number of random effects"); the check is switched off, the model is still identified.
  msgs <- character(0)
  fit <- withCallingHandlers(glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study), data = long, family = binomial,
    control = glmerControl(check.nobs.vs.nRE = "ignore")),
    warning = function(w) { msgs <<- c(msgs, conditionMessage(w)); invokeRestart("muffleWarning") }, message = function(m) { msgs <<- c(msgs, trimws(conditionMessage(m))); invokeRestart("muffleMessage") })
  msgs <- c(msgs, unlist(fit@optinfo$conv$lme4$messages))
  vc <- VarCorr(fit)$study; V <- as.matrix(vcov(fit))
  gl <- list(oneRowStudies = sum(table(long$study) == 1), warnings = vec(gsub("[\r\n]+", " ", unique(as.character(msgs)))), fixef = vec(fixef(fit)), se = vec(sqrt(diag(V))), covFixed = V[1, 2], theta = vec(getME(fit, "theta")),
    varSens = vc[1, 1], varSpec = vc[2, 2], cov = vc[1, 2], corr = attr(vc, "correlation")[1, 2], logLik = as.numeric(logLik(fit)), deviance = -2 * as.numeric(logLik(fit)),
    AIC = AIC(fit), BIC = BIC(fit))
  start <- c(getME(fit, "theta"), fixef(fit))
  mk <- function(tight) suppressWarnings(suppressMessages(glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study), data = long, family = binomial, devFunOnly = TRUE, control = tight)))
  rf <- refine_tight(mk, start)
  par0 <- if (is.null(rf)) unname(start) else unname(rf$par)
  refined <- if (is.null(rf)) NULL else list(par = vec(rf$par), deviance = rf$deviance, gradient = vec(rf$gradient), cov = vec(rf$cov), devianceAtGlmer = rf$atStart, tolPwrss = rf$tolPwrss)
  ind <- list(at = vec(par0), logLik1 = ll_indep(d, 1)(par0), logLik5 = ll_indep(d, 5)(par0), logLik9 = ll_indep(d, 9)(par0),
    atGlmer = vec(unname(start)), logLik1AtGlmer = ll_indep(d, 1)(unname(start)))
  if (newton1) ind$optimum1 <- newton_light(ll_indep(d, 1), par0)
  if (newton5) ind$optimum5 <- newton_light(ll_indep(d, 5), par0)
  cat("done", id, "k", k, "\n")
  list(id = id, k = k, glmer = gl, refined = refined, independent = ind)
}

mk <- function(dd, lab = NULL) data.frame(study = if (is.null(lab)) paste0("Study ", seq_len(nrow(dd))) else as.character(lab), TP = dd$TP, FN = dd$FN, FP = dd$FP, TN = dd$TN, stringsAsFactors = FALSE)
data(AuditC); data(Dementia); data(IAQ); data(SAQ); data(skin_tests)
# dat.kearon1998: two studies report no counts at all (left out) and two report one group only
# (the missing group is entered with 0 participants and contributes nothing to the likelihood).
ke <- dat.kearon1998
ke$fn <- ke$np - ke$tp; ke$fp <- ke$nn - ke$tn
ke <- ke[!(is.na(ke$tp) & is.na(ke$tn)), ]
for (cl in c("tp", "fn", "fp", "tn")) ke[[cl]][is.na(ke[[cl]])] <- 0
sets <- list(
  AuditC = mk(AuditC),
  Dementia = mk(Dementia),
  IAQ = mk(IAQ),
  SAQ = mk(SAQ),
  skin_tests = mk(skin_tests),
  kearon1998 = mk(data.frame(TP = ke$tp, FN = ke$fn, FP = ke$fp, TN = ke$tn), paste0(ke$study, " ", ke$year, " (", ke$patients, ", row ", ke$id, ")")),
  sparse = mk(data.frame(TP = c(12, 8, 20, 5, 9, 15, 7, 11, 6), FN = c(0, 2, 3, 0, 1, 4, 0, 2, 1), FP = c(1, 0, 4, 2, 0, 6, 1, 3, 0), TN = c(30, 25, 41, 18, 22, 60, 15, 28, 19))))
cases <- list(
  run_set("AuditC", sets$AuditC, TRUE, TRUE),
  run_set("sparse", sets$sparse, TRUE, TRUE),
  run_set("IAQ", sets$IAQ, TRUE, FALSE),
  run_set("SAQ", sets$SAQ, TRUE, FALSE),
  run_set("skin_tests", sets$skin_tests, TRUE, FALSE),
  run_set("Dementia", sets$Dementia, TRUE, FALSE),
  run_set("kearon1998", sets$kearon1998, FALSE, FALSE))
out <- list(versions = list(R = R.version.string, lme4 = as.character(packageVersion("lme4")), numDeriv = as.character(packageVersion("numDeriv")), mada = as.character(packageVersion("mada")), metadat = as.character(packageVersion("metadat"))),
  sets = lapply(sets, function(s) list(study = vec(s$study), TP = vec(s$TP), FN = vec(s$FN), FP = vec(s$FP), TN = vec(s$TN))), cases = cases)
writeLines(to_json(out), Sys.getenv("ALM_OUT", "dta-glmm-reference.json"))
cat("wrote", length(cases), "cases\n")
