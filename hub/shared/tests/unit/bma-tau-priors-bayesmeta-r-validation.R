## bma-tau-priors-bayesmeta-r-validation.R -- bayesmeta cross-check of the bma-tau-priors page engine (shared/bma-tau.js).
##
## Reference: bayesmeta 3.5 (Roever 2020), a published implementation of the normal-normal hierarchical model with
## arbitrary tau priors, on datasets taken from bma-tau-priors/validate/bma-r-validation.json (same data, same six priors:
## halfNormal(0.5), halfNormal(1), halfCauchy(0.5), halfCauchy(1), invGamma(0.1, 0.1) on tau^2, uniform(0, 5)).
## The page puts a flat prior on mu. bayesmeta reports a marginal likelihood only for a proper mu prior, so it is called with
## mu ~ N(0, S^2), S = 1e6, and the flat-prior marginal likelihood is recovered as ML_S * S * sqrt(2 pi) (the prior's
## density at the posterior mass, 1/(S sqrt(2 pi)), is constant to a relative 1e-11 over the posterior). The posterior mean
## and SD of mu under that proper prior differ from the flat-prior ones by the same order.
## Per prior: log marginal likelihood, posterior mean and SD of mu; then model weights (equal prior weights) and the
## model-averaged posterior mean of mu.
##
## Usage:
##   Rscript bma-tau-priors-bayesmeta-r-validation.R run <dataset-index> <outdir>
##   Rscript bma-tau-priors-bayesmeta-r-validation.R merge <outdir> <out.json>
suppressMessages({ library(bayesmeta); library(jsonlite) })
here <- function() { a <- grep("^--file=", commandArgs(FALSE), value = TRUE); if (length(a)) dirname(normalizePath(sub("^--file=", "", a))) else getwd() }
src <- file.path(here(), "../../../../bma-tau-priors/validate/bma-r-validation.json")
USE <- c("page default (5 trials)", "two studies, conflicting", "three studies, one outlier", "homogeneous, k = 8", "dat.bcg (log RR, k = 13)")
S <- 1e6
dig <- function(t) 2 * t * exp(0.1 * log(0.1) - lgamma(0.1) - 1.1 * log(t^2) - 0.1 / t^2)   # density of tau when tau^2 ~ InvGamma(0.1, 0.1)
PR <- list(list(n = "halfNormal(0.5)", f = function(t) dhalfnormal(t, scale = 0.5)), list(n = "halfNormal(1.0)", f = function(t) dhalfnormal(t, scale = 1)),
           list(n = "halfCauchy(0.5)", f = function(t) dhalfcauchy(t, scale = 0.5)), list(n = "halfCauchy(1.0)", f = function(t) dhalfcauchy(t, scale = 1)),
           list(n = "invGamma(0.1, 0.1)", f = dig), list(n = "uniform(5)", f = function(t) dunif(t, 0, 5)))
args <- commandArgs(trailingOnly = TRUE)
if (args[1] == "run") {
  ref <- fromJSON(src, simplifyVector = FALSE)
  ds <- Filter(function(c) c$id == USE[as.integer(args[2])], ref$cases)[[1]]
  y <- unlist(ds$y); v <- unlist(ds$v)
  # bayesmeta can refuse a prior (integrate() "probably divergent" on the k = 2 conflicting set); that is recorded, not hidden
  per <- lapply(PR, function(p) tryCatch({ b <- bayesmeta(y = y, sigma = sqrt(v), tau.prior = p$f, mu.prior.mean = 0, mu.prior.sd = S)
    list(name = p$n, logMarginalLik = log(b$marginal.likelihood) + log(S * sqrt(2 * pi)), muHat = b$summary["mean", "mu"], sePost = b$summary["sd", "mu"]) },
    error = function(e) list(name = p$n, error = conditionMessage(e))))
  ok <- vapply(per, function(q) is.null(q$error), TRUE)
  muAvg <- NA_real_
  if (all(ok)) { lz <- vapply(per, function(q) q$logMarginalLik, 0); w <- exp(lz - max(lz)); w <- w / sum(w)
    for (i in seq_along(per)) per[[i]]$weight <- w[i]
    muAvg <- sum(w * vapply(per, function(q) q$muHat, 0)) }   # weights and the average exist only when all six priors ran
  out <- list(id = ds$id, y = y, v = v, muHat = muAvg, perModel = per, package = paste("bayesmeta", as.character(packageVersion("bayesmeta"))))
  write_json(out, file.path(args[3], sprintf("frag-%02d.json", as.integer(args[2]))), digits = NA, auto_unbox = TRUE)
} else if (args[1] == "merge") {
  fs <- list.files(args[2], "^frag-.*\\.json$", full.names = TRUE)
  write_json(list(R = R.version.string, cases = lapply(fs, read_json)), args[3], digits = NA, auto_unbox = TRUE, pretty = TRUE)
} else stop("usage: run <dataset-index 1..5> <outdir> | merge <outdir> <out.json>")
