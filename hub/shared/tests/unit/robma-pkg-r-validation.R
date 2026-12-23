## robma-pkg-r-validation.R -- the RoBMA R package (BMA(), effect x heterogeneity only, no publication-bias models)
## against the robma page engine (shared/robma.js).
##
## Reference: RoBMA 5.0.0 (Bartos, Maier, Wagenmakers et al.), BMA(): the four-model ensemble
##   {mu = 0 | mu ~ N(0, muSD)} x {tau = 0 | tau ~ N+(0, tauSD)}, equal prior model weights, JAGS + bridge sampling.
##   No bias component is fitted: BMA() has none (RoBMA() would add the PSMA weight-function/PET/PEESE ensemble).
## RoBMA is Monte Carlo: its inclusion Bayes factors carry a bridge-sampling error (reported as error%) and its
## posterior means an MCMC error. The page is deterministic quadrature. The test therefore compares within those errors.
##
## Usage:
##   Rscript robma-pkg-r-validation.R run <config-id> <outdir>     # one configuration (about 20 min each on a loaded machine)
##   Rscript robma-pkg-r-validation.R extract <outdir>               # rebuild fragments from saved fits
##   Rscript robma-pkg-r-validation.R merge <outdir> <out.json>    # combine the fragments
suppressMessages({ library(RoBMA); library(jsonlite) })
D <- list(
  "page-example"  = list(y = c(0.42, 0.18, 0.55, 0.30, 0.12, 0.61, 0.25, 0.38), se = c(0.10, 0.14, 0.20, 0.09, 0.07, 0.22, 0.11, 0.15)),
  "null"          = list(y = c(0.05, -0.08, 0.02, 0.11, -0.04, 0.01), se = c(0.1, 0.12, 0.09, 0.15, 0.11, 0.08)),
  "strong"        = list(y = c(0.8, 0.75, 0.9, 0.82, 0.78), se = c(0.1, 0.12, 0.15, 0.09, 0.11)),
  "heterogeneous" = list(y = c(-0.8, 0.9, 0.1, 1.6, -0.3, 0.7, 1.1), se = c(0.15, 0.2, 0.1, 0.25, 0.18, 0.12, 0.3)))
CFG <- list(
  list(id = "page-example",  data = "page-example",  muSD = 1,   tauSD = 1),
  list(id = "null",          data = "null",          muSD = 1,   tauSD = 1),
  list(id = "strong",        data = "strong",        muSD = 1,   tauSD = 1),
  list(id = "heterogeneous", data = "heterogeneous", muSD = 1,   tauSD = 1),
  list(id = "page-example-narrow", data = "page-example", muSD = 0.5, tauSD = 0.5))
args <- commandArgs(trailingOnly = TRUE)
mode <- if (length(args)) args[1] else "all"
runOne <- function(cfg, outdir) {
  d <- D[[cfg$data]]
  fit <- BMA(yi = d$y, sei = d$se, measure = "GEN",
             prior_effect = prior("normal", list(0, cfg$muSD)),
             prior_heterogeneity = prior("normal", list(0, cfg$tauSD), truncation = list(0, Inf)),
             chains = 4, sample = 5000, burnin = 2000, adapt = 500, seed = 1, parallel = FALSE, silent = TRUE)
  saveRDS(fit, file.path(outdir, paste0("fit-", cfg$id, ".rds")))
  fragOne(cfg, fit, outdir)
}
# fragment from a fitted object: inclusion table (prior/posterior probability, inclusion Bayes factor, its bridge-sampling
# error in percent) and the mu / tau estimate rows with their MCMC errors
fragOne <- function(cfg, fit, outdir) {
  d <- D[[cfg$data]]
  inc <- as.data.frame(unclass(fit$print_summary$summary$inclusion_components)); inc$component <- rownames(inc)
  est <- as.data.frame(unclass(fit$summary)); est$row <- rownames(est)
  fr <- list(id = cfg$id, data = cfg$data, yi = d$y, sei = d$se, muSD = cfg$muSD, tauSD = cfg$tauSD,
             package = paste("RoBMA", as.character(packageVersion("RoBMA"))), settings = "BMA(), chains 4, sample 5000, burnin 2000, adapt 500, seed 1",
             inclusion = inc, estimates = est, printed = capture.output(print(fit)))
  write_json(fr, file.path(outdir, paste0("frag-", cfg$id, ".json")), digits = NA, auto_unbox = TRUE, null = "null", dataframe = "rows")
}
if (mode == "extract") { for (cfg in CFG) { f <- file.path(args[2], paste0("fit-", cfg$id, ".rds")); if (file.exists(f)) fragOne(cfg, readRDS(f), args[2]) }
} else if (mode == "run") { cfg <- Filter(function(c) c$id == args[2], CFG)[[1]]; runOne(cfg, args[3])
} else if (mode == "merge") { fs <- list.files(args[2], "^frag-.*\\.json$", full.names = TRUE)
  write_json(list(R = R.version.string, cases = lapply(fs, read_json)), args[3], digits = NA, auto_unbox = TRUE, null = "null", pretty = TRUE)
} else stop("usage: run <id> <outdir> | extract <outdir> | merge <outdir> <out.json>")
