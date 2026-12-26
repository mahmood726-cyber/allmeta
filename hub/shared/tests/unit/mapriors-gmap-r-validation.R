## mapriors-gmap-r-validation.R -- RBesT gMAP (Stan MCMC) and automixfit on the PREREG corpus of mapriors/validate/PREREG.md.
##
## What this adds to mapriors-r-validation.R: that script matched RBesT's mixture code, an independent quadrature of the
## gMAP model, bayesmeta, and RBesT's EM on the PAGE's draws. It never ran RBesT's own gMAP() (Stan) and never ran
## automixfit() on gMAP's draws. This script does, on the 85 configurations of PREREG section 2 (4 package examples,
## 45 binary grid sets, 30 continuous grid sets, 6 probes). Pins: PREREG section 1 (4 chains, 2,000 warmup, thin 1, set.seed(36000 + configuration index) immediately
## before each gMAP call) EXCEPT the number of post-warmup draws: 5,000 per chain (20,000 pooled), not PREREG's 20,000 per chain
## (80,000), because the shared machine could not finish 85 fits at the pinned length. The MCSE bands widen accordingly.
##
## Per configuration it stores, from RBesT's pooled post-warmup draws:
##   pred   MAP predictive on the response scale (theta_resp_pred): mean, sd, 2.5 / 50 / 97.5 % quantiles + Monte Carlo SE
##   beta   posterior of the intercept (link scale): mean, sd + MCSE ;  tau  posterior: mean, median + MCSE
##   mix    automixfit() (Nc 1..4, k = 6) on an evenly thinned 4,000 predictive draws: components, mean, sd; robustify(w = 0.2) and ess(morita | moment | elir)
##   diag   divergent transitions and max Rhat (PREREG: either => oracle failure, reported, not re-run)
## MCSE: posterior::mcse_mean / mcse_sd / mcse_quantile / mcse_median on the pooled draws.
##
## Run (shards, because one fit takes about a minute): Rscript mapriors-gmap-r-validation.R run <shard> <nshards> <outdir> [rev]
##                                                     Rscript mapriors-gmap-r-validation.R merge <outdir> > mapriors-gmap-r-validation.json
suppressMessages({ library(RBesT); library(posterior); library(jsonlite) })
args <- commandArgs(TRUE)
mode <- if (length(args)) args[1] else "run"

## ---- corpus (PREREG section 2; generated deterministically, no RNG) -------------------------------------------------
expit <- function(x) 1 / (1 + exp(-x))
mkcfg <- function(id, fam, ...) c(list(id = id, family = fam), list(...))
corpus <- function() {
  out <- list()
  add <- function(x) out[[length(out) + 1]] <<- x
  data(AS, envir = environment()); data(colitis, envir = environment()); data(transplant, envir = environment()); data(crohn, envir = environment())
  add(mkcfg("pkg-AS", "binomial", r = AS$r, n = AS$n, tauScale = 1, betaMean = 0, betaSD = 2))
  add(mkcfg("pkg-colitis", "binomial", r = colitis$r, n = colitis$n, tauScale = 1, betaMean = 0, betaSD = 2))
  add(mkcfg("pkg-transplant", "binomial", r = transplant$r, n = transplant$n, tauScale = 1, betaMean = 0, betaSD = 2))
  add(mkcfg("pkg-crohn", "normal", y = crohn$y, se = 88 / sqrt(crohn$n), w = crohn$n, sigma = 88, tauScale = 44, betaMean = 0, betaSD = 88))
  for (k in c(1, 2, 3, 5, 10)) for (p0 in c(0.05, 0.20, 0.50)) for (s in c(0, 0.3, 1.5)) {
    z <- if (k == 1) 0 else qnorm((seq_len(k) - 0.5) / k)
    add(mkcfg(sprintf("bin-k%d-p%s-s%s", k, p0, s), "binomial", r = round(100 * expit(qlogis(p0) + s * z)), n = rep(100, k), tauScale = 1, betaMean = 0, betaSD = 2))
  }
  for (k in c(1, 2, 3, 5, 10)) for (m0 in c(0, 5)) for (s in c(0, 0.2, 1.0)) {
    z <- if (k == 1) 0 else qnorm((seq_len(k) - 0.5) / k)
    add(mkcfg(sprintf("cont-k%d-m%s-s%s", k, m0, s), "normal", y = m0 + s * z, se = rep(1 / sqrt(50), k), w = rep(50, k), sigma = 1, tauScale = 0.5, betaMean = 0, betaSD = 10))
  }
  add(mkcfg("probe-P1", "binomial", r = c(0, 0, 0), n = c(50, 50, 50), tauScale = 1, betaMean = 0, betaSD = 2))
  add(mkcfg("probe-P2", "binomial", r = c(50, 50, 50), n = c(50, 50, 50), tauScale = 1, betaMean = 0, betaSD = 2))
  add(mkcfg("probe-P3", "binomial", r = c(1, 12, 15), n = c(5, 60, 70), tauScale = 1, betaMean = 0, betaSD = 2))
  z <- qnorm((1:10 - 0.5) / 10)
  add(mkcfg("probe-P4", "binomial", r = round(100 * expit(qlogis(0.2) + 1.5 * z)), n = rep(100, 10), tauScale = 0.5, betaMean = 0, betaSD = 2))
  add(mkcfg("probe-P5", "normal", y = 2, se = 3, w = 50, sigma = 1, tauScale = 0.5, betaMean = 0, betaSD = 10))
  add(mkcfg("probe-P6", "normal", y = 3 * z, se = rep(1 / sqrt(50), 10), w = rep(50, 10), sigma = 1, tauScale = 0.5, betaMean = 0, betaSD = 10))
  out
}

num <- function(x) as.numeric(x)
## automixfit() on the full 80,000 gMAP draws did not finish in 20 minutes for one binary fit on the shared machine (EM is
## O(draws x iterations)); it is run on an evenly thinned 4,000 of the pooled draws, a thinned sample of the same MAP predictive.
q3 <- function(d) { qs <- quantile(d, c(0.025, 0.5, 0.975), names = FALSE, type = 7)
  list(q = num(qs), mcse = c(mcse_quantile(d, 0.025), mcse_median(d), mcse_quantile(d, 0.975))) }
fit1 <- function(cfg, index) {
  set.seed(36000 + index)
  d <- if (cfg$family == "binomial") data.frame(study = seq_along(cfg$r), r = cfg$r, n = cfg$n) else data.frame(study = seq_along(cfg$y), y = cfg$y, y.se = cfg$se, n = cfg$w)
  fit <- if (cfg$family == "binomial")
    gMAP(cbind(r, n - r) ~ 1 | study, family = binomial, data = d, tau.dist = "HalfNormal", tau.prior = cfg$tauScale, beta.prior = cbind(cfg$betaMean, cfg$betaSD))
  else
    gMAP(cbind(y, y.se) ~ 1 | study, weights = n, family = gaussian, data = d, tau.dist = "HalfNormal", tau.prior = cfg$tauScale, beta.prior = cbind(cfg$betaMean, cfg$betaSD))
  dr <- fit$draws
  pool <- function(v) as.numeric(dr[, , v])
  pred <- pool("theta_resp_pred"); beta <- pool("beta[1]"); tau <- pool("tau[1]")
  div <- sum(fit$draws_diag[, , "divergent__"])
  rh <- max(sapply(c("beta[1]", "tau[1]", "theta_resp_pred"), function(v) rhat(dr[, , v])))
  qp <- q3(pred); qt <- q3(tau)
  res <- list(id = cfg$id, index = index, seed = 36000 + index, divergent = div, rhat_max = rh, ndraws = length(pred),
    oracle_ok = (div == 0 && rh <= 1.01),
    pred = list(mean = mean(pred), sd = sd(pred), q = qp$q, mcse = list(mean = mcse_mean(pred), sd = mcse_sd(pred), q = qp$mcse)),
    beta = list(mean = mean(beta), sd = sd(beta), mcse = list(mean = mcse_mean(beta), sd = mcse_sd(beta))),
    tau = list(mean = mean(tau), median = qt$q[2], mcse = list(mean = mcse_mean(tau), median = qt$mcse[2])))
  ## automixfit on the gMAP object (RBesT's own EM + AIC choice), then robustify(0.2) and the three ESS methods
  mx <- try(suppressMessages(automixfit(pred[seq(1, length(pred), by = floor(length(pred) / 4000))], type = if (cfg$family == "binomial") "beta" else "norm")), silent = TRUE)
  if (inherits(mx, "try-error")) { res$mix <- list(error = conditionMessage(attr(mx, "condition"))); return(res) }
  sm <- summary(mx)
  ess1 <- function(m, me) { r <- try(suppressWarnings(if (cfg$family == "binomial") ess(m, method = me) else ess(m, method = me, sigma = cfg$sigma)), silent = TRUE); if (inherits(r, "try-error")) NA_real_ else as.numeric(r) }
  rob <- if (cfg$family == "binomial") robustify(mx, weight = 0.2, mean = 0.5) else robustify(mx, weight = 0.2, mean = sm[["mean"]], sigma = cfg$sigma)
  res$mix <- list(type = if (cfg$family == "binomial") "beta" else "norm", K = ncol(mx), comps = lapply(seq_len(ncol(mx)), function(j) num(unclass(mx)[1:3, j])),
    mean = sm[["mean"]], sd = sm[["sd"]], ess_map = list(moment = ess1(mx, "moment"), morita = ess1(mx, "morita"), elir = ess1(mx, "elir")),
    ess_robust = list(moment = ess1(rob, "moment"), morita = ess1(rob, "morita"), elir = ess1(rob, "elir")))
  res
}

if (mode == "run") {
  shard <- as.integer(args[2]); nsh <- as.integer(args[3]); outdir <- args[4]
  dir.create(outdir, showWarnings = FALSE, recursive = TRUE)
  options(RBesT.MC.chains = 4, RBesT.MC.warmup = 2000, RBesT.MC.iter = 7000, RBesT.MC.thin = 1)
  cf <- corpus(); stopifnot(length(cf) == 85)
  ord <- if (length(args) >= 5 && args[5] == "rev") rev(seq_along(cf)) else seq_along(cf)   # a second worker can start from the far end
  for (i in ord) if ((i - 1) %% nsh == shard - 1 || nsh == 1) {
    f <- file.path(outdir, sprintf("cfg%03d.json", i)); if (file.exists(f)) next
    r <- fit1(cf[[i]], i); r$cfg <- cf[[i]]
    write(toJSON(r, auto_unbox = TRUE, digits = NA, null = "null"), f); cat("done", i, cf[[i]]$id, "\n")
  }
} else if (mode == "merge") {
  files <- sort(list.files(args[2], pattern = "^cfg.*json$", full.names = TRUE)); stopifnot(length(files) == 85)
  ver <- paste0('"R ', R.version$major, ".", R.version$minor, "; RBesT ", as.character(packageVersion("RBesT")), "; rstan ", as.character(packageVersion("rstan")), "; posterior ", as.character(packageVersion("posterior")), '"')
  cat('{"reference":', ver, ',\n"mcmc":{"chains":4,"warmup":2000,"post_warmup_per_chain":5000,"thin":1,"seed":"set.seed(36000 + index) before each gMAP"},\n"configs":[\n', sep = "")
  cat(paste(vapply(files, function(f) paste(readLines(f, warn = FALSE), collapse = ""), ""), collapse = ",\n"), "\n]}\n", sep = "")
}
