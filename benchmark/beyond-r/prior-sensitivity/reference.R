## Independent base-R reference for shared/prior-sensitivity.js: same model, integrated with integrate() and uniroot() (no shared code).
##   y_i ~ N(mu, v_i + tau^2); mu flat or N(m0, s0^2); tau ~ half-Cauchy(s) | half-normal(s) | uniform(0, s).
## Output: one line per case: id|mean|sd|lo|hi   (sd = NA where it does not exist)
dens <- function(fam, s) switch(fam,
  halfCauchy = function(t) 2 / (pi * s * (1 + (t / s)^2)),
  halfNormal = function(t) sqrt(2 / pi) / s * exp(-t^2 / (2 * s^2)),
  uniform    = function(t) ifelse(t <= s, 1 / s, 0))
post <- function(y, v, fam, s, mu0 = NULL) {
  k <- length(y); p0 <- if (is.null(mu0)) 0 else 1 / mu0$sd^2; m0 <- if (is.null(mu0)) 0 else mu0$m0
  ds <- sqrt(var(y)) + sqrt(max(v)); pr <- dens(fam, s)
  lL <- function(tau) vapply(tau, function(t) { w <- 1 / (v + t^2); W <- sum(w); P <- W + p0; m <- (sum(w * y) + p0 * m0) / P
    sum(-0.5 * log(v + t^2) - 0.5 * w * y^2) + 0.5 * m^2 * P - 0.5 * log(P) }, 0)
  top <- if (fam == "uniform") s else Inf
  cuts <- sort(unique(c(0, pmin(c(ds / 100, ds / 10, ds, 3 * ds, 10 * ds, 100 * ds, 1e4 * ds), top), top)))
  g <- optimize(function(lt) -lL(exp(lt)) - log(pr(exp(lt))) , c(-20, 10))$objective  # rough scale constant for stability
  cst <- -g
  integ <- function(f) { tot <- 0; for (i in seq_len(length(cuts) - 1)) tot <- tot + integrate(f, cuts[i], cuts[i + 1], rel.tol = 1e-12, abs.tol = 0, subdivisions = 5000L, stop.on.error = FALSE)$value; tot }
  wt <- function(tau) exp(lL(tau) - cst) * pr(tau)
  Z <- integ(wt)
  mom <- function(tau) { w <- 1 / outer(v, tau^2, "+"); W <- colSums(w); P <- W + p0; list(m = (colSums(w * y) + p0 * m0) / P, s2 = 1 / P) }
  M1 <- integ(function(tau) { mm <- mom(tau); wt(tau) * mm$m }) / Z
  M2 <- integ(function(tau) { mm <- mom(tau); wt(tau) * (mm$s2 + mm$m^2) }) / Z
  sdfin <- !is.null(mu0) || fam != "halfCauchy" || k > 2
  Fx <- function(x) integ(function(tau) { mm <- mom(tau); wt(tau) * pnorm((x - mm$m) / sqrt(mm$s2)) }) / Z
  q <- function(p) uniroot(function(x) Fx(x) - p, c(M1 - 8 * sqrt(max(M2 - M1^2, 1e-8)) - 0.5, M1 + 8 * sqrt(max(M2 - M1^2, 1e-8)) + 0.5), tol = 1e-12, extendInt = "yes")$root
  c(mean = M1, sd = if (sdfin) sqrt(M2 - M1^2) else NA, lo = q(0.025), hi = q(0.975))
}
cases <- list(
  demo5 = list(y = c(-0.42, -0.25, -0.55, -0.18, -0.38), v = c(0.012, 0.018, 0.025, 0.030, 0.022)),
  het6  = list(y = c(0.9, -0.2, 0.5, 1.4, 0.1, 0.7), v = c(0.04, 0.05, 0.03, 0.09, 0.02, 0.06)),
  two   = list(y = c(0.30, 0.55), v = c(0.04, 0.09)),
  bcg13 = local({ suppressPackageStartupMessages(library(metafor)); d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); list(y = as.numeric(d$yi), v = as.numeric(d$vi)) }))
priors <- list(c("halfCauchy", 0.5), c("halfNormal", 1), c("uniform", 2), c("halfCauchy", 0.1))
for (nm in names(cases)) for (pr in priors) for (mp in c("flat", "N(0,1)")) {
  mu0 <- if (mp == "flat") NULL else list(m0 = 0, sd = 1)
  r <- post(cases[[nm]]$y, cases[[nm]]$v, pr[1], as.numeric(pr[2]), mu0)
  cat(sprintf("CASE|%s|%s|%s|%s|%.12g|%.12g|%.12g|%.12g\n", nm, pr[1], pr[2], mp, r["mean"], if (is.na(r["sd"])) NaN else r["sd"], r["lo"], r["hi"]))
}
## tipping points: half-Cauchy scale at which the 95% CrI starts/stops excluding 0 (flat mu), uniroot on the lower/upper limit
tip <- function(y, v, fam, target) { f <- function(ls) { r <- post(y, v, fam, exp(ls)); if (target == "lo") r["lo"] else r["hi"] }
  uniroot(f, c(log(0.001), log(30)), tol = 1e-9)$root }
y <- c(0.62, 0.15, 0.48, -0.05, 0.33); v <- c(0.05, 0.04, 0.06, 0.03, 0.05)
for (fam in c("halfCauchy", "halfNormal")) { r1 <- tryCatch(exp(tip(y, v, fam, "lo")), error = function(e) NA); cat(sprintf("TIP|weak5|%s|lo=0 at scale|%.10g\n", fam, r1)) }
