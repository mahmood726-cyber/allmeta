## B6 R validation, part 2: robma page (four-model effect x heterogeneity averaging) on the Normand 1999 SMD data.
## (a) independent R implementation, not a package: closed-form/quadrature marginal likelihoods of the four models.
## (b) RoBMA package with the same four models (prior_bias = NULL), three seeds, MCMC via JAGS.
## (c) the page's own exported script run unchanged (adds publication-bias models, so NOT comparable to the page's 4-model result).
args <- commandArgs(TRUE); do_pkg <- !("--indep-only" %in% args)
y  <- c(-0.355169640940107,-0.347940022739099,-2.31756916016373,-1.88798225293685,-0.383964141169701,0.172148669069591,0.272052073852932,-0.424596271894261,0.289556230080755)
se <- c(0.11430081163985539,0.25390721946974387,0.21403763753177335,0.40077142604753274,0.4532474802932985,0.19212123776501625,0.2454936370589525,0.12191406161445324,0.19045139578919998)
cat("R:", R.version.string, "\n")
## model: y_i ~ N(mu, se_i^2 + tau^2); H1: mu ~ N(0,1) else mu = 0; random: tau ~ half-normal(0,1) else tau = 0; four models, prior prob 1/4 each
lml_given_tau <- function(t, effect) {   # log marginal likelihood of y given tau, mu integrated analytically (N(0,1) prior) or fixed at 0
  V <- se^2 + t^2; W <- 1/V
  if (!effect) return(sum(dnorm(y, 0, sqrt(V), log = TRUE)))
  A <- sum(W) + 1; B <- sum(W*y)
  sum(dnorm(y, 0, sqrt(V), log = TRUE)) + 0.5*B^2/A - 0.5*log(A)   # = log N(y; 0, diag(V) + 11') , exact
}
post_mean_mu <- function(t) { W <- 1/(se^2+t^2); sum(W*y)/(sum(W)+1) }
LF <- function(effect) lml_given_tau(0, effect)
LR <- function(effect) { f <- function(t) vapply(t, function(x) lml_given_tau(x, effect), 0); m <- optimize(f, c(0, 5), maximum = TRUE)$objective
  integrand <- function(t) exp(f(t) - m) * 2*dnorm(t, 0, 1)
  m + log(integrate(integrand, 0, Inf, rel.tol = 1e-12, subdivisions = 2000L)$value) }
lm4 <- c(H0f = LF(FALSE), H1f = LF(TRUE), H0r = LR(FALSE), H1r = LR(TRUE))
pp <- exp(lm4 - max(lm4)); pp <- pp/sum(pp)
bf_eff <- (pp["H1f"] + pp["H1r"])/(pp["H0f"] + pp["H0r"]); bf_het <- (pp["H0r"] + pp["H1r"])/(pp["H0f"] + pp["H1f"])
## model-averaged effect: H1 models only contribute their posterior mean of mu
mu_f <- post_mean_mu(0)
mu_r <- { f <- function(t) exp(lml_given_tau(t, TRUE) - max(lm4)) * 2*dnorm(t, 0, 1)
  integrate(function(t) vapply(t, function(x) f(x)*post_mean_mu(x), 0), 0, Inf, rel.tol = 1e-12)$value / integrate(function(t) vapply(t, f, 0), 0, Inf, rel.tol = 1e-12)$value }
mu_avg <- pp["H1f"]*mu_f + pp["H1r"]*mu_r
cmp <- function(q, page, r, tol) cat(sprintf("%-34s page %-12.6g independent R %-12.6g |diff| %.2e  tol %.0e  %s\n", q, page, r, abs(page-r), tol, if (abs(page-r) <= tol) "agree" else "DISAGREE"))
cat("\n(a) independent R implementation, not a package\n")
cmp("inclusion BF, effect", 1.14, bf_eff, 5e-3); cmp("P(effect)", 0.532, pp["H1f"]+pp["H1r"], 5e-4)
cmp("inclusion BF, heterogeneity (rel.)", 8.624e19, bf_het, 5e-3*8.624e19); cmp("P(H0 random)", 0.468, pp["H0r"], 5e-4); cmp("P(H1 random)", 0.532, pp["H1r"], 5e-4)
cmp("model-averaged effect", -0.2566, mu_avg, 5e-4)
cat(sprintf("exact BF_effect %.6f ; BF_het %.5e ; mu_avg %.6f ; post probs %s\n", bf_eff, bf_het, mu_avg, paste(sprintf("%s=%.6f", names(pp), pp), collapse = " ")))
if (do_pkg) {
  suppressPackageStartupMessages(library(RoBMA)); cat("\n(b) RoBMA", as.character(packageVersion("RoBMA")), "with prior_bias = NULL (four effect x heterogeneity models)\n")
  for (sd in c(1, 2, 3)) {
    fit <- RoBMA(yi = y, sei = se, measure = "SMD", prior_effect = prior("normal", list(0, 1)),
                 prior_heterogeneity = prior("normal", list(0, 1), truncation = list(0, Inf)), prior_bias = NULL, seed = sd, chains = 4, sample = 10000, burnin = 5000, silent = TRUE)
    cat("seed", sd, "\n"); print(summary(fit))
  }
  cat("\n(c) page-exported full script (with bias models) is run separately: see robma_exported_run.txt\n")
}
