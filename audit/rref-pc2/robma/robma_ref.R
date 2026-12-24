## RoBMA 5.0.0 reference for the robma page's four-model ensemble (shared/robma.js).
## The page's models: mu ~ N(0, muSD^2) vs mu = 0, tau ~ half-N(0, tauSD^2) vs tau = 0, equal prior weights 1/4.
## RoBMA 5.0.0 BMA(): the same four models as a single JAGS spike-and-slab fit (no publication-bias models).
## Datasets: every dataset of hub/shared/tests/unit/robma-r-validation.json (17 datasets x 3 prior scales) plus the
## A11 oracle cases (robma/tests/A11.test.cjs) that JAGS can represent.  Prior weights are ALWAYS equal here,
## including the 3rd validation scenario whose page prior was unequal (page re-run with equal weights, see run_page.cjs).
## Output: robma_ref.json, one record per case. Run from repo root: Rscript audit/rref-pc2/robma/robma_ref.R
suppressMessages({ library(RoBMA); library(jsonlite) })
OUT <- Sys.getenv("RREF_OUT", "audit/rref-pc2/robma/robma_ref.json"); SEED0 <- as.integer(Sys.getenv("RREF_SEED0", "1000"))
SAMPLE <- as.integer(Sys.getenv("RREF_SAMPLE", "20000")); CHAINS <- 4L
fx <- fromJSON("hub/shared/tests/unit/robma-r-validation.json", simplifyVector = FALSE)$cases
cases <- lapply(seq_along(fx), function(i) { c <- fx[[i]]
  list(case = sprintf("val%02d_%s_mu%s_tau%s", i, c$id, c$muSD, c$tauSD), src = "robma-r-validation",
       yi = unlist(c$yi), sei = unlist(c$sei), muSD = c$muSD, tauSD = c$tauSD) })
a11 <- list(  # typed exactly as in robma/tests/A11.test.cjs INPUT
  a11 = list(c(1, 1), rep(2^-30, 2)), tiny_1e9 = list(c(0.4, 0.5), c(1e-9, 2e-9)), tiny_diff = list(c(0.1, 0.9), c(1e-8, 1e-8)),
  mixed = list(c(0.2, 0.25, 0.6), c(1e-7, 0.1, 0.3)), tiny_1e6 = list(c(1, 1, 1), rep(1e-6, 3)),
  ordinary = list(c(0.2, 0.5, -0.1, 0.35), c(0.1, 0.2, 0.15, 0.12)), k1 = list(0.3, 0.2), wide = list(c(0.5, -0.4), c(2, 3)),
  null_tight = list(c(0, 0), c(1e-5, 1e-5)), raw_scale = list(c(-120, 150, 80, -90, 200, -140, 110, 30), rep(5, 8)),
  far = list(c(-1000, 1000), c(1, 1)))
for (n in names(a11)) cases[[length(cases) + 1]] <- list(case = paste0("A11_", n), src = "A11", yi = a11[[n]][[1]], sei = a11[[n]][[2]], muSD = 1, tauSD = 1)
if (nzchar(Sys.getenv("RREF_ONLY"))) cases <- cases[grepl(Sys.getenv("RREF_ONLY"), vapply(cases, `[[`, "", "case"))]
fit1 <- function(cs, seed) {
  t0 <- Sys.time(); warns <- character(0)
  f <- withCallingHandlers(tryCatch(
    BMA(yi = cs$yi, sei = cs$sei, measure = "GEN",
        prior_effect = prior("normal", list(0, cs$muSD)), prior_heterogeneity = prior("normal", list(0, cs$tauSD), truncation = list(0, Inf)),
        prior_effect_null = prior("spike", list(0)), prior_heterogeneity_null = prior("spike", list(0)),
        sample = SAMPLE, burnin = 2000, adapt = 500, chains = CHAINS, seed = seed, silent = TRUE,
        convergence_checks = set_convergence_checks(max_Rhat = 1e6, min_ESS = 0, max_error = 1e6, max_SD_error = 1)),
    error = function(e) e), warning = function(w) { warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning") })
  if (inherits(f, "error")) return(list(case = cs$case, src = cs$src, yi = cs$yi, sei = cs$sei, muSD = cs$muSD, tauSD = cs$tauSD, seed = seed, error = conditionMessage(f), warnings = warns))
  S <- f$summary; m <- f$fit$mcmc
  ## joint model probabilities from the two indicators (1 = null, 2 = alternative; first column group order checked by name)
  ci <- function(nm) lapply(m, function(ch) ch[, nm])
  mi <- ci("mu_indicator"); ti <- ci("tau_indicator")
  joint <- sapply(1:2, function(a) sapply(1:2, function(b) sapply(seq_along(mi), function(k) mean(mi[[k]] == a & ti[[k]] == b))))  # chains x ...
  jm <- matrix(NA_real_, 4, 2, dimnames = list(c("H0FE", "H1FE", "H0RE", "H1RE"), c("p", "se")))
  idx <- list(H0FE = c(1, 1), H1FE = c(2, 1), H0RE = c(1, 2), H1RE = c(2, 2))
  for (nm in names(idx)) { pc <- sapply(seq_along(mi), function(k) mean(mi[[k]] == idx[[nm]][1] & ti[[k]] == idx[[nm]][2])); jm[nm, ] <- c(mean(pc), sd(pc) / sqrt(length(pc))) }
  row <- function(r) as.list(S[r, c("Mean", "MCMC_error", "ESS", "R_hat")])
  list(case = cs$case, src = cs$src, yi = cs$yi, sei = cs$sei, muSD = cs$muSD, tauSD = cs$tauSD, seed = seed,
       pEffect = row("mu (inclusion)"), pHetero = row("tau (inclusion)"), muMA = row("mu"), tauMA = row("tau"),
       jointProb = lapply(setNames(1:4, rownames(jm)), function(i) as.list(jm[i, ])), converged = isTRUE(f$fit$converged),
       seconds = as.numeric(difftime(Sys.time(), t0, units = "secs")), warnings = warns)
}
res <- list()
for (i in seq_along(cases)) { cs <- cases[[i]]; cat(sprintf("[%d/%d] %s ...", i, length(cases), cs$case)); flush.console()
  res[[i]] <- fit1(cs, seed = SEED0 + i); cat(if (is.null(res[[i]]$error)) sprintf(" %.0fs\n", res[[i]]$seconds) else paste(" ERROR:", res[[i]]$error, "\n")); flush.console()
  writeLines(toJSON(list(sample = SAMPLE, chains = CHAINS, results = res), auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null"), OUT) }
vers <- list(R = R.version.string, RoBMA = as.character(packageVersion("RoBMA")), BayesTools = as.character(packageVersion("BayesTools")),
             rjags = as.character(packageVersion("rjags")), JAGS = as.character(rjags::jags.version()), jsonlite = as.character(packageVersion("jsonlite")))
writeLines(toJSON(list(versions = vers, sample = SAMPLE, chains = CHAINS, results = res), auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null"), OUT)
cat("done\n")
