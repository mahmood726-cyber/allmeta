# Page (frequentist joint fit, MLE) vs MBNMAdose (JAGS, common-effect, vague priors) on the same data and model.
# usage: Rscript r_bayes.R cases.json out.json
suppressPackageStartupMessages({ library(jsonlite); library(MBNMAdose); library(coda) })
a <- commandArgs(TRUE); inp <- fromJSON(a[1], simplifyVector = FALSE)
N_CHAIN <- 4L
settings <- list(bayes_loglin = list(iter = 20000L, seed = 20270101L), bayes_emax = list(iter = 60000L, seed = 20270102L), bayes_hill = list(iter = 120000L, seed = 20270103L))
mcse <- function(x) { # x: iterations x chains; spectral-density (AR) MCSE of the mean, pooled over chains
  n <- nrow(x); sp <- mean(apply(x, 2, function(z) spectrum0.ar(z)$spec)); sqrt(sp / (n * ncol(x))) }
res <- list()
for (cs in inp$cases) {
  if (is.null(cs$bayes) || !is.null(cs$error)) next
  st <- settings[[cs$name]]; set.seed(st$seed)
  res[[cs$name]] <- tryCatch({
  d <- read.csv(text = cs$csv, stringsAsFactors = FALSE)
  pg <- cs$page
  scale <- rep(1, nrow(d))
  if (cs$bayes == "loglin") { # MBNMAdose's log-linear is log(dose + 1): give each agent its dose in units of the page's shift (0.5 x smallest positive dose)
    for (t in unique(d$treatment)) { dt <- d$dose[d$treatment == t]; pos <- dt[dt > 0]; if (length(pos)) scale[d$treatment == t] <- 0.5 * min(pos) }
  }
  df <- data.frame(studyID = d$study, agent = d$treatment, dose = d$dose / scale, y = d$effect, se = d$se)
  net <- mbnma.network(df)
  fun <- switch(cs$bayes, loglin = dloglin(), emax = demax(emax = "rel", ed50 = "rel"), hill = demax(emax = "rel", ed50 = "rel", hill = "rel"))
  t0 <- Sys.time()
  fit <- mbnma.run(net, fun = fun, method = "common", n.iter = st$iter, n.burnin = st$iter %/% 2, n.thin = 2, n.chains = N_CHAIN)
  cat(sprintf("== %s: MBNMAdose %s, R %s, JAGS chains=%d iter=%d burnin=%d thin=2 seed(set.seed)=%d, %.0fs\n", cs$name, as.character(packageVersion("MBNMAdose")), R.version.string, N_CHAIN, st$iter, st$iter %/% 2, st$seed, as.numeric(difftime(Sys.time(), t0, units = "secs"))))
  print(fit$model.arg$priors); stopifnot(!is.null(fit$BUGSoutput))
  arr <- fit$BUGSoutput$sims.array; nm <- dimnames(arr)[[3]]
  cat("monitored:", paste(head(nm, 40), collapse = " "), "\n")
  agents <- as.character(net$agents); cat("agents:", paste(agents, collapse = ","), "\n")
  getp <- function(stem, ag) { i <- match(ag, agents); for (st in stem) { k <- match(paste0(st, "[", i, "]"), nm); if (!is.na(k)) return(arr[, , k]) }; NULL }
  tgt <- cs$target; rows <- list()
  rhat <- fit$BUGSoutput$summary[, "Rhat"]; neff <- fit$BUGSoutput$summary[, "n.eff"]
  draws_eff <- list()
  for (ag in setdiff(agents, "Placebo")) {
    sc <- unique(scale[d$treatment == ag])
    doses <- unlist(pg$doses)
    eff <- function(dose) { x <- dose / sc
      if (cs$bayes == "loglin") { b <- getp(c("rate", "beta.1"), ag); return(b * log1p(x)) }
      em <- getp("emax", ag); ed <- getp("ed50", ag); if (is.null(ed)) ed <- exp(getp("log.ed50", ag))
      if (cs$bayes == "emax") return(em * x / (ed + x))
      h <- getp("hill", ag); if (is.null(h)) h <- exp(getp("log.hill", ag))
      ifelse(x > 0, em / (1 + exp(h * (log(ed) - log(pmax(x, 1e-300))))), 0) }
    for (k in seq_along(doses)) if (doses[k] > 0) {
      e <- eff(doses[k]); rows[[length(rows) + 1]] <- list(agent = ag, dose = doses[k], post_mean = mean(e), post_sd = sd(as.vector(e)), mcse = mcse(e),
        page = pg$curves[[ag]][[k]], rhat_max = max(rhat[grep(paste0("\\[", match(ag, agents), "\\]"), names(rhat))]), n_eff_min = min(neff[grep(paste0("\\[", match(ag, agents), "\\]"), names(neff))])) }
    draws_eff[[ag]] <- eff(tgt)
  }
  # posterior ranks at the target dose (higher is better) and SUCRA, for information (different estimand from the page's bootstrap)
  A <- setdiff(agents, "Placebo"); M <- sapply(A, function(ag) as.vector(draws_eff[[ag]])); ranks <- t(apply(-M, 1, base::rank))
  rp <- sapply(seq_along(A), function(j) tabulate(ranks[, j], length(A)) / nrow(M)); colnames(rp) <- A
  sucra <- colSums((length(A) - row(rp)) * rp) / (length(A) - 1)
  list(rows = rows, chains = N_CHAIN, iter = st$iter, seed = st$seed, rankProb = as.data.frame(rp), sucra = as.list(sucra), package = as.character(packageVersion("MBNMAdose")))
  }, error = function(e) { cat("ERROR", cs$name, conditionMessage(e), "\n"); list(error = conditionMessage(e)) })
}
write_json(res, a[2], auto_unbox = TRUE, digits = NA, na = "string")
