# HTA Pro survival-curve fitting (HTA/src/engine/survival.js): R reference.
#
# The page rebuilds grouped patient data from Kaplan-Meier points and fits six parametric curves by
# maximum likelihood.  flexsurv and survival are not available in the bundled webR, so this is an
# independent R implementation (said plainly: not a package call):
#   * the grouped data are rebuilt by the page's stated rule (events = round(at risk x drop in survival),
#     censoring from at-risk numbers when given, everyone still at risk censored at the last point);
#   * each likelihood is written with base-R densities (dexp, dweibull, dlnorm, dgamma/pgamma for the
#     generalised gamma in the Prentice/flexsurv form, closed forms for log-logistic and Gompertz) and
#     maximised with optim(BFGS) from several starts, then nlminb; the exponential has a closed form.
#   Parameterisations (the page's): exponential S = exp(-lambda t); Weibull S = exp(-(lambda t)^gamma);
#   log-normal (mu, sigma); log-logistic S = 1/(1 + (lambda t)^gamma); Gompertz h = b exp(a t);
#   generalised gamma (mu, sigma, Q) as flexsurv::dgengamma.
# Also a table of S(t), f(t) for fixed parameters.
# Run:  Rscript hta-survival-r-validation.R > hta-survival-r-validation.json
set.seed(60606)
num <- function(x) { x <- as.numeric(x); s <- formatC(x, digits = 17, format = "g"); s[!is.finite(x)] <- "null"; trimws(s) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")

# ---- densities and survival functions ----
S_gg <- function(t, mu, sigma, Q) { if (Q == 0) return(plnorm(t, mu, sigma, lower.tail = FALSE)); g <- exp(Q * (log(t) - mu) / sigma) / Q^2; pgamma(g, 1 / Q^2, lower.tail = Q < 0) }
logf_gg <- function(t, mu, sigma, Q) { if (Q == 0) return(dlnorm(t, mu, sigma, log = TRUE)); g <- exp(Q * (log(t) - mu) / sigma) / Q^2
  dgamma(g, 1 / Q^2, log = TRUE) + log(g) + log(abs(Q)) - log(sigma * t) }
fam <- list(
  exponential = list(logf = function(t, p) dexp(t, p[1], log = TRUE), logS = function(t, p) -p[1] * t),
  weibull     = list(logf = function(t, p) dweibull(t, shape = p[2], scale = 1 / p[1], log = TRUE), logS = function(t, p) -(p[1] * t)^p[2]),
  lognormal   = list(logf = function(t, p) dlnorm(t, p[1], p[2], log = TRUE), logS = function(t, p) plnorm(t, p[1], p[2], lower.tail = FALSE, log.p = TRUE)),
  loglogistic = list(logf = function(t, p) log(p[2]) + log(p[1]) + (p[2] - 1) * log(p[1] * t) - 2 * log1p((p[1] * t)^p[2]), logS = function(t, p) -log1p((p[1] * t)^p[2])),
  gompertz    = list(logf = function(t, p) log(p[2]) + p[1] * t - (p[2] / p[1]) * expm1(p[1] * t), logS = function(t, p) -(p[2] / p[1]) * expm1(p[1] * t)),
  gamma       = list(logf = function(t, p) logf_gg(t, p[1], p[2], p[3]), logS = function(t, p) log(S_gg(t, p[1], p[2], p[3]))))
# optimiser scale -> natural parameters
nat <- list(exponential = function(q) exp(q), weibull = function(q) exp(q), lognormal = function(q) c(q[1], exp(q[2])),
            loglogistic = function(q) exp(q), gompertz = function(q) c(q[1], exp(q[2])), gamma = function(q) c(q[1], exp(q[2]), q[3]))
loglik <- function(name, p, t, d, cn) {
  v <- sum(d[d > 0] * fam[[name]]$logf(t[d > 0], p)) + sum(cn[cn > 0] * fam[[name]]$logS(t[cn > 0], p))
  if (is.finite(v)) v else -1e300
}
mle <- function(name, t, d, cn) {
  if (name == "exponential") { lam <- sum(d) / sum(t * (d + cn)); return(list(par = lam, ll = loglik(name, lam, t, d, cn))) }
  lam0 <- log(sum(d) / sum(t * (d + cn))); lt <- log(rep(t, d)); m0 <- mean(lt); s0 <- log(max(sd(lt), 0.05))
  starts <- switch(name,
    weibull = list(c(lam0, 0), c(lam0, 0.7), c(lam0, -0.5)), loglogistic = list(c(-m0, 0), c(-m0, 0.7), c(lam0, 0.3)),
    lognormal = list(c(m0, s0), c(m0 + 0.3, s0 + 0.3)), gompertz = list(c(0.01, lam0), c(0.1, lam0 - 1), c(-0.01, lam0)),
    gamma = list(c(m0, s0, 0.1), c(-lam0, 0, 1), c(m0, s0, -0.5), c(m0 + 0.3, s0 + 0.3, 0.5), c(-lam0, -0.5, 1.5),
                 c(-lam0, -1.1, 3), c(-lam0, -1.6, 5), c(m0, s0 - 1.1, -3), c(m0, s0 - 2.3, -10)))
  best <- NULL
  for (st in starts) {
    f <- function(q) { v <- suppressWarnings(-loglik(name, nat[[name]](q), t, d, cn)); if (is.finite(v)) v else 1e300 }
    o <- tryCatch(optim(st, f, method = "BFGS", control = list(reltol = 1e-15, maxit = 2000)), error = function(e) NULL); if (is.null(o)) next
    o2 <- tryCatch(nlminb(o$par, f, control = list(rel.tol = 1e-15, x.tol = 1e-12, iter.max = 2000, eval.max = 5000)), error = function(e) NULL)
    cand <- if (!is.null(o2) && o2$objective <= o$value) list(par = o2$par, v = o2$objective) else list(par = o$par, v = o$value)
    for (round in 1:8) {                                 # polish: simplex, then quasi-Newton, until neither improves
      nmr <- tryCatch(optim(cand$par, f, method = "Nelder-Mead", control = list(reltol = 1e-15, maxit = 5000)), error = function(e) NULL)
      if (is.null(nmr)) break
      bf <- tryCatch(optim(nmr$par, f, method = "BFGS", control = list(reltol = 1e-15, maxit = 2000)), error = function(e) nmr)
      better <- if (bf$value <= nmr$value) bf else nmr
      if (!(cand$v - better$value > 1e-11 * max(1, abs(cand$v)))) { if (better$value < cand$v) cand <- list(par = better$par, v = better$value); break }
      cand <- list(par = better$par, v = better$value)
    }
    if (is.null(best) || cand$v < best$v) best <- cand
  }
  list(par = nat[[name]](best$par), ll = -best$v)
}
rebuild <- function(time, surv, N, atrisk) {
  risk <- N; tt <- dd <- cc <- numeric(0)
  for (i in seq_along(time)) {
    prev <- if (i > 1) surv[i - 1] else 1
    ratio <- if (prev > 0) surv[i] / prev else 0
    ev <- floor(risk * (1 - ratio) + 0.5); cn <- 0
    if (!is.null(atrisk) && i > 1) cn <- max(0, atrisk[i - 1] - atrisk[i] - ev)
    if (ev > 0 || cn > 0) { tt <- c(tt, time[i]); dd <- c(dd, ev); cc <- c(cc, cn) }
    risk <- max(0, risk - ev - cn)
  }
  if (risk > 0) { if (length(tt) && tt[length(tt)] == time[length(time)]) cc[length(cc)] <- cc[length(cc)] + risk else { tt <- c(tt, time[length(time)]); dd <- c(dd, 0); cc <- c(cc, risk) } }
  list(t = tt, d = dd, c = cc)
}

names6 <- c("exponential", "weibull", "lognormal", "loglogistic", "gompertz", "gamma")
out <- character(0)
for (i in 1:36) {
  truth <- c("weibull", "lognormal", "loglogistic", "gompertz", "gamma", "exponential")[1 + i %% 6]
  K <- sample(10:24, 1); med <- runif(1, 6, 30)
  tmax <- med * if (i %% 3 == 0) runif(1, 0.6, 1.1) else runif(1, 2, 4)        # every third curve stops while many patients are alive
  time <- round(tmax * (1:K) / K, 2)
  S <- switch(truth,
    exponential = exp(-log(2) * time / med),
    weibull = { g <- runif(1, 0.6, 2.5); exp(-log(2) * (time / med)^g) },
    lognormal = plnorm(time, log(med), runif(1, 0.4, 1.2), lower.tail = FALSE),
    loglogistic = { g <- runif(1, 1.2, 3.5); 1 / (1 + (time / med)^g) },
    gompertz = { a <- runif(1, 0.02, 0.12); b <- log(2) * a / expm1(a * med); exp(-(b / a) * expm1(a * time)) },
    gamma = S_gg(time, log(med), runif(1, 0.4, 1), runif(1, -0.8, 1.6)))
  surv <- round(S, 3)
  mode <- i %% 3                                          # 0: page default (100 patients, no at-risk numbers), 1: N given, 2: N and at-risk numbers
  N <- if (mode == 0) 100 else sample(c(60, 150, 300, 600), 1)
  atrisk <- if (mode == 2) pmax(0, round(N * surv * (1 - 0.35 * (1:K) / K))) else NULL
  g <- rebuild(time, surv, N, atrisk)
  fits <- sapply(names6, function(nm) {
    m <- mle(nm, g$t, g$d, g$c); k <- length(m$par)
    sprintf('"%s":{"par":%s,"ll":%s,"aic":%s,"bic":%s,"S":%s}', nm, arr(m$par), num(m$ll), num(-2 * m$ll + 2 * k), num(-2 * m$ll + k * log(sum(g$d + g$c))),
            arr(exp(fam[[nm]]$logS(time, m$par))))
  })
  out <- c(out, sprintf('{"id":"K%d","truth":"%s","time":%s,"survival":%s,"N":%s,"atrisk":%s,"rows":{"t":%s,"d":%s,"c":%s},%s}',
    i, truth, arr(time), arr(surv), if (mode == 0) "null" else num(N), if (is.null(atrisk)) "null" else arr(atrisk), arr(g$t), arr(g$d), arr(g$c), paste(fits, collapse = ",")))
}
# ---- function values for fixed parameters ----
fn <- character(0)
for (i in 1:60) {
  nm <- names6[1 + i %% 6]; t <- signif(exp(runif(6, log(0.05), log(60))), 6)
  p <- switch(nm, exponential = signif(runif(1, 0.01, 0.5), 6), weibull = signif(c(runif(1, 0.02, 0.4), runif(1, 0.4, 3)), 6), lognormal = signif(c(runif(1, 0.5, 3.5), runif(1, 0.3, 1.5)), 6),
    loglogistic = signif(c(runif(1, 0.02, 0.4), runif(1, 0.6, 4)), 6), gompertz = signif(c(runif(1, -0.05, 0.15), runif(1, 0.005, 0.1)), 6),
    gamma = signif(c(runif(1, 0.5, 3.5), runif(1, 0.3, 1.5), c(-1.5, -0.4, 0.3, 1, 2.2, 0.05, -0.05, 0, 0.7, 1.4)[1 + (i %/% 6) %% 10]), 6))
  fn <- c(fn, sprintf('{"dist":"%s","par":%s,"t":%s,"S":%s,"f":%s}', nm, arr(p), arr(t), arr(exp(fam[[nm]]$logS(t, p))), arr(exp(fam[[nm]]$logf(t, p)))))
}
cat('{"reference":"independent base-R implementation (optim/nlminb on base-R densities); flexsurv parameterisation for the generalised gamma","r_version":"', R.version.string,
    '",\n"cases":[\n', paste(out, collapse = ",\n"), '\n],\n"functions":[\n', paste(fn, collapse = ",\n"), '\n]}\n', sep = "")
