## B6 R validation, part 4: mapriors page vs RBesT gMAP (Stan MCMC) on RBesT::AS (8 studies), page defaults:
## binomial, tau ~ HalfNormal(1), beta ~ N(0, 2^2), robust weight 0.2 (vague mean 0.5). Page values from out/page_mapriors_AS.txt.
suppressPackageStartupMessages(library(RBesT))
cat("R:", R.version.string, "| RBesT", as.character(packageVersion("RBesT")), "\n")
d <- data.frame(study = 1:8, r = c(23,12,19,9,39,6,9,10), n = c(107,44,51,39,139,20,78,35))
page <- list(map_mean = 0.258527, map_sd = 0.0871839, map_lo = 0.108537, map_hi = 0.481677, rob_mean = 0.306822, rob_ess_moment = 5.63037, rob_ess_morita = 47.0483, rob_ess_elir = 24.1897,
             map_ess_moment = 24.2190, map_ess_morita = 55.2775, map_ess_elir = 34.6892, quad_mean = 0.258278)
res <- NULL
for (sd in c(20261104, 1, 2, 3, 4)) {
  set.seed(sd)
  fit <- gMAP(cbind(r, n - r) ~ 1 | study, data = d, family = binomial, tau.dist = "HalfNormal", tau.prior = 1, beta.prior = cbind(0, 2), chains = 4, iter = 20000, warmup = 5000, thin = 1)
  mon <- tryCatch(rstan::summary(fit$fit, pars = c("beta", "tau"))$summary[, c("Rhat", "n_eff")], error = function(e) NULL)
  map <- automixfit(fit); rob <- robustify(map, weight = 0.2, mean = 0.5)
  q <- qmix(map, c(0.025, 0.975))
  res <- rbind(res, data.frame(seed = sd, map_mean = summary(map)["mean"], map_sd = summary(map)["sd"], map_lo = q[1], map_hi = q[2], rob_mean = summary(rob)["mean"],
     rob_ess_moment = ess(rob, "moment"), rob_ess_morita = ess(rob, "morita"), rob_ess_elir = ess(rob, "elir"), map_ess_moment = ess(map, "moment"), map_ess_morita = ess(map, "morita"), map_ess_elir = ess(map, "elir"),
     ncomp = length(map[1,]), rhat_max = if (is.null(mon)) NA else max(mon[, "Rhat"]), neff_min = if (is.null(mon)) NA else min(mon[, "n_eff"])))
}
rownames(res) <- NULL; options(width = 200); print(round(res, 4))
cat("\nconvergence gate (Stan, 4 chains x 15000 kept): Rhat max <", 1.01, ":", all(res$rhat_max < 1.01, na.rm = TRUE), "; n_eff min >", 400, ":", all(res$neff_min > 400, na.rm = TRUE), "\n")
cat("\nPage vs RBesT over 5 seeds (page value | RBesT min..max | in range?)\n")
for (q in c("map_mean","map_sd","map_lo","map_hi","rob_mean","rob_ess_moment","rob_ess_morita","rob_ess_elir","map_ess_moment","map_ess_morita","map_ess_elir")) {
  r <- range(res[[q]]); cat(sprintf("%-16s page %-9.4f RBesT %.4f .. %.4f  %s\n", q, page[[q]], r[1], r[2], if (page[[q]] >= r[1] && page[[q]] <= r[2]) "inside seed range" else if (abs(page[[q]]-mean(r)) <= 0.05*abs(mean(r))) "outside range, within 5% of mid" else "OUTSIDE"))
}
cat("\nNote: Morita ESS differs across RBesT seeds because it depends on the fitted mixture shape; the page fits its own mixture to deterministic quadrature output. Quote a range, not a point.\n")
