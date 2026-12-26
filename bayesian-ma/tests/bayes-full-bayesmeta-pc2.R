# Check the "Full Bayesian (integrate over tau)" fixture against the real
# bayesmeta package. bayesmeta is NOT available in the cloud webR session, so
# this script is for a local R with bayesmeta + jsonlite installed (pc2).
#
#   cd bayesian-ma/tests && Rscript bayes-full-bayesmeta-pc2.R
#
# It reads fixtures/bayes-full-reference.json (written by
# bayes-full-reference.R; the JS engine bayes-full.js is tested against that
# fixture to 1e-6 by bayes-full.test.cjs), refits every case with
# bayesmeta::bayesmeta() and prints, per case and quantity group, the largest
# scaled difference |fixture - bayesmeta| / scale (see below).
# Exit status 1 only on a genuine failure: a difference above tolerance, an NA
# from bayesmeta that is not an expected decline, or a bayesmeta error outside
# the known exceptions listed below.
#
# Tolerances (scaled differences):
#   tau     quantiles, mean, SD, Bayes factors: 1e-5 relative (max(1, |bm|));
#           bayesmeta integrates the tau posterior exactly with integrate().
#   tauS    shortest 95% tau interval: 1e-4 relative. bayesmeta finds it with
#           an optimiser; pc2 (bayesmeta 3.5) showed up to 1.91e-5.
#   mu      mu summaries: 1e-4 x max(1, |bm|, mu posterior scale), where the
#           scale is the mu posterior SD (or, when that does not exist,
#           width of the 95% interval / 3.92). bayesmeta approximates the mu
#           mixture on a DIRECT grid; pc2 showed interval ends off by ~3e-4
#           in normand1999 where the mu SD is ~9.
#   pred    predictive summaries: as mu, scaled by the predictive scale.
#   musd, predsd  the mu SD and predictive SD are NOT compared with bayesmeta's
#           grid values (pc2: up to 3.81e-3 off). They are compared, at 1e-5
#           relative, with the exact variance rule evaluated on bayesmeta's own
#           tau posterior (b$dposterior, integrated with integrate()):
#             var(mu)   = E[s2(tau)] + var(m(tau))
#             var(pred) = E[tau^2] + var(mu)
#           where m(tau), s2(tau) are the conjugate normal conditional mean
#           and variance of mu given tau (closed form). bayesmeta's own grid
#           value is printed as info.
#   shrink  mean, SD, median and 95% quantiles: 1e-4 relative.
#   mode    modes of tau, mu and the predictive: 1e-3 (bayesmeta finds them with
#           optimize() at its default ABSOLUTE tolerance of about 1.2e-4, so
#           its modes drift for small-scale outcomes; 24 Dec 2026 audit of
#           bayesmeta 3.5, finding 27).
#   Shrinkage MODES are not compared: bayesmeta 3.5 searches each study's mode
#           only between the 10% and 90% quantiles of the overall mean, so the
#           value is wrong for a study outside that range (same audit, finding
#           1; reproduced on pc2, R 4.6.0: y = 0,0,0,0,0,5 with SE 0.3 gives
#           2.26 where the density peaks at 4.93; 16 of 29 in
#           SidikJonkman2007). The number of bayesmeta shrinkage modes that
#           differ from the fixture by more than 0.01 posterior SD is printed
#           as information. The fixture's modes are checked against an
#           independent R quadrature in
#           hub/shared/tests/unit/bayesmeta-bench-a-bayesian-ma.test.mjs.
#
# Expected, not failures:
#   * tau = 0 Bayes factor under a flat (improper) mu prior: bayesmeta returns
#     NA because the mu prior is improper ("bayesmeta declines: improper mu
#     prior"). The app still shows it, with a note that it rests on the
#     improper prior's constant cancelling between H0 and H1.
#   * Known exceptions (bayesmeta errors "the integral is probably divergent"):
#       k2 jeffreys flat        retried with looser settings; tau quantiles
#                               compared (pc2: tau median 0.820563 matched)
#       normand1999 uniform normal  errors with every setting tried on pc2;
#                               unconfirmed against bayesmeta
#     Both are retried below with looser settings; if a retry runs, its tau
#     quantiles are compared at 1e-4.
suppressPackageStartupMessages({ library(bayesmeta); library(jsonlite) })
cat("bayesmeta", as.character(packageVersion("bayesmeta")), "\n")
fx <- fromJSON("fixtures/bayes-full-reference.json", simplifyVector = FALSE)
val <- function(x) if (is.null(x)) NA_real_ else if (identical(x, "Infinity")) Inf else if (identical(x, "-Infinity")) -Inf else as.numeric(x)
tauprior <- function(p) switch(p$type,
  halfnormal = function(t) dhalfnormal(t, scale = p$scale),
  halfcauchy = function(t) dhalfcauchy(t, scale = p$scale),
  halft = function(t) dhalft(t, df = p$df, scale = p$scale),
  uniform = function(t) dunif(t, 0, p$upper),
  exponential = function(t) dexp(t, rate = p$rate),
  lognormal = function(t) dlnorm(t, p$meanlog, p$sdlog),
  jeffreys = "Jeffreys", dumouchel = "DuMouchel", conventional = "conventional")
TOL <- c(tau = 1e-5, tauS = 1e-4, mu = 1e-4, pred = 1e-4, musd = 1e-5, predsd = 1e-5,
         shrink = 1e-4, mode = 1e-3, bf = 1e-5, retry = 1e-4)
KNOWN <- c("k2 jeffreys flat", "normand1999 uniform normal")
SETTINGS <- list(
  list(delta = 1e-4, epsilon = 1e-7),                       # main run
  list(),                                                   # bayesmeta defaults
  list(rel.tol.integrate = 1e-4, abs.tol.integrate = 0),
  list(delta = 0.05, epsilon = 1e-3, rel.tol.integrate = 1e-3, abs.tol.integrate = 0, tol.uniroot = 1e-3))
fit <- function(cs, set) {
  mp <- if (cs$muPrior$type == "flat") c(mean = NA, sd = NA) else c(mean = cs$muPrior$mean, sd = cs$muPrior$sd)
  tryCatch(do.call(bayesmeta, c(list(y = unlist(cs$y), sigma = unlist(cs$se),
                                     tau.prior = tauprior(cs$tauPrior), mu.prior = mp), set)),
           error = function(e) e)
}
# E[g(tau)] under bayesmeta's own tau posterior density
Etau <- function(b, g) {
  f <- function(t) { d <- b$dposterior(tau = t); ifelse(d > 0, g(t) * d, 0) }
  br <- c(0, sapply(c(0.5, 0.99), function(p) b$qposterior(tau.p = p)), Inf)
  sum(sapply(seq_len(length(br) - 1), function(i)
    integrate(f, br[i], br[i + 1], rel.tol = 1e-10, subdivisions = 1000L)$value))
}
# exact var(mu) from the tau posterior and the conjugate conditional moments
var_mu <- function(b, cs) {
  y <- unlist(cs$y); v <- unlist(cs$se)^2
  flat <- cs$muPrior$type == "flat"
  A0 <- if (flat) 0 else 1 / cs$muPrior$sd^2; m0 <- if (flat) 0 else cs$muPrior$mean
  cm <- function(t) sapply(t, function(tt) { w <- 1 / (v + tt^2); P <- A0 + sum(w); c(m = (A0 * m0 + sum(w * y)) / P, s2 = 1 / P) })
  E1 <- Etau(b, function(t) cm(t)["m", ])
  Etau(b, function(t) cm(t)["s2", ]) + Etau(b, function(t) (cm(t)["m", ] - E1)^2)
}
rel <- function(a, b, sc = 1) if (is.na(a) || is.na(b)) NA else if (is.infinite(a) || is.infinite(b)) (if (a == b) 0 else Inf) else abs(a - b) / max(1, abs(b), sc)
bad <- 0; nknown <- 0; ndecl <- 0
for (cs in fx$cases) {
  r <- cs$result
  id <- paste(cs$dataset, cs$tauPrior$type, cs$muPrior$type)
  flat <- cs$muPrior$type == "flat"
  if (!is.null(r$error)) { cat(sprintf("%-40s fixture refused: %s\n", id, r$error)); next }
  b <- fit(cs, SETTINGS[[1]])
  if (inherits(b, "error")) {
    msg <- conditionMessage(b)
    if (!(id %in% KNOWN)) { cat(sprintf("%-40s bayesmeta error: %s  FAIL\n", id, msg)); bad <- bad + 1; next }
    nknown <- nknown + 1
    out <- sprintf("%-40s KNOWN EXCEPTION, bayesmeta error: %s", id, msg)
    for (s in SETTINGS[-1]) {
      b2 <- fit(cs, s)
      if (inherits(b2, "error")) next
      qs <- tryCatch(b2$qposterior(tau.p = c(0.025, 0.5, 0.975)), error = function(e) rep(NA, 3))
      fxq <- c(val(r$tau$lower), val(r$tau$median), val(r$tau$upper))
      dd <- max(mapply(rel, fxq, qs))
      out <- sprintf("%s\n%-40s   retry (%s) ran: tau 2.5/50/97.5%% = %s vs fixture %s, max diff %.1e%s", out, "",
                     paste(names(s), unlist(s), sep = "=", collapse = ","), paste(format(qs, digits = 7), collapse = "/"),
                     paste(format(fxq, digits = 7), collapse = "/"), dd,
                     if (is.na(dd) || dd > TOL["retry"]) "  (above 1e-4: informational, settings loosened)" else "  ok")
      break
    }
    if (!grepl("retry", out)) out <- paste0(out, "\n", sprintf("%-40s   errors with every setting tried: unconfirmed against bayesmeta", ""))
    cat(out, "\n"); next
  }
  d <- list(); nonexist <- character(0); nmiss <- 0; info <- character(0)
  # fixture "Infinity" = the moment does not exist (analytic tail argument);
  # listed with bayesmeta's value for information, not compared.
  # An NA from bayesmeta counts as a failure (a comparison that did not run).
  add <- function(g, a, bm, sc = 1) {
    if (identical(a, "Infinity")) { nonexist <<- c(nonexist, sprintf("%s(bayesmeta %s)", g, format(bm, digits = 6))); return() }
    if (is.null(a)) return()
    if (is.na(bm)) { nmiss <<- nmiss + 1; return() }
    d[[g]] <<- max(c(d[[g]], rel(val(a), bm, sc)), na.rm = TRUE)
  }
  S <- b$summary
  q <- function(...) tryCatch(b$qposterior(...), error = function(e) NA)
  pi_ <- function(...) tryCatch(b$post.interval(...), error = function(e) c(NA, NA))
  # tau
  add("tau", r$tau$median, q(tau.p = 0.5)); add("tau", r$tau$mean, S["mean", "tau"])
  add("tau", r$tau$sd, S["sd", "tau"])
  add("tau", r$tau$lower, q(tau.p = 0.025)); add("tau", r$tau$upper, q(tau.p = 0.975))
  st <- pi_(tau.level = 0.95, method = "shortest"); add("tauS", r$tau$slower, st[1]); add("tauS", r$tau$supper, st[2])
  add("mode", r$tau$mode, S["mode", "tau"])
  # exact moments from bayesmeta's own tau posterior (only where they exist)
  vmu <- if (identical(r$mu$sd, "Infinity") && identical(r$pred$sd, "Infinity")) NA else
    tryCatch(var_mu(b, cs), error = function(e) NA)
  # mu (tolerance scaled by the mu posterior scale)
  muq <- c(q(mu.p = 0.025), q(mu.p = 0.975))
  musc <- if (is.finite(vmu)) sqrt(vmu) else diff(muq) / 3.92
  add("mu", r$mu$median, q(mu.p = 0.5), musc); add("mu", r$mu$mean, S["mean", "mu"], musc)
  add("mu", r$mu$lower, muq[1], musc); add("mu", r$mu$upper, muq[2], musc)
  sm <- pi_(mu.level = 0.95, method = "shortest"); add("mu", r$mu$slower, sm[1], musc); add("mu", r$mu$supper, sm[2], musc)
  add("musd", r$mu$sd, sqrt(vmu))
  if (!identical(r$mu$sd, "Infinity")) info <- c(info, sprintf("mu SD bayesmeta grid %s (fixture %s)", format(S["sd", "mu"], digits = 7), format(val(r$mu$sd), digits = 7)))
  add("mode", r$mu$mode, S["mode", "mu"])
  # posterior predictive ("theta" column of $summary)
  # (predict = TRUE: without it bayesmeta's theta quantiles are not the predictive)
  vpred <- if (identical(r$pred$sd, "Infinity")) NA else tryCatch(Etau(b, function(t) t^2) + vmu, error = function(e) NA)
  pq <- c(q(theta.p = 0.025, predict = TRUE), q(theta.p = 0.975, predict = TRUE))
  psc <- if (is.finite(vpred)) sqrt(vpred) else diff(pq) / 3.92
  add("pred", r$pred$median, q(theta.p = 0.5, predict = TRUE), psc); add("pred", r$pred$mean, S["mean", "theta"], psc)
  add("pred", r$pred$lower, pq[1], psc); add("pred", r$pred$upper, pq[2], psc)
  sp <- pi_(theta.level = 0.95, method = "shortest", predict = TRUE); add("pred", r$pred$slower, sp[1], psc); add("pred", r$pred$supper, sp[2], psc)
  add("predsd", r$pred$sd, sqrt(vpred))
  if (!identical(r$pred$sd, "Infinity")) info <- c(info, sprintf("pred SD bayesmeta grid %s (fixture %s)", format(S["sd", "theta"], digits = 7), format(val(r$pred$sd), digits = 7)))
  add("mode", r$pred$mode, S["mode", "theta"])
  # shrinkage ($theta: rows y, sigma, mode, median, mean, sd, 95% lower, 95% upper)
  for (i in seq_along(r$shrink)) {
    s <- r$shrink[[i]]
    add("shrink", s$mean, b$theta["mean", i]); add("shrink", s$sd, b$theta["sd", i])
    add("shrink", s$median, b$theta["median", i])
    add("shrink", s$lower, q(theta.p = 0.025, individual = i)); add("shrink", s$upper, q(theta.p = 0.975, individual = i))
  }
  # shrinkage modes: information only (see header)
  shm <- sapply(seq_along(r$shrink), function(i) (b$theta["mode", i] - val(r$shrink[[i]]$mode)) / val(r$shrink[[i]]$sd))
  if (any(abs(shm) > 0.01, na.rm = TRUE))
    info <- c(info, sprintf("shrinkage modes: %d of %d bayesmeta values differ from the fixture by > 0.01 posterior SD (max %.2f SD; not compared, see header)",
                            sum(abs(shm) > 0.01, na.rm = TRUE), length(shm), max(abs(shm), na.rm = TRUE)))
  # Bayes factors (H0:H1) and marginal likelihood
  BF <- b$bayesfactor
  declined <- character(0)
  if (!is.null(r$bf_tau0)) {
    if (flat && is.na(BF["actual", "tau=0"])) {
      declined <- "BF tau=0: bayesmeta declines: improper mu prior"; ndecl <- ndecl + 1
    } else add("bf", r$bf_tau0, BF["actual", "tau=0"])
  }
  if (!is.null(r$bf_mu0)) add("bf", r$bf_mu0, BF["actual", "mu=0"])
  if (!is.null(r$logml)) add("bf", r$logml, log(b$marginal.likelihood))
  fails <- names(d)[!is.na(unlist(d)) & unlist(d) > TOL[names(d)]]
  if (nmiss) fails <- c(fails, paste(nmiss, "NA from bayesmeta"))
  bad <- bad + length(fails)
  cat(sprintf("%-40s %s%s%s%s%s\n", id, paste(sprintf("%s=%.1e", names(d), unlist(d)), collapse = " "),
              if (length(declined)) paste0("  [", declined, "]") else "",
              if (length(nonexist)) paste("  does-not-exist:", paste(nonexist, collapse = ",")) else "",
              if (length(info)) paste0("  info: ", paste(info, collapse = "; ")) else "",
              if (length(fails)) paste("  FAIL:", paste(fails, collapse = ",")) else ""))
}
cat(sprintf("%d tau=0 Bayes factor(s) declined by bayesmeta (improper mu prior; expected)\n", ndecl))
cat(sprintf("%d known bayesmeta exception(s) (see KNOWN)\n", nknown))
cat(if (bad) paste(bad, "genuine failure(s)\n") else "all within tolerance (no genuine failures)\n")
quit(status = if (bad) 1 else 0)
