## B6 R validation, part 1: bayesmeta (and metafor for the plug-in tau^2) against the page numbers captured in out/page_*.txt
## Data: metadat::dat.normand1999, escalc SMD (as in the use case), and MD. Page values are copied from the page runs (out/).
suppressPackageStartupMessages({library(bayesmeta); library(metafor)})
cat("R:", R.version.string, "| bayesmeta", as.character(packageVersion("bayesmeta")), "| metafor", as.character(packageVersion("metafor")), "\n")
y  <- c(-0.355169640940107,-0.347940022739099,-2.31756916016373,-1.88798225293685,-0.383964141169701,0.172148669069591,0.272052073852932,-0.424596271894261,0.289556230080755)
vi <- c(0.0130646755415297,0.0644688760988567,0.0458121102801828,0.160617735936173,0.205433278392224,0.0369105700003619,0.0602671258364327,0.0148630384193327,0.0362717341580545)
se <- sqrt(vi)
ym <- c(-20,-2,-55,-71,-4,1,11,-10,7)
sm <- c(6.364591358416977,1.442444162278153,3.9621211182734615,12.256517540566824,4.160251471689218,1.0804357595430305,9.725694142821622,2.512146350165487,4.454470528840402)
row <- function(q, page, r, tol) cat(sprintf("%-46s page %-12.6g R %-12.6g |diff| %.2e  tol %.0e  %s\n", q, page, r, abs(page-r), tol, if (abs(page-r) <= tol) "agree" else "DISAGREE"))
tight <- list(delta = 0.0005, epsilon = 1e-5)   # finer than the bayesmeta default grid (delta 0.01, epsilon 0.0001)

## ---- A. Full Bayesian panel, flat effect prior, half-normal tau ----
full <- function(label, y, s, scale, page) {
  bm <- bayesmeta(y = y, sigma = s, tau.prior = function(t) dhalfnormal(t, scale = scale), delta = tight$delta, epsilon = tight$epsilon)
  et <- bm$qposterior(mu.p = c(.025, .975)); S <- bm$summary
  cat("\n== ", label, ": half-normal(", scale, ") tau, flat mu (bayesmeta, delta=", tight$delta, ", epsilon=", tight$epsilon, ")\n", sep = "")
  tol <- 2e-3 * max(1, abs(page$mu_mean))   # tolerance stated: 0.2% of the effect scale (bayesmeta is a grid/interpolation method)
  row("tau mean", page$tau_mean, S["mean", "tau"], 2e-3 * max(1, page$tau_mean))
  row("tau SD", page$tau_sd, S["sd", "tau"], 2e-3 * max(1, page$tau_mean))
  row("mu median", page$mu_med, S["median", "mu"], tol)
  row("mu mean", page$mu_mean, S["mean", "mu"], tol)
  row("mu SD", page$mu_sd, S["sd", "mu"], tol)
  row("mu 95% equal-tailed lower", page$mu_lo, et[1], tol)
  row("mu 95% equal-tailed upper", page$mu_hi, et[2], tol)
  row("mu 95% shortest lower", page$mu_slo, S["95% lower", "mu"], tol)
  row("mu 95% shortest upper", page$mu_shi, S["95% upper", "mu"], tol)
  row("predictive (theta new) SD", page$th_sd, S["sd", "theta"], 5e-3 * max(1, page$th_sd))
}
onlyC <- "--only-C" %in% commandArgs(TRUE)
if (!onlyC) full("SMD (page: bayesian-ma Full Bayesian panel)", y, se, 1,
     list(tau_mean=0.96309, tau_sd=0.262926, mu_med=-0.535279, mu_mean=-0.537008, mu_sd=0.343795, mu_lo=-1.2286, mu_hi=0.145612, mu_slo=-1.22642, mu_shi=0.14777, th_sd=1.05587))
if (!onlyC) full("MD (page: bayesian-ma Full Bayesian panel)", ym, sm, 10,
     list(tau_mean=21.2825, tau_sd=4.17836, mu_med=-14.6663, mu_mean=-14.7281, mu_sd=7.49562, mu_lo=-29.7692, mu_hi=-0.0160815, mu_slo=-29.6771, mu_shi=0.073985, th_sd=22.9475))

## ---- B. Conjugate (plug-in) page: Paule-Mandel tau^2 from metafor, effect posterior from bayesmeta's conditional posterior at that tau ----
conj <- function(label, y, s, prior_sd, page) {
  t2 <- rma(y, sei = s, method = "PM", control = list(tol = 1e-12, maxiter = 10000))$tau2
  bm <- bayesmeta(y = y, sigma = s, mu.prior.mean = 0, mu.prior.sd = prior_sd, tau.prior = function(t) dhalfnormal(t, scale = 1))
  cm <- bm$cond.moment(tau = sqrt(t2)); m <- cm[, "mean"]; sd <- cm[, "sd"]
  cat("\n== ", label, ": PM plug-in (metafor ", as.character(packageVersion("metafor")), "), prior N(0,", prior_sd, "^2) (bayesmeta cond.moment at tau = sqrt(tau2_PM))\n", sep = "")
  row("tau^2 (PM)", page$t2, t2, 5e-5 * max(1, page$t2))
  row("posterior mean", page$m, m, 5e-4)
  row("95% CrI lower", page$lo, m - qnorm(.975) * sd, 5e-4)
  row("95% CrI upper", page$hi, m + qnorm(.975) * sd, 5e-4)
  row("P(theta < 0)", page$p, pnorm(0, m, sd), 5e-4)
}
if (!onlyC) conj("SMD", y, se, 1, list(t2=0.7943, m=-0.490, lo=-1.069, hi=0.089, p=0.951))
if (!onlyC) conj("MD",  ym, sm, 40, list(t2=728.2511, m=-14.382, lo=-31.981, hi=3.216, p=0.945))

## ---- C. bma-tau-priors: six tau priors, flat mu. Evidence of each prior = integral of prior(tau) * marginal likelihood of tau (bayesmeta likelihood) ----
priors <- list(
  "halfNormal(0.5)"    = function(t) dhalfnormal(t, scale = 0.5),
  "halfNormal(1.0)"    = function(t) dhalfnormal(t, scale = 1),
  "halfCauchy(0.5)"    = function(t) dhalfcauchy(t, scale = 0.5),
  "halfCauchy(1.0)"    = function(t) dhalfcauchy(t, scale = 1),
  "invGamma(0.1, 0.1)" = function(t) ifelse(t > 0, exp(log(2) + log(t) + 0.1*log(0.1) - lgamma(0.1) - 1.1*log(t^2) - 0.1/t^2), 0),  # tau^2 ~ InvGamma(0.1,0.1), density on tau
  "uniform(5)"         = function(t) dunif(t, 0, 5))
pw <- c(0.1596917133324104,0.27681693450963835,0.1612341711040835,0.18927007430902143,0.09173650819617296,0.12125059854867339)
pm <- c(-0.5329680444067258,-0.5370077106868306,-0.5359052906561556,-0.5371246336588692,-0.5371246865835733,-0.5391385481978502)
ps <- c(0.294570440494441,0.34379527759375567,0.33563229881904777,0.35062700555392,0.3529821451500986,0.38871606048860885)
bms <- lapply(priors, function(f) bayesmeta(y = y, sigma = se, tau.prior = f, delta = tight$delta, epsilon = tight$epsilon))
Lt <- function(t) vapply(t, function(x) bms[[1]]$likelihood(tau = x), 0)   # marginal likelihood of tau, mu integrated under flat prior (same constant for every prior)
ub <- c(Inf, Inf, Inf, Inf, Inf, 5)
Z <- sapply(seq_along(priors), function(j) { g <- function(t) priors[[j]](t) * Lt(t)
  if (is.finite(ub[j])) integrate(g, 0, ub[j], rel.tol = 1e-10)$value else integrate(g, 0, Inf, rel.tol = 1e-10)$value })
cat("evidence (integral of prior x bayesmeta marginal likelihood of tau):", format(Z, digits = 6), "\n")
w <- Z / sum(Z)
cat("\n== bma-tau-priors, SMD, six tau priors (bayesmeta per-prior posterior; weights from bayesmeta marginal likelihood of tau)\n")
for (j in seq_along(priors)) { S <- bms[[j]]$summary
  row(paste(names(priors)[j], "weight"), pw[j], w[j], 5e-4)
  row(paste(names(priors)[j], "mu mean"), pm[j], S["mean","mu"], 2e-3)
  row(paste(names(priors)[j], "mu SD"), ps[j], S["sd","mu"], 2e-3) }
mu_b <- sum(w * sapply(bms, function(b) b$summary["mean","mu"]))
sd_b <- sqrt(sum(w * sapply(bms, function(b) b$summary["sd","mu"]^2 + b$summary["mean","mu"]^2)) - mu_b^2)
Fm <- function(x) sum(w * sapply(bms, function(b) b$pposterior(mu = x)))
qm <- function(p) uniroot(function(x) Fm(x) - p, c(-4, 3), tol = 1e-10)$root
row("BMA mu", -0.5364760879809527, mu_b, 2e-3); row("BMA SE (post)", 0.3431630262948197, sd_b, 2e-3)
row("BMA 95% CrI lower", -1.226100502856779, qm(.025), 2e-3); row("BMA 95% CrI upper", 0.14322997290606215, qm(.975), 2e-3)
