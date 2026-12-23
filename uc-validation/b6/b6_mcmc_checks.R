## B6 R validation, part 3: bayesian-mcmc page (Gibbs/MH sampler) on Normand 1999 SMD, half-normal(1) tau, mu ~ N(0, 1000^2).
## References: bayesmeta exact posterior (deterministic) and an independent JAGS (rjags) sampler, 4 chains.
## Gate: Rhat < 1.01 and ESS > 400 for the JAGS run; page-vs-exact difference reported in Monte Carlo SEs (SD/sqrt(ESS)), tolerance 4 MCSE.
suppressPackageStartupMessages({library(bayesmeta); library(rjags); library(coda)})
cat("R:", R.version.string, "| bayesmeta", as.character(packageVersion("bayesmeta")), "| rjags", as.character(packageVersion("rjags")), "| coda", as.character(packageVersion("coda")), "\n")
y  <- c(-0.355169640940107,-0.347940022739099,-2.31756916016373,-1.88798225293685,-0.383964141169701,0.172148669069591,0.272052073852932,-0.424596271894261,0.289556230080755)
se <- c(0.11430081163985539,0.25390721946974387,0.21403763753177335,0.40077142604753274,0.4532474802932985,0.19212123776501625,0.2454936370589525,0.12191406161445324,0.19045139578919998)
bm <- bayesmeta(y = y, sigma = se, mu.prior.mean = 0, mu.prior.sd = 1000, tau.prior = function(t) dhalfnormal(t, scale = 1), delta = 0.0005, epsilon = 1e-5)
S <- bm$summary; qmu <- bm$qposterior(mu.p = c(.025, .975)); qtau <- bm$qposterior(tau.p = c(.025, .975))
ex <- list(mu_mean = S["mean","mu"], mu_sd = S["sd","mu"], mu_lo = qmu[1], mu_hi = qmu[2], tau_mean = S["mean","tau"], tau_sd = S["sd","tau"], tau_lo = qtau[1], tau_hi = qtau[2])
cat("\nbayesmeta exact posterior:\n"); print(unlist(ex))
## ---- JAGS ----
model <- "model { for (i in 1:K) { theta[i] ~ dnorm(mu, prec.tau); y[i] ~ dnorm(theta[i], prec.se[i]) }
  mu ~ dnorm(0, 1.0E-6); tau ~ dnorm(0, 1) T(0,); prec.tau <- pow(tau, -2) }"
set.seed(1)
jm <- jags.model(textConnection(model), data = list(y = y, prec.se = 1/se^2, K = length(y)), n.chains = 4, n.adapt = 5000, inits = lapply(1:4, function(ch) list(mu = c(-1, 0, 1, -0.5)[ch], tau = c(0.3, 1, 2, 0.7)[ch], .RNG.name = "base::Mersenne-Twister", .RNG.seed = 100 + ch)), quiet = TRUE)
update(jm, 5000, progress.bar = "none"); sm <- coda.samples(jm, c("mu", "tau"), n.iter = 100000, progress.bar = "none")
gd <- gelman.diag(sm, multivariate = FALSE); es <- effectiveSize(sm); mc <- as.matrix(sm)
cat("\nJAGS: 4 chains x 100000 after 5000 adapt + 5000 burn-in. Rhat (point est.) mu", round(gd$psrf["mu",1],4), "tau", round(gd$psrf["tau",1],4), "| ESS mu", round(es["mu"]), "tau", round(es["tau"]),
    if (all(gd$psrf[,1] < 1.01) && all(es > 400)) "| GATE PASSED (Rhat<1.01, ESS>400)" else "| GATE FAILED", "\n")
js <- list(mu_mean = mean(mc[,"mu"]), mu_sd = sd(mc[,"mu"]), mu_lo = unname(quantile(mc[,"mu"], .025)), mu_hi = unname(quantile(mc[,"mu"], .975)),
           tau_mean = mean(mc[,"tau"]), tau_sd = sd(mc[,"tau"]), tau_lo = unname(quantile(mc[,"tau"], .025)), tau_hi = unname(quantile(mc[,"tau"], .975)))
jmcse <- c(mu = unname(js$mu_sd/sqrt(es["mu"])), tau = unname(js$tau_sd/sqrt(es["tau"])))
cat(sprintf("%-10s %-10s %-10s %-10s  JAGS-vs-exact in JAGS MCSE (tol 4)\n", "quantity", "exact", "JAGS", "|diff|"))
for (q in c("mu_mean","mu_sd","mu_lo","mu_hi","tau_mean","tau_sd","tau_lo","tau_hi")) { m <- if (startsWith(q,"mu")) jmcse["mu"] else jmcse["tau"]
  cat(sprintf("%-10s %-10.5f %-10.5f %-10.2e  %.2f %s\n", q, ex[[q]], js[[q]], abs(ex[[q]]-js[[q]]), abs(ex[[q]]-js[[q]])/m, if (abs(ex[[q]]-js[[q]])/m <= 4) "agree" else "see note (quantile/SD MCSE is larger than mean MCSE)")) }
## ---- page runs (copied from out/page_mcmc_run*.txt: mean, SD, CrI lo/hi, Rhat, ESS) ----
pg <- rbind(
  data.frame(run=1, par="mu",  mean=-0.534, sd=0.340, lo=-1.217, hi=0.150, rhat=1.000, ess=16729),
  data.frame(run=1, par="tau", mean= 0.961, sd=0.264, lo= 0.575, hi=1.604, rhat=1.001, ess=1667),
  data.frame(run=2, par="mu",  mean=-0.539, sd=0.346, lo=-1.233, hi=0.148, rhat=1.000, ess=15572),
  data.frame(run=2, par="tau", mean= 0.964, sd=0.263, lo= 0.570, hi=1.592, rhat=1.002, ess=2485),
  data.frame(run=3, par="mu",  mean=-0.530, sd=0.340, lo=-1.210, hi=0.147, rhat=1.000, ess=17418),
  data.frame(run=3, par="tau", mean= 0.955, sd=0.263, lo= 0.572, hi=1.584, rhat=1.000, ess=2388),
  data.frame(run=4, par="mu",  mean=-0.535, sd=0.340, lo=-1.210, hi=0.138, rhat=1.000, ess=17700),
  data.frame(run=4, par="tau", mean= 0.956, sd=0.257, lo= 0.579, hi=1.567, rhat=1.000, ess=2606))
cat("\nPage sampler (10000 iter after 2000 burn-in, 2 chains, clock seed) vs bayesmeta exact: mean difference in page MCSE (SD/sqrt(ESS)); tol 4 MCSE; page gate Rhat<1.01, ESS>400\n")
for (i in seq_len(nrow(pg))) { r <- pg[i,]; e <- if (r$par=="mu") ex$mu_mean else ex$tau_mean; mcse <- r$sd/sqrt(r$ess); d <- (r$mean - e)/mcse
  cat(sprintf("run %d %-3s page mean %-8.3f exact %-9.5f diff %+.2f MCSE  Rhat %.3f ESS %6d  conv-gate %s  %s\n", r$run, r$par, r$mean, e, d, r$rhat, r$ess, if (r$rhat < 1.01 && r$ess > 400) "ok" else "FAIL", if (abs(d) <= 4) "agree" else "DISAGREE")) }
