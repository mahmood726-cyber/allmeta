## allmeta bma-tau-priors -- R check of the numbers this page displayed
## Generated 2026-12-23T11:48:38.134Z from the inputs the page analysed (k = 9).
## Run: Rscript bma-tau-priors-check.R   (base R; bayesmeta, if installed, adds a descriptive cross-check)

## ---- comparison helpers -------------------------------------------------
## chk(): |R - page| <= min(tol * max(1, |page|), 5e-4) with tol = 1e-6, so never looser than the
## page's displayed precision (3-4 decimals). A quantity the page shows as undefined ("--") matches
## only an undefined R value of the same kind (NA/NaN with NA/NaN, Inf with the same signed Inf).
.res <- data.frame(quantity = character(0), ok = logical(0), stringsAsFactors = FALSE)
## half: half a unit of the digits the page shows for this quantity (default 5e-4 = 3 decimals); the cap
## is never looser than the display, also for values shown to 4 decimals or as exp(log value).
chk <- function(q, r, page, tol = 1e-6, half = 5e-4) {
  r <- as.numeric(r); page <- as.numeric(page)
  if (!is.finite(page) || !is.finite(r)) { ok <- (is.na(page) && is.na(r)) || identical(page, r); d <- NA_real_ }
  else { d <- abs(r - page); ok <- d <= min(tol * max(1, abs(page)), half) }
  cat(sprintf("%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\n", q, r, page,
              if (is.na(d)) "-" else sprintf("%.2e", d), if (ok) "ok" else "DIFFERS"))
  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }
finish <- function() { n <- nrow(.res); m <- sum(.res$ok)
  cat(if (n > 0 && m == n) sprintf("MATCH %d/%d\n", n, n) else sprintf("MISMATCH %d/%d agree\n", m, n)) }

label <- c("St1", "St2", "St3", "St4", "St5", "St6", "St7", "St8", "St9")
yi    <- c(-0.355169640940107, -0.347940022739099, -2.31756916016373, -1.88798225293685, -0.383964141169701, 0.172148669069591, 0.272052073852932, -0.424596271894261, 0.289556230080755)
vi    <- c(0.0130646755415297, 0.0644688760988567, 0.0458121102801828, 0.160617735936173, 0.205433278392224, 0.0369105700003619, 0.0602671258364327, 0.0148630384193327, 0.0362717341580545)
## values the page displayed (full precision; Inf = an SE the page shows as "--" because it does not exist)
page <- list(mu = -0.5364760879809527, se = 0.3431630262948197, lo = -1.226100502856779, hi = 0.14322997290606215, k = 9, n_models = 6,
  name = c("halfNormal(0.5)", "halfNormal(1.0)", "halfCauchy(0.5)", "halfCauchy(1.0)", "invGamma(0.1, 0.1)", "uniform(5)"),
  weight = c(0.1596917133324104, 0.27681693450963835, 0.1612341711040835, 0.18927007430902143, 0.09173650819617296, 0.12125059854867339),
  mu_m = c(-0.5329680444067258, -0.5370077106868306, -0.5359052906561556, -0.5371246336588692, -0.5371246865835733, -0.5391385481978502),
  se_m = c(0.294570440494441, 0.34379527759375567, 0.33563229881904777, 0.35062700555392, 0.3529821451500986, 0.38871606048860885),
  mode2 = c(0, 0, 0, 0, 0.6130052810917187, 0))

logLm <- function(t) {   # log marginal likelihood of tau with mu integrated out (flat prior), vectorised in t
  V <- outer(t^2, v, "+"); W <- 1 / V; sw <- rowSums(W); mh <- rowSums(W * rep(yi, each = length(t))) / sw
  -0.5 * rowSums(log(2 * pi * V)) - 0.5 * rowSums(W * (rep(yi, each = length(t)) - mh)^2) + 0.5 * log(2 * pi / sw) }
condm <- function(t) {   # mu | tau, y ~ N(m(tau), s2(tau))
  W <- 1 / outer(t^2, v, "+"); sw <- rowSums(W); list(m = rowSums(W * rep(yi, each = length(t))) / sw, s2 = 1 / sw) }
lIG <- function(t) ifelse(t > 0, log(2) + log(t) + 0.1 * log(0.1) - lgamma(0.1) - 1.1 * log(t^2) - 0.1 / t^2, -Inf)
MODELS <- list(   # density of tau; tail a: p(tau) ~ tau^-a as tau -> Inf; zero: density positive at tau = 0
  list(name = "halfNormal(0.5)",    ld = function(t) log(sqrt(2 / pi) / 0.5) - t^2 / (2 * 0.25), tail = Inf, upper = Inf, zero = TRUE),
  list(name = "halfNormal(1.0)",    ld = function(t) log(sqrt(2 / pi)) - t^2 / 2, tail = Inf, upper = Inf, zero = TRUE),
  list(name = "halfCauchy(0.5)",    ld = function(t) log(2 / pi / 0.5) - log(1 + (t / 0.5)^2), tail = 2, upper = Inf, zero = TRUE),
  list(name = "halfCauchy(1.0)",    ld = function(t) log(2 / pi) - log(1 + t^2), tail = 2, upper = Inf, zero = TRUE),
  list(name = "invGamma(0.1, 0.1)", ld = lIG, tail = 1.2, upper = Inf, zero = FALSE),
  list(name = "uniform(5)",         ld = function(t) ifelse(t <= 5, log(1 / 5), -Inf), tail = Inf, upper = 5, zero = TRUE))
qint <- function(f, br) { s <- 0
  for (i in seq_len(length(br) - 1)) s <- s + integrate(f, br[i], br[i + 1], rel.tol = 1e-12, abs.tol = 0, subdivisions = 5000L)$value
  s }
fit_one <- function(M) {
  ## break points: quantiles of the tau posterior located on a fine grid in log(tau), so integrate() sees the mass
  u <- seq(-30, if (is.finite(M$upper)) log(M$upper) else 340, by = 0.02); t <- exp(u)
  g <- logLm(t) + M$ld(t); c0 <- max(g[is.finite(g)]); cw <- cumsum(exp(g + u - c0)); cw <- cw / cw[length(cw)]
  q <- t[findInterval(c(0.001, 0.05, 0.25, 0.5, 0.75, 0.95, 0.999), cw) + 1]
  br <- sort(unique(c(0, q[q > 0 & q < M$upper], M$upper)))
  f <- function(t) { r <- exp(logLm(t) + M$ld(t) - c0); r[!is.finite(r)] <- 0; r }
  Z <- qint(f, br)
  mean_mu <- qint(function(t) f(t) * condm(t)$m, br) / Z
  var_finite <- is.finite(M$upper) || (2 - (k - 1) - M$tail) < -1   # posterior variance of mu exists?
  sd_mu <- if (var_finite) sqrt(qint(function(t) { cm <- condm(t); f(t) * (cm$s2 + cm$m^2) }, br) / Z - mean_mu^2) else Inf
  mode2 <- if (M$zero) 0 else {   # posterior mode of tau^2 (density on the tau^2 scale)
    ## the page's search: log(tau^2) on [1e-8, 100]; a maximum at the top end raises it x1e4 (at most 11
    ## times), at the bottom end lowers it x1e-20 (to 1e-300); no interior maximum -> NaN, still rising -> 0
    lg <- function(lx) { x <- exp(lx); r <- logLm(sqrt(x)) + M$ld(sqrt(x)) - log(2 * sqrt(x)); r[is.na(r)] <- -Inf; r }
    lo <- log(1e-8); hi <- log(100); LO_MIN <- log(1e-300); nUp <- 0
    for (pass in 1:40) { gx <- lo + (0:4000) * (hi - lo) / 4000; gv <- lg(gx); bi <- which.max(gv)
      if (bi == 4001 && nUp < 11) { hi <- hi + log(1e4); nUp <- nUp + 1 }
      else if (bi == 1 && is.finite(gv[1]) && lo > LO_MIN) lo <- max(LO_MIN, lo - log(1e20)) else break }
    if (bi == 4001) NaN else if (bi == 1 && is.finite(gv[1]) && lo <= LO_MIN) 0 else
      exp(optimize(lg, c(gx[max(1, bi - 1)], gx[min(4001, bi + 1)]), maximum = TRUE, tol = 1e-12)$maximum) }
  list(name = M$name, mu = mean_mu, sd = sd_mu, mode2 = mode2, logZ = c0 + log(Z), f = f, Z = Z, br = br) }
v <- vi; k <- length(yi)
fits <- lapply(MODELS, fit_one)
lz <- sapply(fits, `[[`, "logZ"); w <- exp(lz - max(lz)); w <- w / sum(w)
mu_bma <- sum(w * sapply(fits, `[[`, "mu"))
sds <- sapply(fits, `[[`, "sd")
se_bma <- if (all(is.finite(sds[w > 0]))) sqrt(sum(w * (sds^2 + sapply(fits, `[[`, "mu")^2)) - mu_bma^2) else Inf
Fm <- function(x) sum(sapply(seq_along(fits), function(j) { F <- fits[[j]]
  w[j] * qint(function(t) { cm <- condm(t); F$f(t) * pnorm((x - cm$m) / sqrt(cm$s2)) }, F$br) / F$Z }))
sc <- 10 * max(sqrt(condm(1e-13)$s2), 1e-7)
qroot <- function(p) uniroot(function(x) Fm(x) - p, mu_bma + c(-1, 1) * sc, extendInt = "upX", tol = 1e-13)$root

cat("bma-tau-priors R check:", k, "studies;", length(MODELS), "tau priors\n")
chk("k (studies)", k, page$k, 0)
chk("models", length(fits), page$n_models, 0)
for (j in seq_along(fits)) { stopifnot(fits[[j]]$name == page$name[j])
  chk(paste(fits[[j]]$name, "weight"), w[j], page$weight[j])
  chk(paste(fits[[j]]$name, "mu"), fits[[j]]$mu, page$mu_m[j], half = 5e-5)   # mu, SE, tau^2 mode, CrI: shown to 4 decimals
  chk(paste(fits[[j]]$name, "SE"), fits[[j]]$sd, page$se_m[j], half = 5e-5)
  chk(paste(fits[[j]]$name, "tau^2 mode"), fits[[j]]$mode2, page$mode2[j], half = 5e-5) }
chk("BMA mu", mu_bma, page$mu, half = 5e-5)
chk("BMA SE (post)", se_bma, page$se, half = 5e-5)
chk("95% CrI low (2.5% quantile)", qroot(0.025), page$lo, half = 5e-5)
chk("95% CrI hi (97.5% quantile)", qroot(0.975), page$hi, half = 5e-5)
## Descriptive, not counted above: the per-prior posterior mean of mu from bayesmeta's own tau posterior
## (the P47 pack's reference construction), when bayesmeta is installed.
## wrapped: an error inside bayesmeta (e.g. "the integral is probably divergent") must not stop the counted check
if (requireNamespace("bayesmeta", quietly = TRUE)) tryCatch({
  for (j in seq_along(MODELS)) { M <- MODELS[[j]]
    bm <- bayesmeta::bayesmeta(y = yi, sigma = sqrt(vi), tau.prior = function(t) exp(M$ld(t)))
    br <- fits[[j]]$br; d <- function(t) bm$dposterior(tau = t)
    mb <- qint(function(t) d(t) * bm$cond.moment(tau = t)[, "mean"], br)
    cat(sprintf("bayesmeta %-20s mean mu %.8f (base R %.8f, |diff| %.1e; descriptive)\n", M$name, mb, fits[[j]]$mu, abs(mb - fits[[j]]$mu))) }
  cat("bayesmeta", as.character(packageVersion("bayesmeta")), "\n")
}, error = function(e) cat("bayesmeta stopped:", conditionMessage(e), "-- descriptive cross-check skipped (it is not part of the MATCH count)\n")) else
  cat("bayesmeta not installed: descriptive cross-check skipped (it is not part of the MATCH count)\n")
cat("R:", R.version.string, "\n")
finish()
