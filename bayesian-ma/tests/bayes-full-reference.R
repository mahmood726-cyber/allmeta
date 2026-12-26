# Independent base-R reference for the "Full Bayesian (integrate over tau)"
# engine (bayesian-ma/bayes-full.js). bayesmeta is not installable in the
# cloud webR session, so this script integrates the normal-normal
# random-effects posterior with stats::integrate() (adaptive QUADPACK on the
# tau scale) and stats::uniroot()/optimize(). The JS engine uses a different
# rule (composite Gauss-Legendre in log tau), so agreement is a real check.
#
# Model (Roever 2020, J Stat Softw 93(6)): y_i ~ N(theta_i, sigma_i^2),
# theta_i ~ N(mu, tau^2), tau ~ p(tau), mu ~ N(m0, s0^2) or flat.
#
# Run from bayesian-ma/tests:   Rscript bayes-full-reference.R
# (cloud: NODE_PATH=~/rh/stub node ~/rh/run.js bayes-full-reference.R)
# Writes fixtures/bayes-full-reference.json. Needs metafor (for escalc and
# the dat.bcg / dat.normand1999 data); no other package.
# Shrinkage modes and shortest intervals are computed only for k <= 3 (speed).
# Set BF_ONLY <- "<dataset>" (and optionally BF_PRIORS <- c(<types>)) before
# source() to run a subset; the parts are then concatenated in dataset order.
suppressPackageStartupMessages(library(metafor))

RT <- 1e-10
SC <- 1   # scale of the current dataset (set in fit_ref)
# integral of g over tau-segments br, done in u = log(tau) on a finite range
# (tau from SC*e^-40 to SC*e^80; the omitted ends carry < 1e-17 of the mass
# for every prior/model here, and divergent moments are flagged, not integrated)
integ <- function(g, br) {
  s <- 0
  ub <- log(br); ub[ub == -Inf] <- log(SC) - 40; ub[ub == Inf] <- log(SC) + 80
  h <- function(u) { x <- exp(u); r <- g(x) * x; r[!is.finite(r)] <- 0; r }
  for (j in seq_len(length(ub) - 1)) {
    if (ub[j + 1] <= ub[j]) next
    r <- tryCatch(integrate(h, ub[j], ub[j + 1], rel.tol = RT, abs.tol = 0, subdivisions = 2000L)$value,
                  error = function(e) integrate(h, ub[j], ub[j + 1], rel.tol = 1e-8, abs.tol = 0, subdivisions = 4000L)$value)
    s <- s + r
  }
  s
}

# ---- tau priors: list(logd = log density (normalised if proper), tail = a
#      with p(tau) ~ tau^-a, upper = support end, proper = TRUE/FALSE)
mk_prior <- function(type, par, sigma) {
  k <- length(sigma); s2 <- sigma^2
  switch(type,
    halfnormal = list(logd = function(t) log(2) + dnorm(t, 0, par$scale, log = TRUE), tail = Inf, upper = Inf, proper = TRUE),
    halfcauchy = list(logd = function(t) log(2) + dcauchy(t, 0, par$scale, log = TRUE), tail = 2, upper = Inf, proper = TRUE),
    halft = list(logd = function(t) log(2) + dt(t / par$scale, par$df, log = TRUE) - log(par$scale), tail = par$df + 1, upper = Inf, proper = TRUE),
    uniform = list(logd = function(t) ifelse(t <= par$upper, -log(par$upper), -Inf), tail = Inf, upper = par$upper, proper = TRUE),
    exponential = list(logd = function(t) dexp(t, par$rate, log = TRUE), tail = Inf, upper = Inf, proper = TRUE),
    lognormal = list(logd = function(t) ifelse(t > 0, dlnorm(pmax(t, 1e-300), par$meanlog, par$sdlog, log = TRUE), -Inf), tail = Inf, upper = Inf, proper = TRUE),
    jeffreys = list(logd = function(t) 0.5 * log(rowSums((t / outer(t^2, s2, "+"))^2)), tail = 1, upper = Inf, proper = FALSE),
    dumouchel = {
      sh <- sqrt(k / sum(1 / s2))
      list(logd = function(t) log(sh) - 2 * log(sh + t), tail = 2, upper = Inf, proper = TRUE)
    },
    conventional = {
      u <- function(t) log(t) - 1.5 * rowMeans(log(outer(t^2, s2, "+")))
      lc <- log(integrate(function(t) exp(ifelse(t > 0, u(t), -Inf)), 0, Inf, rel.tol = RT)$value)
      list(logd = function(t) ifelse(t > 0, u(t) - lc, -Inf), tail = 2, upper = Inf, proper = TRUE)
    })
}

# ---- one full fit
fit_ref <- function(y, sigma, prior, muprior) {
  k <- length(y); v <- sigma^2
  flat <- is.null(muprior)
  cond <- function(t) {           # mu | tau, y  for a vector of tau
    W <- 1 / outer(t^2, v, "+")
    A <- rowSums(W); B <- as.vector(W %*% y)
    if (!flat) { A <- A + 1 / muprior$sd^2; B <- B + muprior$mean / muprior$sd^2 }
    list(m = B / A, s2 = 1 / A)
  }
  loglik <- function(t) {         # log p(y | tau), mu integrated out (closed form)
    V <- outer(t^2, v, "+"); W <- 1 / V
    A <- rowSums(W); B <- as.vector(W %*% y); Q <- as.vector(W %*% (y^2))
    ll <- -0.5 * rowSums(log(2 * pi * V)) - 0.5 * Q
    if (flat) ll + 0.5 * B^2 / A + 0.5 * log(2 * pi / A)
    else {
      A0 <- 1 / muprior$sd^2; m0 <- muprior$mean
      ll - 0.5 * log(2 * pi * muprior$sd^2) - 0.5 * (m0^2 * A0 - (B + m0 * A0)^2 / (A + A0)) + 0.5 * log(2 * pi / (A + A0))
    }
  }
  b <- prior$tail + (k - 1) + (if (flat) 0 else 1)   # tail exponent of p(tau|y)
  if (is.finite(prior$upper)) b <- Inf
  if (b <= 1) return(list(error = "improper posterior"))
  sc <- sqrt(mean(v)); SC <<- sc
  up <- prior$upper
  lgrid <- c(0, exp(seq(log(1e-6 * sc), log(min(up, 1e4 * sc)), length.out = 4000)))
  lf <- loglik(lgrid) + prior$logd(lgrid)
  C <- max(lf[is.finite(lf)]); tm <- lgrid[which.max(lf)]
  tm <- max(tm, 0.05 * sc)
  br <- sort(unique(c(0, tm * c(0.25, 0.5, 1, 2, 4, 16, 128, 1024), Inf)))
  if (is.finite(up)) br <- c(br[br < up], up)
  f <- function(t) { r <- exp(loglik(t) + prior$logd(t) - C); r[!is.finite(r)] <- 0; r }
  Z <- integ(f, br)
  dens <- function(t) f(t) / Z
  cdf <- function(t) if (t <= 0) 0 else if (t >= up) 1 else integ(dens, c(br[br < t], t))
  q <- function(p) uniroot(function(t) cdf(t) - p, c(0, if (is.finite(up)) up else tm), extendInt = "upX", tol = 1e-12)$root
  mom <- function(m) if (b > m + 1) integ(function(t) t^m * dens(t), br) else Inf
  tmean <- mom(1); t2 <- mom(2)
  tsd <- if (is.finite(t2)) sqrt(t2 - tmean^2) else Inf
  # tau mode
  o <- optimize(function(t) loglik(t) + prior$logd(t), c(0, min(up, br[length(br) - 1])), maximum = TRUE, tol = 1e-12)
  l0 <- loglik(0) + prior$logd(0)
  tmode <- if (is.finite(l0) && l0 >= o$objective) 0 else o$maximum
  # shortest 95% interval of a unimodal density: pdf(q(p)) = pdf(q(p + 0.95))
  # (bracket p in [eps, 0.05 - eps]; eps = 1e-12 for tau, 1e-3 for the normal
  #  mixtures, whose far-tail quantiles are slow and never optimal there)
  shortest <- function(qf, pf, lo0, eps = 1e-12) {
    if (lo0) return(c(0, qf(0.95)))
    h <- function(p) pf(qf(p + 0.95)) - pf(qf(p))
    h0 <- h(eps); h1 <- h(0.05 - eps)
    p <- if (h0 <= 0) 0 else if (h1 >= 0) 0.05 else uniroot(h, c(eps, 0.05 - eps), f.lower = h0, f.upper = h1, tol = 1e-11)$root
    c(qf(p), qf(p + 0.95))
  }
  tau <- list(mode = tmode, median = q(0.5), mean = tmean, sd = tsd,
              lower = q(0.025), upper = q(0.975))
  ts <- shortest(q, dens, tmode == 0)
  tau$slower <- ts[1]; tau$supper <- ts[2]

  # ---- normal mixtures over tau: mean function mf(t), variance vf(t)
  # finite1 / finite2: whether the mean / SD exist (analytic tail argument:
  # under a flat mu prior sd(mu | tau) ~ tau / sqrt(k), so E[mu] needs b > 2,
  # SD(mu) b > 3; the predictive likewise). A missing moment is written as
  # "Infinity" in the fixture (= does not exist; the engine returns null).
  mixture <- function(mf, vf, finite1, finite2, full = TRUE) {
    mpdf <- function(x) integ(function(t) dnorm(x, mf(t), sqrt(vf(t))) * dens(t), br)
    mcdf <- function(x) integ(function(t) pnorm((x - mf(t)) / sqrt(vf(t))) * dens(t), br)
    mean <- if (finite1) integ(function(t) mf(t) * dens(t), br) else Inf
    ctr <- if (finite1) mean else mf(q(0.5))
    sd <- if (finite1 && finite2) sqrt(integ(function(t) (vf(t) + mf(t)^2) * dens(t), br) - mean^2) else Inf
    sp <- sqrt(integ(function(t) pmin(vf(t), 1e300) * dens(t), c(0, q(0.5))))
    mq <- function(p) uniroot(function(x) mcdf(x) - p, ctr + c(-1, 1) * sp, extendInt = "yes", tol = 1e-12)$root
    lo <- mq(0.025); hi <- mq(0.975)
    md <- NA; sh <- c(NA, NA)
    if (full) {
      md <- optimize(mpdf, c(lo, hi), maximum = TRUE, tol = 1e-11)$maximum
      sh <- shortest(mq, mpdf, FALSE, 1e-3)
    }
    list(mode = md, median = mq(0.5), mean = mean, sd = sd, lower = lo, upper = hi,
         slower = sh[1], supper = sh[2], pdf = mpdf)
  }
  mu <- mixture(function(t) cond(t)$m, function(t) cond(t)$s2, flat == FALSE || b > 2, flat == FALSE || b > 3)
  pred <- mixture(function(t) cond(t)$m, function(t) cond(t)$s2 + t^2, b > 2, b > 3)
  shr <- lapply(seq_len(k), function(i) {
    mixture(function(t) { cc <- cond(t); (y[i] * t^2 + cc$m * v[i]) / (v[i] + t^2) },
            function(t) { cc <- cond(t); v[i] * t^2 / (v[i] + t^2) + (v[i] / (v[i] + t^2))^2 * cc$s2 }, TRUE, TRUE, k <= 3)
  })
  # Bayes factors (H0 / H1) and marginal likelihood (proper priors only)
  bf_tau <- NA; bf_mu <- NA; logml <- NA
  if (prior$proper) {
    bf_tau <- exp(loglik(0) - C) / Z     # p(y|tau=0)/p(y): mu-prior constant cancels
    if (!flat) {
      logml <- C + log(Z)
      l0 <- function(t) sapply(t, function(x) sum(dnorm(y, 0, sqrt(v + x^2), log = TRUE)))
      bf_mu <- integ(function(t) { r <- exp(l0(t) + prior$logd(t) - C); r[!is.finite(r)] <- 0; r }, br) / Z
    }
  }
  strip <- function(m) m[c("mode", "median", "mean", "sd", "lower", "upper", "slower", "supper")]
  list(tau = tau, mu = strip(mu), pred = strip(pred), shrink = lapply(shr, strip),
       bf_tau0 = bf_tau, bf_mu0 = bf_mu, logml = logml,
       cdf_tau1 = cdf(tau$median * 1.5), pdf_mu = mu$pdf(mu$median))
}

# ---- datasets
bcg <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
nor <- escalc(measure = "MD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999)
datasets <- list(
  k2 = list(y = c(-0.6, 0.1), se = c(0.3, 0.45), s = 0.5),
  k3 = list(y = c(0.2, -0.3, 0.7), se = c(0.1, 0.2, 0.4), s = 0.5),
  highhet = list(y = c(-1.6, -0.2, 0.9, 2.1, 0.3), se = c(0.2, 0.25, 0.3, 0.22, 0.4), s = 1),
  app_example = list(y = c(-0.12, -0.45, -0.18, -0.34, 0.05, -0.22), se = c(0.20, 0.22, 0.18, 0.15, 0.25, 0.16), s = 0.5),
  bcg = list(y = as.numeric(bcg$yi), se = sqrt(as.numeric(bcg$vi)), s = 0.5),
  normand1999 = list(y = as.numeric(nor$yi), se = sqrt(as.numeric(nor$vi)), s = 10)
)
priorset <- function(s) list(
  list(type = "halfnormal", par = list(scale = s)),
  list(type = "halfcauchy", par = list(scale = s)),
  list(type = "halft", par = list(scale = s, df = 3)),
  list(type = "uniform", par = list(upper = 4 * s)),
  list(type = "exponential", par = list(rate = 1 / s)),
  list(type = "lognormal", par = list(meanlog = log(s), sdlog = 1)),
  list(type = "jeffreys", par = list()),
  list(type = "dumouchel", par = list()),
  list(type = "conventional", par = list()))

# ---- hand-written JSON (jsonlite is not available in webR)
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else if (is.infinite(x)) (if (x > 0) "\"Infinity\"" else "\"-Infinity\"") else formatC(x, digits = 17, format = "g")
js <- function(x) {
  if (is.list(x)) {
    if (!is.null(names(x))) paste0("{", paste0("\"", names(x), "\":", vapply(x, js, ""), collapse = ","), "}")
    else paste0("[", paste(vapply(x, js, ""), collapse = ","), "]")
  } else if (is.character(x)) {
    if (length(x) == 1) paste0("\"", x, "\"") else paste0("[", paste0("\"", x, "\"", collapse = ","), "]")
  } else if (length(x) == 1) num(x) else paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
}

cases <- list()
only <- if (exists("BF_ONLY")) BF_ONLY else ""
for (dn in names(datasets)) {
  d <- datasets[[dn]]
  if (nzchar(only) && dn != only) next
  for (pr in priorset(d$s)) for (mp in list(NULL, list(mean = 0, sd = 4 * d$s))) {
    if (exists("BF_PRIORS") && !(pr$type %in% BF_PRIORS)) next
    t0 <- Sys.time()
    P <- mk_prior(pr$type, pr$par, d$se)
    r <- tryCatch(fit_ref(d$y, d$se, P, mp), error = function(e) list(error = conditionMessage(e)))
    cases[[length(cases) + 1]] <- list(dataset = dn, y = d$y, se = d$se,
      tauPrior = c(list(type = pr$type), pr$par),
      muPrior = if (is.null(mp)) list(type = "flat") else list(type = "normal", mean = mp$mean, sd = mp$sd),
      result = r)
    cat(dn, pr$type, if (is.null(mp)) "flat" else "normal",
        if (!is.null(r$error)) paste("ERROR", r$error) else sprintf("mu=%.6f tau=%.6f", r$mu$median, r$tau$median),
        sprintf("%.1fs", as.numeric(Sys.time() - t0, units = "secs")), "\n")
  }
}
out <- list(generator = "bayesian-ma/tests/bayes-full-reference.R",
            R = R.version.string, metafor = as.character(packageVersion("metafor")),
            note = "Independent base-R integrate()/uniroot()/optimize() reference; slower/supper = shortest 95% interval; lower/upper = equal-tailed 95%; bf_* = Bayes factor H0:H1.",
            cases = cases)
fn <- if (nzchar(only)) paste0("fixtures/bayes-full-reference-", only, if (exists("BF_PRIORS")) paste0("-", BF_PRIORS[1]), ".json") else "fixtures/bayes-full-reference.json"
writeLines(js(out), fn)
cat("wrote", fn, length(cases), "cases\n")
