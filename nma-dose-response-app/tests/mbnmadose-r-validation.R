# R reference for the dose-response network page: MBNMAdose 0.5.1 (JAGS) + independent base-R fits.
# Usage (repo root):  Rscript nma-dose-response-app/tests/mbnmadose-r-validation.R <sample13|sim1|sim2> <loglinear|fp|emax> [n.iter]
# Writes nma-dose-response-app/tests/fixtures/mbnmadose-<dataset>-<part>.json
# FP powers are the ones the page's own AICc search selected (fixtures/mbnmadose-fp-page-specs.json, made by
# mbnmadose-page-specs.cjs); R fits exactly those powers. The AICc selection itself has no R reference.
# What MBNMAdose can and cannot fit here:
#   * log-linear, fractional polynomial with ONE power shared by all agents, and Emax: fitted below (fixed effect, "common").
#   * agent-specific fractional-polynomial powers, restricted cubic spline, Hill, auto-selection (AICc), and the
#     Placebo "level" term the page adds to FP fits: not fittable in MBNMAdose -> independent base-R implementation only.
suppressMessages({ library(MBNMAdose); library(jsonlite); library(coda) })
here <- if (file.exists("nma-dose-response-app/tests/mbnmadose-indep.R")) "nma-dose-response-app/tests" else "."
source(file.path(here, "mbnmadose-datasets.R")); source(file.path(here, "mbnmadose-indep.R"))
args <- commandArgs(TRUE); ds <- args[1]; part <- args[2]; n.iter <- if (length(args) > 2) as.integer(args[3]) else 5000L
stopifnot(part %in% c('loglinear','fp','emax'))
stopifnot(ds %in% names(DATASETS))
d <- read.csv(text = DATASETS[[ds]], stringsAsFactors = FALSE)
shift <- agent_shift(d); agents <- names(shift)
obs <- lapply(setNames(agents, agents), function(a) sort(unique(d$dose[d$treatment == a & d$dose > 0])))
out <- list(dataset = ds, csv = DATASETS[[ds]], shift = as.list(shift), observed_doses = obs,
            versions = list(R = R.version.string, MBNMAdose = as.character(packageVersion("MBNMAdose")),
                            rjags = as.character(packageVersion("rjags")), JAGS = as.character(rjags::jags.version())),
            mcmc = list(n.iter = n.iter, n.burnin = n.iter %/% 3, n.chains = 3, jags_seed = 20261223))

run_mbnma <- function(fun, transform_dose = TRUE) {
  m <- d; names(m) <- c("studyID", "agent", "dose", "y", "se")
  if (transform_dose) m$dose <- ifelse(m$agent == "Placebo", 0, m$dose + shift[m$agent])
  net <- mbnma.network(m)
  fit <- mbnma.run(net, fun = fun, method = "common", n.iter = n.iter, n.burnin = n.iter %/% 3, n.chains = 3, jags.seed = 20261223)
  list(fit = fit, agents = net$agents)
}
# posterior summary of a contrast function g(sample-list) per chain -> mean, sd, MCSE (via ESS), Rhat of params
post_stat <- function(fit, g) {
  arr <- fit$BUGSoutput$sims.array; nm <- dimnames(arr)[[3]]
  chains <- lapply(seq_len(dim(arr)[2]), function(ch) {
    P <- arr[, ch, , drop = FALSE]; dim(P) <- dim(P)[c(1, 3)]; colnames(P) <- nm
    apply(P, 1, function(row) g(as.list(row) |> setNames(nm)))
  })
  allv <- unlist(chains); nbad <- sum(!is.finite(allv))
  ess <- tryCatch(as.numeric(effectiveSize(as.mcmc.list(lapply(chains, function(v) as.mcmc(v))))), error = function(e) NA_real_)
  fin <- allv[is.finite(allv)]; sdv <- sd(fin)
  list(mean = mean(fin), median = median(fin), q025 = unname(quantile(fin, .025)), q975 = unname(quantile(fin, .975)), sd = sdv,
       ess = ess, mcse = if (is.finite(ess)) sdv / sqrt(max(ess, 1)) else NA_real_, n_nonfinite = nbad)
}
param <- function(s, nm, idx) { v <- s[[sprintf("%s[%d]", nm, idx)]]; if (is.null(v)) stop(sprintf('MBNMAdose sample %s[%d] not found; have: %s', nm, idx, paste(head(names(s), 20), collapse=','))); v }
summ_params <- function(fit) { s <- fit$BUGSoutput$summary; s[grepl("^(beta|power|emax|ed50)", rownames(s)), c("mean", "sd", "Rhat", "n.eff"), drop = FALSE] }
contrasts_mbnma <- function(run, gfun) {                       # gfun(s, idx, xshifted, rawdose) -> contrast
  res <- list()
  for (a in agents) { idx <- which(run$agents == a)
    res[[a]] <- lapply(obs[[a]], function(x) { st <- post_stat(run$fit, function(s) gfun(s, idx, x + shift[[a]], x)); st })
    names(res[[a]]) <- as.character(obs[[a]]) }
  res
}
pack_c <- function(l) lapply(l, function(per) lapply(per, function(st) list(mean = st$mean, median = st$median, q025 = st$q025, q975 = st$q975, sd = st$sd, mcse = st$mcse, ess = min(st$ess), n_nonfinite = st$n_nonfinite)))

if (part == 'loglinear') {
# ---------------- 1. log-linear: f_a(d) = beta_a * log(d + shift_a) ----------------
sp_ll <- setNames(lapply(agents, function(a) 0), agents)
fo <- fe_fit(d, sp_ll, shift, FALSE)
out$loglinear$indep <- list(coef = as.list(fo$coef), contrast = lapply(setNames(agents, agents), function(a)
  setNames(lapply(obs[[a]], function(x) fp_contrast(fo, sp_ll, shift, a, x, FALSE)), obs[[a]])), model = "independent base-R joint WLS (lm), not a package")
rl <- run_mbnma(dfpoly(degree = 1, power.1 = 0))
out$loglinear$mbnma <- list(call = "mbnma.run(method='common', fun=dfpoly(degree=1,power.1=0)) on dose + shift (placebo dose 0)",
  params = as.data.frame(summ_params(rl$fit)) |> (\(x) { x$name <- rownames(x); x })(),
  contrast = pack_c(contrasts_mbnma(rl, function(s, i, x, raw) param(s, "beta.1", i) * log(x))))

}
if (part == 'fp') {
# ---------------- 2. fractional polynomial ----------------
sp_all <- fromJSON(file.path(here, 'fixtures', 'mbnmadose-fp-page-specs.json'), simplifyVector = TRUE)[[ds]]
sp_page <- lapply(setNames(agents, agents), function(a) as.numeric(sp_all[[a]])); sp_cons <- sp_page
fo_p <- fe_fit(d, sp_page, shift, TRUE); fo_c <- fe_fit(d, sp_cons, shift, FALSE)
mk_ind <- function(fo, sp, pl) list(spec = lapply(sp, as.numeric), coef = as.list(fo$coef), placebo_level = pl,
  contrast = lapply(setNames(agents, agents), function(a) setNames(lapply(obs[[a]], function(x) fp_contrast(fo, sp, shift, a, x, pl)), obs[[a]])))
out$fp$indep_page_style <- mk_ind(fo_p, sp_page, TRUE)
out$fp$indep_constrained <- mk_ind(fo_c, sp_cons, FALSE)
out$fp$spec_source <- 'page AICc selection (fixtures/mbnmadose-fp-page-specs.json)'
same <- length(unique(lapply(sp_cons, function(z) as.numeric(z)))) == 1
if (same) {
  pw <- as.numeric(sp_cons[[1]]); deg <- length(pw)
  rf <- run_mbnma(dfpoly(degree = deg, power.1 = pw[1], power.2 = if (deg == 2) pw[2] else 0))
  tm <- function(x, p) if (p == 0) log(x) else x^p
  g <- function(s, i, x, raw) { v <- param(s, "beta.1", i) * tm(x, pw[1])
    if (deg == 2) v <- v + param(s, "beta.2", i) * (if (pw[2] == pw[1]) tm(x, pw[1]) * log(x) else tm(x, pw[2])); v }
  out$fp$mbnma <- list(call = sprintf("mbnma.run(method='common', fun=dfpoly(degree=%d, power.1=%s, power.2=%s)) on dose + shift", deg, pw[1], if (deg == 2) pw[2] else "-"),
    powers = pw, params = as.data.frame(summ_params(rf$fit)) |> (\(x) { x$name <- rownames(x); x })(), contrast = pack_c(contrasts_mbnma(rf, g)))
} else out$fp$mbnma <- list(not_fitted = "the page selected agent-specific powers; MBNMAdose dfpoly takes one power shared by all agents")

}
if (part == 'emax') {
# ---------------- 3. Emax: f_a(d) = emax_a * d / (ed50_a + d) ----------------
ef <- emax_fit(d)
out$emax$indep <- list(sse = ef$sse, emax = as.list(ef$emax), ed50 = as.list(ef$ed50), contrast = lapply(setNames(agents, agents), function(a)
  setNames(lapply(obs[[a]], function(x) ef$emax[[a]] * x / (ef$ed50[[a]] + x)), obs[[a]])), model = "independent base-R profile-SSE optimisation (60 starts), not a package")
re <- run_mbnma(demax(emax = "rel", ed50 = "rel"), transform_dose = FALSE)
out$emax$mbnma <- list(call = "mbnma.run(method='common', fun=demax(emax='rel', ed50='rel')) on raw dose",
  params = as.data.frame(summ_params(re$fit)) |> (\(x) { x$name <- rownames(x); x })(),
  contrast = pack_c(contrasts_mbnma(re, function(s, i, x, raw) param(s, "emax", i) * raw / (param(s, "ed50", i) + raw))))
}
dir.create(file.path(here, "fixtures"), showWarnings = FALSE)
write_json(out, file.path(here, "fixtures", paste0("mbnmadose-", ds, "-", part, ".json")), auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "string")
cat("done", ds, "\n")
