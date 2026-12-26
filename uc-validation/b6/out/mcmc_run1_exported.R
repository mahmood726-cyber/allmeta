## allmeta bayesian-mcmc -- R check of the numbers this page displayed
## Generated 2026-12-23T11:49:23.990Z from the inputs and seed of the run on screen (k = 9).
## Run: Rscript bayesian-mcmc-check.R   (base R; bayesmeta, if installed, adds a descriptive cross-check)

## ---- comparison helpers -------------------------------------------------
## chk(): |R - page| <= min(tol * max(1, |page|), 5e-4) with tol = 1e-6, so never looser than the
## page's displayed precision (3-4 decimals). A quantity the page shows as undefined ("--") matches
## only an undefined R value of the same kind (NA/NaN with NA/NaN, Inf with the same signed Inf).
.res <- data.frame(quantity = character(0), ok = logical(0), stringsAsFactors = FALSE)
chk <- function(q, r, page, tol = 1e-6) {
  r <- as.numeric(r); page <- as.numeric(page)
  if (!is.finite(page) || !is.finite(r)) { ok <- (is.na(page) && is.na(r)) || identical(page, r); d <- NA_real_ }
  else { d <- abs(r - page); ok <- d <= min(tol * max(1, abs(page)), 5e-4) }
  cat(sprintf("%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\n", q, r, page,
              if (is.na(d)) "-" else sprintf("%.2e", d), if (ok) "ok" else "DIFFERS"))
  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }
finish <- function() { n <- nrow(.res); m <- sum(.res$ok)
  cat(if (n > 0 && m == n) sprintf("MATCH %d/%d\n", n, n) else sprintf("MISMATCH %d/%d agree\n", m, n)) }

label <- c("St1", "St2", "St3", "St4", "St5", "St6", "St7", "St8", "St9")
te    <- c(-0.355169640940107, -0.347940022739099, -2.31756916016373, -1.88798225293685, -0.383964141169701, 0.172148669069591, 0.272052073852932, -0.424596271894261, 0.289556230080755)
se    <- c(0.11430081163985539, 0.25390721946974387, 0.21403763753177335, 0.40077142604753274, 0.4532474802932985, 0.19212123776501625, 0.2454936370589525, 0.12191406161445324, 0.19045139578919998)
iter <- 10000; burn <- 2000; tauPrior <- 1; chains <- 2; priorType <- "halfnormal"
seed <- 2730232150   # the clock seed of the run on screen; chain c uses (seed + c * 0x9E3779B1) mod 2^32
## values the page displayed (full precision)
page <- list(mu = c(-0.534274233551772, 0.3402149206777584, -1.2166618367580444, 0.14981998048979828), tau = c(0.9608140041533716, 0.26385622817954396, 0.5753195835005598, 1.6043091239935312), pred = c(-0.5300134967581562, 1.0511776684242187, -2.6553527142421736, 1.585582098771727), rhatMu = 1.0000076129519717, rhatTau = 1.0006076087509816, essMu = 16728.678892746822, essTau = 1666.8551874181749)

.xor32 <- function(a, b) bitwXor(a %/% 65536, b %/% 65536) * 65536 + bitwXor(a %% 65536, b %% 65536)
.or32  <- function(a, b) bitwOr(a %/% 65536, b %/% 65536) * 65536 + bitwOr(a %% 65536, b %% 65536)
.imul  <- function(a, b) { ah <- a %/% 65536; al <- a %% 65536; bh <- b %/% 65536; bl <- b %% 65536
  (al * bl + ((ah * bl + al * bh) %% 65536) * 65536) %% 4294967296 }
mulberry32_n <- function(seed, n) {               # the first n outputs of mulberry32(seed)
  ## a_i = seed + i * 0x6D2B79F5 (mod 2^32), formed with the exact 16-bit split multiply: a plain double
  ## product passes 2^53 near draw 4.9 million and would silently leave the page's stream
  a <- (seed + .imul(1831565813, (1:n) %% 4294967296)) %% 4294967296
  t <- .imul(.xor32(a, a %/% 32768), .or32(1, a))
  t <- .xor32((t + .imul(.xor32(t, t %/% 128), .or32(61, t))) %% 4294967296, t)
  .xor32(t, t %/% 16384) / 4294967296 }
gibbs <- function(te, se, iter, burn, tauPrior, seed, priorType = "halfnormal") {
  k <- length(te); total <- iter + burn; per <- 2 * k + 5   # uniforms per iteration
  u <- mulberry32_n(seed, total * per); dim(u) <- c(per, total)
  i1 <- c(seq(1, 2 * k, by = 2), 2 * k + 1, 2 * k + 3)
  SQ <- sqrt(-2 * log(1 - u[i1, , drop = FALSE])); CS <- cos(2 * pi * u[i1 + 1, , drop = FALSE])
  UA <- log(u[per, ])
  theta <- te; mu <- Reduce(`+`, theta, 0) / k; tau <- max(0.1, sqrt(Reduce(`+`, (theta - mu)^2, 0) / k))
  muT <- numeric(iter); tauT <- numeric(iter); tauStep <- 0.3; accepted <- 0; se2 <- se^2
  for (it in 0:(total - 1)) {
    j <- it + 1; t2 <- tau^2
    pv <- 1 / (1 / se2 + 1 / t2); pm <- pv * (te / se2 + mu / t2)
    theta <- pm + sqrt(pv) * SQ[1:k, j] * CS[1:k, j]                     # theta_i | mu, tau, y_i
    mpv <- 1 / (k / t2 + 1 / (1e3^2)); mpm <- mpv * (Reduce(`+`, theta, 0) / t2 + 0 / (1e3^2))
    mu <- mpm + sqrt(mpv) * SQ[k + 1, j] * CS[k + 1, j]                   # mu | theta, tau; prior N(0, 1000^2)
    eps <- 0 + tauStep * SQ[k + 2, j] * CS[k + 2, j]
    tauProp <- tau * exp(eps); logJac <- log(tauProp / tau)
    lp <- function(t) if (t <= 0) -Inf else Reduce(`+`, -0.5 * ((theta - mu) / t)^2 - log(t), 0) + (if (priorType == "halfcauchy") -log(1 + (t / tauPrior)^2) else if (priorType == "uniform") (if (t > tauPrior) -Inf else 0) else -0.5 * (t / tauPrior)^2)
    if (UA[j] < lp(tauProp) - lp(tau) + logJac) { tau <- tauProp; accepted <- accepted + 1 }
    if (it < 500) { if (accepted / (it + 1) > 0.5) tauStep <- tauStep * 1.05 else if (accepted / (it + 1) < 0.2) tauStep <- tauStep * 0.95 }
    if (it >= burn) { muT[it - burn + 1] <- mu; tauT[it - burn + 1] <- tau }
  }
  list(mu = muT, tau = tauT, acceptance = accepted / total) }
summ <- function(x) { q <- quantile(x, c(0.025, 0.975), type = 7, names = FALSE); c(mean = mean(x), sd = sd(x), lo = q[1], hi = q[2]) }
rhat <- function(chs) { sp <- unlist(lapply(chs, function(c) { h <- trunc(length(c) / 2); list(c[seq_len(h)], c[(h + 1):length(c)]) }), recursive = FALSE)
  m <- length(sp); n <- length(sp[[1]]); mn <- sapply(sp, mean); om <- sum(mn) / m
  B <- n * sum((mn - om)^2) / (m - 1); W <- sum(sapply(seq_along(sp), function(i) sum((sp[[i]] - mn[i])^2) / (length(sp[[i]]) - 1))) / m
  sqrt(((n - 1) * W / n + B / n) / W) }
ess <- function(x) { n <- length(x); m <- sum(x) / n; v0 <- sum((x - m)^2) / n; if (v0 == 0) return(n)
  d <- x - m; rho <- function(l) sum(d[1:(n - l)] * d[(1 + l):n]) / (n * v0)
  s <- 0; lag <- 1; while (lag + 1 < min(n / 2, 400)) { p <- rho(lag) + rho(lag + 1); if (p <= 0) break; s <- s + p; lag <- lag + 2 }
  n / (1 + 2 * s) }

t0 <- proc.time()[[3]]
chs <- lapply(0:(chains - 1), function(ci) gibbs(te, se, iter, burn, tauPrior, (seed + ci * 2654435761) %% 4294967296, priorType))
mu <- unlist(lapply(chs, `[[`, "mu")); tau <- unlist(lapply(chs, `[[`, "tau"))
## posterior predictive: one N(0, tau_s^2) draw per sample from a PRNG seeded (seed + 0x2545F491) mod 2^32
up <- mulberry32_n((seed + 625341585) %% 4294967296, 2 * length(mu))
pred <- mu + (0 + tau * sqrt(-2 * log(1 - up[c(TRUE, FALSE)])) * cos(2 * pi * up[c(FALSE, TRUE)]))
sm <- summ(mu); stau <- summ(tau); sp <- summ(pred); nm <- c("mean", "SD", "95% CrI lower", "95% CrI upper")
cat("bayesian-mcmc R check:", length(te), "studies;", chains, "chain(s) x", iter, "iterations after", burn, "burn-in; seed", seed, "\n")
for (j in 1:4) chk(paste("mu", nm[j]), sm[[j]], page$mu[j])
for (j in 1:4) chk(paste("tau", nm[j]), stau[[j]], page$tau[j])
for (j in 1:4) chk(paste("predictive", nm[j]), sp[[j]], page$pred[j])
chk("R-hat mu", if (chains > 1) rhat(lapply(chs, `[[`, "mu")) else NA, page$rhatMu)
chk("R-hat tau", if (chains > 1) rhat(lapply(chs, `[[`, "tau")) else NA, page$rhatTau)
chk("ESS mu", ess(mu), page$essMu)
chk("ESS tau", ess(tau), page$essTau)
cat(sprintf("(sampling in R took %.1f s)\n", proc.time()[[3]] - t0))
## Descriptive, not counted above: the exact posterior from bayesmeta (the R package the P47 pack
## validates this page against), same priors. The page's means should lie within a few Monte-Carlo SEs.
## wrapped: an error inside bayesmeta (e.g. "the integral is probably divergent") must not stop the counted check
if (requireNamespace("bayesmeta", quietly = TRUE)) tryCatch({
  bm <- bayesmeta::bayesmeta(y = te, sigma = se, mu.prior.mean = 0, mu.prior.sd = 1000,
                             tau.prior = function(t) switch(priorType, halfcauchy = bayesmeta::dhalfcauchy(t, scale = tauPrior), uniform = dunif(t, 0, tauPrior), bayesmeta::dhalfnormal(t, scale = tauPrior)))
  for (q in c("mu", "tau")) { ex <- bm$summary["mean", q]; pg <- if (q == "mu") page$mu[1] else page$tau[1]
    mcse <- (if (q == "mu") page$mu[2] / sqrt(page$essMu) else page$tau[2] / sqrt(page$essTau))
    cat(sprintf("bayesmeta %s: exact posterior mean %.6f, page %.6f, difference %.2f Monte-Carlo SEs (descriptive)\n", q, ex, pg, (pg - ex) / mcse)) }
  cat("bayesmeta", as.character(packageVersion("bayesmeta")), "\n")
}, error = function(e) cat("bayesmeta stopped:", conditionMessage(e), "-- descriptive cross-check skipped (it is not part of the MATCH count)\n")) else
  cat("bayesmeta not installed: descriptive cross-check skipped (it is not part of the MATCH count)\n")
cat("R:", R.version.string, "\n")
finish()
