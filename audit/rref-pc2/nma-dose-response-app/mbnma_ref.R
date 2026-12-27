## MBNMAdose reference fits for the nma-dose-response-app page, on data/*.csv (arm-level normal likelihood, identity link).
## For each dataset (fixed effect = method "common", MCMC via JAGS):
##   loglin_page  : dloglin() with doses re-mapped per agent to x' = dose + shift_a - 1 (shift_a = half the agent's smallest positive dose),
##                  so lambda_a * log(x' + 1) = lambda_a * log(dose + shift_a) is exactly the curve the page fits for 'log_linear';
##   loglin_native: dloglin() on the raw doses = lambda_a * log(dose + 1) (MBNMAdose's own log-linear, zero at dose 0);
##   emax         : demax(emax = "rel", ed50 = "rel"), the same two-parameter-per-agent form the page fits for 'emax'.
## Stored: posterior mean / sd of the effect vs Placebo at every observed dose of every agent (E0 = 0), the parameter
## summaries, Rhat / n.eff, run settings. Nothing is tuned: priors are MBNMAdose defaults.
## Usage (from repo root): Rscript audit/rref-pc2/nma-dose-response-app/mbnma_ref.R [dataset1,dataset2]
suppressMessages({ library(MBNMAdose); library(jsonlite) })
dd <- "audit/rref-pc2/nma-dose-response-app/data"; OUT <- "audit/rref-pc2/nma-dose-response-app/mbnma_results.json"
sets <- if (length(commandArgs(TRUE))) strsplit(commandArgs(TRUE)[1], ",")[[1]] else sub("\\.csv$", "", list.files(dd, "\\.csv$"))
NIT <- 30000; NCH <- 3
run_one <- function(d, fun, label, dose_map = NULL, nit = NIT) {
  x <- data.frame(studyID = d$study, agent = d$treatment, dose = d$dose, y = d$effect, se = d$se, stringsAsFactors = FALSE)
  if (!is.null(dose_map)) x$dose <- ifelse(x$dose > 0, x$dose + dose_map[x$agent] - 1, 0)
  t0 <- Sys.time()
  net <- suppressMessages(suppressWarnings(mbnma.network(x)))
  r <- tryCatch(suppressMessages(suppressWarnings(mbnma.run(net, fun = fun, method = "common", n.iter = nit, n.chains = NCH, pD = TRUE))), error = function(e) e)
  if (inherits(r, "error")) return(list(label = label, error = conditionMessage(r)))
  S <- r$BUGSoutput$summary
  ag <- setdiff(net$agents, "Placebo")
  ex <- lapply(ag, function(a) sort(unique(x$dose[x$agent == a & x$dose > 0]))); names(ex) <- ag
  pr <- tryCatch(suppressMessages(predict(r, E0 = 0, exact.doses = ex)), error = function(e) e)
  pred <- list()
  if (!inherits(pr, "error")) for (a in ag) pred[[a]] <- lapply(names(pr$predicts[[a]]), function(dn) list(dose_mbnma = as.numeric(dn), mean = mean(pr$predicts[[a]][[dn]]), sd = sd(pr$predicts[[a]][[dn]])))
  prm <- S[!(rownames(S) %in% c("deviance", "totresdev")) & grepl("^(beta|rate|emax|ed50)", rownames(S)), c("mean", "sd", "Rhat", "n.eff"), drop = FALSE]
  list(label = label, agents = net$agents, params = lapply(seq_len(nrow(prm)), function(i) c(list(name = rownames(prm)[i]), as.list(prm[i, ]))),
       pred = pred, maxRhat = max(prm[, "Rhat"]), minNeff = min(prm[, "n.eff"]), seconds = as.numeric(difftime(Sys.time(), t0, units = "secs")),
       predError = if (inherits(pr, "error")) conditionMessage(pr) else NULL)
}
res <- list()
if (file.exists(OUT) && !length(commandArgs(TRUE))) res <- fromJSON(OUT, simplifyVector = FALSE)$results
for (s in sets) {
  if (!is.null(res[[s]])) { cat(s, "already done\n"); next }
  d <- read.csv(file.path(dd, paste0(s, ".csv")), stringsAsFactors = FALSE)
  shift <- sapply(split(d$dose[d$dose > 0], d$treatment[d$dose > 0]), function(v) min(v) / 2)
  cat(s, "..."); flush.console()
  rr <- list(dataset = s, shift = as.list(shift),
    loglin_page = run_one(d, dloglin(), "loglin_page", dose_map = shift),
    loglin_native = run_one(d, dloglin(), "loglin_native"),
    emax = run_one(d, demax(emax = "rel", ed50 = "rel"), "emax", nit = 40000))
  res[[s]] <- rr; cat(" done\n"); flush.console()
  writeLines(toJSON(list(versions = list(R = R.version.string, MBNMAdose = as.character(packageVersion("MBNMAdose")), rjags = as.character(packageVersion("rjags")),
    JAGS = as.character(rjags::jags.version())), n.iter = NIT, n.chains = NCH, results = res), auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null"), OUT)
}
