# Monte Carlo (MCMC) reference with MCMCglmm (Amendment A1: replaces brms, which cannot compile Stan models on the
# available nodes). MCMCglmm's parameter-expanded prior (V = 1, nu, alpha.mu = 0, alpha.V = A^2) puts a half-t(nu, A)
# prior on each random-effect SD (Gelman 2006; Hadfield, MCMCglmm CourseNotes): nu = 1 gives half-Cauchy(A).
# Configurations P2 (half-Cauchy 0.5) and P3 (half-t(3, 1)) can therefore be matched exactly; P1 (half-normal) cannot.
# The residual ("units") variance is fixed at 1e-8 so the known sampling variances enter through mev.
# Usage: Rscript --vanilla mcmcglmm-oracle.R corpus.json mcmcglmm-oracle.json [SMOKE]
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) >= 2)
SMOKE <- length(args) >= 3 && args[3] == "SMOKE"
suppressPackageStartupMessages({ library(MCMCglmm); library(posterior) })
corpus <- jsonlite::fromJSON(args[1], simplifyVector = TRUE)$corpus
toDF <- function(rows) { d <- as.data.frame(rows, stringsAsFactors = FALSE); d$cluster <- factor(d$cluster, levels = unique(d$cluster)); d$esrow <- factor(seq_len(nrow(d))); d }
vtyp <- function(v) { w <- 1 / v; k <- length(v); (k - 1) * sum(w) / (sum(w)^2 - sum(w^2)) }
pe <- function(nu, A) list(V = 1, nu = nu, alpha.mu = 0, alpha.V = A^2)
priors <- list(
  P2 = list(B = list(mu = 0, V = diag(1) * 100), G = list(G1 = pe(1, 0.5), G2 = pe(1, 0.5)), R = list(V = 1e-8, fix = 1)),
  P3 = list(B = list(mu = 0, V = diag(1) * 1), G = list(G1 = pe(3, 1), G2 = pe(3, 1)), R = list(V = 1e-8, fix = 1)),
  # P4: inverse-Wishart (V, nu) on each variance = inverse-gamma(nu/2, nu*V/2) = IG(2, 0.05)
  P4 = list(B = list(mu = 0, V = diag(1) * 100), G = list(G1 = list(V = 0.025, nu = 4), G2 = list(V = 0.025, nu = 4)), R = list(V = 1e-8, fix = 1)))
LONG <- if (SMOKE) c(nitt = 23000, burnin = 3000, thin = 5) else c(nitt = 1010000, burnin = 10000, thin = 25)
runChain <- function(d, pr, seed, nitt, burnin, thin) {
  set.seed(seed); warns <- character()
  f <- withCallingHandlers(MCMCglmm(y ~ 1, random = ~ cluster + esrow, mev = d$v, data = d, prior = pr, nitt = nitt, burnin = burnin, thin = thin, verbose = FALSE, pr = TRUE),
    warning = function(w) { warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning") })
  lev1 <- paste0("cluster.", levels(d$cluster)[1])
  list(mu = as.numeric(f$Sol[, "(Intercept)"]), sb = sqrt(as.numeric(f$VCV[, "cluster"])), sw = sqrt(as.numeric(f$VCV[, "esrow"])),
       rc = as.numeric(f$Sol[, lev1]), warnings = warns)
}
qs <- c(0.025, 0.5, 0.975)
summ <- function(ch, d, seed) {
  M <- function(nm) sapply(ch, `[[`, nm)   # iterations x chains
  mu <- M("mu"); sb <- M("sb"); sw <- M("sw"); rc <- M("rc")
  set.seed(seed + 99); z <- function() array(rnorm(length(mu)), dim = dim(mu))
  pnew <- mu + sb * z() + sw * z(); pold <- mu + rc + sw * z()
  icc <- sb^2 / (sb^2 + sw^2); i2b <- sb^2 / (sb^2 + sw^2 + vtyp(d$v))
  q <- function(x, nm) { out <- list(); out[[paste0(nm, "_mean")]] <- list(est = mean(x), mcse = mcse_mean(x))
    for (p in qs) out[[sprintf("%s_q%03d", nm, round(p * 1000))]] <- list(est = unname(quantile(x, p)), mcse = mcse_quantile(x, probs = p)); out }
  qq <- function(x, p) list(est = unname(quantile(x, p)), mcse = mcse_quantile(x, probs = p))
  res <- c(q(mu, "mu"), list(mu_sd = list(est = sd(mu), mcse = mcse_sd(mu))), q(sb, "sb"), q(sw, "sw"),
    list(pnew_q025 = qq(pnew, .025), pnew_q975 = qq(pnew, .975), pold_q025 = qq(pold, .025), pold_q975 = qq(pold, .975),
         icc_mean = list(est = mean(icc), mcse = mcse_mean(icc)), i2b_mean = list(est = mean(i2b), mcse = mcse_mean(i2b))))
  dg <- list(draws = length(mu), chains = ncol(mu), warnings = unique(unlist(lapply(ch, `[[`, "warnings"))))
  for (v in list(list("mu", mu), list("sb", sb), list("sw", sw))) dg[[v[[1]]]] <- list(rhat = rhat(v[[2]]), ess_bulk = ess_bulk(v[[2]]), ess_tail = ess_tail(v[[2]]))
  list(q = res, diag = dg)
}
gate <- function(dg) all(sapply(dg[c("mu", "sb", "sw")], function(z) is.finite(z$rhat) && z$rhat <= 1.01 && z$ess_bulk >= 400 && z$ess_tail >= 400))
long <- list()
for (pl in list(c("K","P4"), c("A","P4"), c("B","P4"), c("C","P4"), c("K","P2"), c("A","P2"), c("K","P3"), c("A","P3"))) {
  key <- paste(pl, collapse = "_"); d <- toDF(corpus[[pl[1]]]); t0 <- Sys.time()
  ch <- lapply(1:4, function(s) runChain(d, priors[[pl[2]]], s, LONG[["nitt"]], LONG[["burnin"]], LONG[["thin"]]))
  s <- summ(ch, d, 1); s$settings <- paste(names(LONG), LONG, collapse = ","); s$gate <- gate(s$diag)
  s$seconds <- as.numeric(difftime(Sys.time(), t0, units = "secs")); long[[key]] <- s
  cat(key, "gate", s$gate, "sec", round(s$seconds), "\n"); rm(ch); gc()
}
# R1: MCMCglmm default settings (nitt 13000, burnin 3000, thin 10 -> 1000 draws, one chain), 5 seeds, K and A under P4
defaults <- list()
for (ds in c("K", "A")) for (sd in if (SMOKE) 1 else 1:5) {
  d <- toDF(corpus[[ds]]); ch <- list(runChain(d, priors$P4, 100 + sd, 13000, 3000, 10))
  defaults[[paste0(ds, "_P4_seed", 100 + sd)]] <- summ(ch, d, 100 + sd)
}
# R5: single cluster (S3) under P4, long single-chain run x 4 chains
d3 <- toDF(corpus$S3)
ch3 <- lapply(1:4, function(s) runChain(d3, priors$P4, 300 + s, LONG[["nitt"]], LONG[["burnin"]], LONG[["thin"]]))
s3 <- summ(ch3, d3, 3)
# Prior-shape check for the parameter-expanded prior: data made uninformative (v = 1e6)
dpc <- toDF(corpus$K); dpc$v <- rep(1e6, nrow(dpc))
chp <- lapply(1:4, function(s) runChain(dpc, priors$P2, 500 + s, LONG[["nitt"]], LONG[["burnin"]], LONG[["thin"]]))
sbp <- sapply(chp, `[[`, "sb")
priorCheck <- lapply(c(0.25, 0.5, 0.75), function(p) list(p = p, est = unname(quantile(sbp, p)), mcse = mcse_quantile(sbp, probs = p), halfCauchy = 0.5 * tan(pi * p / 2)))
chp4 <- lapply(1:4, function(s) runChain(dpc, priors$P4, 600 + s, LONG[["nitt"]], LONG[["burnin"]], LONG[["thin"]]))
sbp4 <- sapply(chp4, `[[`, "sb")
priorCheckIG <- lapply(c(0.025, 0.25, 0.5, 0.75, 0.975), function(p) list(p = p, est = unname(quantile(sbp4, p)), mcse = mcse_quantile(sbp4, probs = p), invGamma = sqrt(0.05 / qgamma(1 - p, 2))))
jsonlite::write_json(list(
  versions = list(R = R.version.string, MCMCglmm = as.character(packageVersion("MCMCglmm")), posterior = as.character(packageVersion("posterior"))),
  smoke = SMOKE, long = long, defaults = defaults, singleCluster = s3, priorCheckExpanded = priorCheck, priorCheckIG = priorCheckIG), args[2], digits = NA, auto_unbox = TRUE, pretty = TRUE)
cat("DONE\n")
