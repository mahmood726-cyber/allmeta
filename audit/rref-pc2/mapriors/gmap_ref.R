## RBesT gMAP reference for the mapriors page (MAPEngine.gMAP / ess / robustify / postmix), following mapriors/validate/PREREG.md section 2-3
## (the pre-registered corpus: 4 RBesT examples + 45 binary grid + 30 continuous grid + 6 probes = 85 configurations).
## For each configuration: gMAP (4 chains, 2000 warm-up, 20000 post-warm-up each, as pre-registered), MAP predictive mean / sd / 2.5-50-97.5 %
## quantiles on the response scale, tau mean / median, beta mean / sd, each with its Monte-Carlo SE (posterior::mcse_*); then the
## automixfit MAP mixture, its robustify(w = 0.2) version and RBesT ess() (moment, morita, elir) and postmix() on new data, stored so the
## page can be given the IDENTICAL mixture.  Failures (divergences, Rhat > 1.01, gMAP error) are stored, not hidden.
## Usage (repo root): Rscript audit/rref-pc2/mapriors/gmap_ref.R [first,last]   -> gmap_ref.json  (never overwritten by a partial run unless a range is given)
suppressMessages({ library(RBesT); library(posterior); library(jsonlite) })
OUT <- "audit/rref-pc2/mapriors/gmap_ref.json"
options(RBesT.MC.chains = 4, RBesT.MC.warmup = 2000, RBesT.MC.iter = 20000, RBesT.MC.thin = 1)
expit <- function(x) 1 / (1 + exp(-x)); logit <- function(p) log(p / (1 - p))
cfg <- list()
add <- function(id, family, ...) cfg[[length(cfg) + 1]] <<- c(list(id = id, family = family), list(...))
## 2a RBesT package examples
add("AS", "binary", r = AS$r, n = AS$n, tau = 1, beta = 2)
add("colitis", "binary", r = colitis$r, n = colitis$n, tau = 1, beta = 2)
add("transplant", "binary", r = transplant$r, n = transplant$n, tau = 1, beta = 2)
add("crohn", "normal", y = crohn$y, se = 88 / sqrt(crohn$n), sigma = 88, tau = 44, beta = 88, n = crohn$n)   # crohn has no y.se column: se = sigma / sqrt(n) as in the RBesT vignette
## 2b grid
zq <- function(k) if (k == 1) 0 else qnorm((seq_len(k) - 0.5) / k)
for (k in c(1, 2, 3, 5, 10)) for (p0 in c(0.05, 0.2, 0.5)) for (s in c(0, 0.3, 1.5)) {
  n <- rep(100, k); r <- round(n * expit(logit(p0) + s * zq(k))); add(sprintf("bin_k%d_p%g_s%g", k, p0, s), "binary", r = r, n = n, tau = 1, beta = 2) }
for (k in c(1, 2, 3, 5, 10)) for (m0 in c(0, 5)) for (s in c(0, 0.2, 1)) {
  y <- m0 + s * zq(k); add(sprintf("cont_k%d_m%g_s%g", k, m0, s), "normal", y = y, se = rep(1 / sqrt(50), k), sigma = 1, tau = 0.5, beta = 10, n = rep(50, k)) }
## 2c probes
add("P1_allzero", "binary", r = c(0, 0, 0), n = c(50, 50, 50), tau = 1, beta = 2)
add("P2_allevents", "binary", r = c(50, 50, 50), n = c(50, 50, 50), tau = 1, beta = 2)
add("P3_tinystudy", "binary", r = c(1, 12, 15), n = c(5, 60, 70), tau = 1, beta = 2)
k <- 10; n <- rep(100, k); add("P4_k10_s1.5_tau0.5", "binary", r = round(n * expit(logit(0.2) + 1.5 * zq(k))), n = n, tau = 0.5, beta = 2)
add("P5_k1_largese", "normal", y = 2, se = 3, sigma = 1, tau = 0.5, beta = 10, n = 9)
add("P6_k10_s3", "normal", y = 3 * zq(10), se = rep(1 / sqrt(50), 10), sigma = 1, tau = 0.5, beta = 10, n = rep(50, 10))
rng <- if (length(commandArgs(TRUE))) as.integer(strsplit(commandArgs(TRUE)[1], ",")[[1]]) else c(1, length(cfg))
mcse <- function(x, f) tryCatch(switch(f, mean = mcse_mean(x), sd = mcse_sd(x), q = NA), error = function(e) NA_real_)
q3 <- function(x) { v <- quantile(x, c(.025, .5, .975), names = FALSE); m <- sapply(c(.025, .5, .975), function(p) tryCatch(mcse_quantile(x, p), error = function(e) NA_real_)); list(q2_5 = list(v = v[1], mcse = m[1]), q50 = list(v = v[2], mcse = m[2]), q97_5 = list(v = v[3], mcse = m[3])) }
st <- function(x) list(v = mean(x), mcse = mcse(x, "mean")); sdq <- function(x) list(v = sd(x), mcse = mcse(x, "sd"))
res <- list()
if (file.exists(OUT) && length(commandArgs(TRUE))) res <- fromJSON(OUT, simplifyVector = FALSE)$results
for (i in rng[1]:rng[2]) { c0 <- cfg[[i]]; cat(sprintf("[%d/%d] %s ...", i, length(cfg), c0$id)); flush.console()
  set.seed(36000 + i); t0 <- Sys.time(); warn <- character(0)
  rec <- list(index = i, id = c0$id, family = c0$family, data = c0[c("r", "n", "y", "se")[c("r", "n", "y", "se") %in% names(c0)]], priors = c0[c("tau", "beta", "sigma")[c("tau", "beta", "sigma") %in% names(c0)]])
  g <- withCallingHandlers(tryCatch({
    if (c0$family == "binary") { d <- data.frame(study = seq_along(c0$r), r = c0$r, n = c0$n)
      gMAP(cbind(r, n - r) ~ 1 | study, data = d, family = binomial, tau.dist = "HalfNormal", tau.prior = c0$tau, beta.prior = cbind(0, c0$beta))
    } else { d <- data.frame(study = seq_along(c0$y), y = c0$y, se = c0$se, n = c0$n)
      gMAP(cbind(y, se) ~ 1 | study, data = d, weights = n, family = gaussian, tau.dist = "HalfNormal", tau.prior = cbind(0, c0$tau), beta.prior = cbind(0, c0$beta)) } },
    error = function(e) e), warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  if (inherits(g, "error")) { rec$error <- conditionMessage(g); res[[as.character(i)]] <- rec; cat(" ERROR\n"); next }
  dr <- as_draws_df(g$draws); nm <- names(dr)
  pred <- dr$theta_resp_pred; tau <- dr[["tau[1]"]]; be <- dr[["beta[1]"]]
  div <- tryCatch(sum(g$draws_diag[, , "divergent__"]), error = function(e) NA)
  rh <- tryCatch(max(summarise_draws(g$draws, rhat)$rhat, na.rm = TRUE), error = function(e) NA)
  rec$divergent <- div; rec$maxRhat <- rh; rec$nDraws <- length(pred); rec$warnings <- warn
  rec$predictive <- c(list(mean = st(pred), sd = sdq(pred)), q3(pred)); rec$tau <- list(mean = st(tau), median = list(v = median(tau), mcse = tryCatch(mcse_median(tau), error = function(e) NA_real_)))
  rec$beta <- list(mean = st(be), sd = sdq(be))
  ## mixture side (A2-style): fit, robustify, ESS, postmix on the identical mixture
  mix <- tryCatch({ m <- automixfit(g); if (c0$family == "normal") sigma(m) <- c0$sigma; m }, error = function(e) e)
  if (!inherits(mix, "error")) {
    rb <- tryCatch({ if (c0$family == "binary") robustify(mix, weight = 0.2, mean = 0.5) else robustify(mix, weight = 0.2, mean = summary(mix)["mean"]) }, error = function(e) e)
    mixlist <- function(m) { p <- as.matrix(m); list(w = as.numeric(p["w", ]), p1 = as.numeric(p[2, ]), p2 = as.numeric(p[3, ]), rowNames = rownames(p)) }
    ess_safe <- function(m, meth) tryCatch(as.numeric(ess(m, method = meth)), error = function(e) NA_real_)
    sm <- function(m) { s <- summary(m); list(mean = unname(s["mean"]), sd = unname(s["sd"]), q2_5 = unname(qmix(m, .025)), q50 = unname(qmix(m, .5)), q97_5 = unname(qmix(m, .975))) }
    rec$mixture <- list(map = c(mixlist(mix), list(summary = sm(mix), ess = list(moment = ess_safe(mix, "moment"), morita = ess_safe(mix, "morita"), elir = ess_safe(mix, "elir")))))
    if (!inherits(rb, "error")) rec$mixture$robust0.2 <- c(mixlist(rb), list(summary = sm(rb), ess = list(moment = ess_safe(rb, "moment"), morita = ess_safe(rb, "morita"), elir = ess_safe(rb, "elir"))))
    pm <- tryCatch({ if (c0$family == "binary") { nn <- 40; rr <- round(0.3 * nn); mm <- postmix(mix, r = rr, n = nn); list(r = rr, n = nn, mix = mixlist(mm), summary = sm(mm)) } else { nn <- 40; mu <- unname(summary(mix)["mean"]) + 0.5 * c0$sigma; mm <- postmix(mix, m = mu, n = nn); list(m = mu, n = nn, mix = mixlist(mm), summary = sm(mm)) } }, error = function(e) list(error = conditionMessage(e)))
    rec$mixture$postmix <- pm
  } else rec$mixtureError <- conditionMessage(mix)
  rec$seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs")); res[[as.character(i)]] <- rec
  cat(sprintf(" %.0fs div=%s Rhat=%.4f\n", rec$seconds, div, rh)); flush.console()
  writeLines(toJSON(list(results = res), auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null"), OUT) }
vers <- list(R = R.version.string, RBesT = as.character(packageVersion("RBesT")), rstan = as.character(packageVersion("rstan")), StanHeaders = as.character(packageVersion("StanHeaders")),
             posterior = as.character(packageVersion("posterior")), jsonlite = as.character(packageVersion("jsonlite")))
writeLines(toJSON(list(versions = vers, mcmc = list(chains = 4, warmup = 2000, iter = 20000), n_configurations = length(cfg), results = res), auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null"), OUT)
cat("done\n")
