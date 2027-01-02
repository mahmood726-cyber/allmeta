# Per-model log marginal likelihoods of the 36-model RoBMA-PSMA ensemble from RoBMA 5.0.0, by bridge sampling.
# RoBMA() itself is a product-space model and refuses logml(); each of the 36 component models is therefore fitted on its own
# with brma() / bselmodel() / bPET() / bPEESE() under the page's priors, then add_marglik() (bridgesampling) gives its logml.
# Usage: Rscript robma_r.R <dataset A|B> <out.json>; env REPS (independent seeded refits per model), SAMPLE, BURNIN, CHAINS, SEED0.
suppressPackageStartupMessages({library(RoBMA); library(jsonlite)})
args <- commandArgs(TRUE); ds <- args[1]; out <- args[2]
REPS <- as.integer(Sys.getenv("REPS", "4")); SAMPLE <- as.integer(Sys.getenv("SAMPLE", "5000")); BURNIN <- as.integer(Sys.getenv("BURNIN", "1000"))
CHAINS <- as.integer(Sys.getenv("CHAINS", "4")); SEED0 <- as.integer(Sys.getenv("SEED0", "20270101"))
cat("R", as.character(getRversion()), "RoBMA", as.character(packageVersion("RoBMA")), "BayesTools", as.character(packageVersion("BayesTools")),
    "bridgesampling", as.character(packageVersion("bridgesampling")), "\n")
print(args(set_selection_likelihood_control)); print(RoBMA.options())
cat("dataset", ds, "reps", REPS, "chains", CHAINS, "sample", SAMPLE, "burnin", BURNIN, "seed0", SEED0, "\n")
D <- switch(ds,
  A = list(yi = c(0.41, 0.12, 0.55, 0.30, -0.05, 0.62, 0.22, 0.48), sei = c(0.20, 0.15, 0.25, 0.18, 0.12, 0.30, 0.14, 0.22)),
  B = list(yi = c(0.62, 0.35, 0.80, 0.10, 0.47, 0.28, 0.91, 0.15, 0.55, 0.38, 0.70, 0.05), sei = c(0.30, 0.18, 0.35, 0.12, 0.22, 0.16, 0.38, 0.14, 0.27, 0.20, 0.33, 0.10)))
WF <- list(list("two-sided", 0.05), list("two-sided", c(0.05, 0.10)), list("one-sided", 0.05), list("one-sided", c(0.025, 0.05)),
           list("one-sided", c(0.05, 0.5)), list("one-sided", c(0.025, 0.05, 0.5)))
BIAS <- c(list("none"), as.list(seq_along(WF)), list("PET", "PEESE"))   # same order as shared/robma-psma.js buildModels()
SELCTRL <- Sys.getenv("SELCTRL", "")
ONLY <- Sys.getenv("ONLY", "")   # e.g. "0,0,6;1,1,PEESE": restrict to these (effect,hetero,bias) models
fit_one <- function(e, h, b, seed) {
  common <- list(yi = D$yi, sei = D$sei, measure = "GEN", prior_unit_information_sd = 1, rescale_priors = 1,
                 prior_effect = if (e == 1) prior("normal", list(0, 1)) else prior("spike", list(0)),
                 prior_heterogeneity = if (h == 1) prior("invgamma", list(1, 0.15)) else prior("spike", list(0)),
                 chains = CHAINS, sample = SAMPLE, burnin = BURNIN, adapt = 500, seed = seed, silent = TRUE)
  fit <- if (identical(b, "none")) do.call(brma, common)
    else if (identical(b, "PET")) do.call(bPET, c(common, list(prior_bias = prior_PET("cauchy", list(0, 1), truncation = list(0, Inf)), effect_direction = "positive")))
    else if (identical(b, "PEESE")) do.call(bPEESE, c(common, list(prior_bias = prior_PEESE("cauchy", list(0, 5), truncation = list(0, Inf)), effect_direction = "positive")))
    else { w <- WF[[b]]; do.call(bselmodel, c(common, list(prior_bias = prior_weightfunction(side = w[[1]], steps = w[[2]], weights = wf_cumulative()), effect_direction = "positive"), if (nzchar(SELCTRL)) list(selection_control = eval(parse(text = SELCTRL))))) }
  fit <- add_marglik(fit)
  as.numeric(logml(fit))
}
rows <- list(); idx <- 0
for (e in 0:1) for (h in 0:1) for (bi in seq_along(BIAS)) {
  idx <- idx + 1; b <- BIAS[[bi]]
  if (nzchar(ONLY) && !(paste(e, h, as.character(b), sep = ",") %in% strsplit(ONLY, ";")[[1]])) next
  t0 <- Sys.time(); vals <- rep(NA_real_, REPS); msgs <- character()
  for (r in seq_len(REPS)) {
    vals[r] <- tryCatch(withCallingHandlers(fit_one(e, h, b, SEED0 + 1000L * idx + r), warning = function(w) { msgs <<- c(msgs, conditionMessage(w)); invokeRestart("muffleWarning") }),
                        error = function(err) { msgs <<- c(msgs, paste("ERROR:", conditionMessage(err))); NA_real_ })
  }
  cat(sprintf("model %2d effect %d hetero %d bias %-6s logml %s  (%.0f s)%s\n", idx, e, h, as.character(b), paste(formatC(vals, digits = 8, format = "f"), collapse = " "),
              as.numeric(difftime(Sys.time(), t0, units = "secs")), if (length(msgs)) paste0("  [", paste(unique(msgs), collapse = " | "), "]") else ""))
  rows[[idx]] <- list(index = idx, effect = e, hetero = h, bias = as.character(b), logml = vals, messages = unique(msgs))
}
write_json(list(dataset = ds, yi = D$yi, sei = D$sei, reps = REPS, chains = CHAINS, sample = SAMPLE, burnin = BURNIN, seed0 = SEED0,
                robma = as.character(packageVersion("RoBMA")), models = rows), out, auto_unbox = TRUE, digits = NA, na = "string")
