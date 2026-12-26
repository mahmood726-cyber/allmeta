# Reference for B5_A6_nnt.test.cjs: the risk-prediction panel's number needed to treat (NNT/NNH).
# Run in IPD-Meta-Pro/tests: Rscript B5_A6_nnt_reference.R  (reads B5_A6_nnt_data.json, writes B5_A6_nnt_reference.json)
# Each set is pooled as the page pools it (two-stage, REML): per-study log OR (escalc, 0.5 added only to a table with a
# zero cell) or Cox log HR (survival::coxph, Efron ties), then metafor::rma(method = "REML").
# The risk under treatment for a control (baseline) risk p:
#   OR: p_T = OR p / (1 - p + OR p)          (Cochrane Handbook v6.5, section 15.4.4.2)
#   HR: p_T = 1 - (1 - p)^HR                 (Altman & Andersen, BMJ 1999;319:1492; event risk by the same time)
#   RR: p_T = RR p
# NNT = 1 / |p - p_T| (NNT when p_T < p, NNH when p_T > p); the page shows it rounded up.
# These are the formulas of meta::nnt() (Schwarzer); meta could not be installed where this was run (CRAN refused),
# so the formulas are written out here.
suppressMessages({library(metafor); library(survival); library(jsonlite)})
d <- fromJSON("B5_A6_nnt_data.json")
ctrl <- list(threshold = 1e-12, maxiter = 1000)
pool_binary <- function(x) {
  tab <- do.call(rbind, lapply(split(x, x$study), function(s) c(
    ai = sum(s$event[s$treatment == 1]), bi = sum(1 - s$event[s$treatment == 1]),
    ci = sum(s$event[s$treatment == 0]), di = sum(1 - s$event[s$treatment == 0]))))
  tab <- as.data.frame(tab)
  es <- escalc(measure = "OR", ai = ai, bi = bi, ci = ci, di = di, data = tab)
  as.numeric(coef(rma(yi, vi, data = es, method = "REML", control = ctrl)))
}
pool_surv <- function(x) {
  fits <- lapply(split(x, x$study), function(s) coxph(Surv(time, event) ~ treatment, data = s, ties = "efron"))
  as.numeric(coef(rma(yi = sapply(fits, coef), vi = sapply(fits, vcov), method = "REML", control = ctrl)))
}
p_treated <- function(measure, eff, p) switch(measure,
  OR = eff * p / (1 - p + eff * p),
  HR = 1 - (1 - p)^eff,
  RR = eff * p)
sets <- list(
  list(name = "binary_benefit", measure = "OR", mu = pool_binary(d$binary_benefit)),
  list(name = "binary_harm", measure = "OR", mu = pool_binary(d$binary_harm)),
  list(name = "survival", measure = "HR", mu = pool_surv(d$survival)))
out <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
  survival = as.character(packageVersion("survival")), cases = list())
for (s in sets) for (p in c(0.05, 0.2, 0.5)) {
  eff <- exp(s$mu); pT <- p_treated(s$measure, eff, p)
  out$cases[[length(out$cases) + 1]] <- list(set = s$name, measure = s$measure, mu = s$mu, baseline = p,
    p_treated = pT, nnt_exact = 1 / abs(p - pT), nnt = ceiling(1 / abs(p - pT)), kind = if (pT < p) "NNT" else "NNH",
    nnt_risk_times_ratio = 1 / abs(p - p * eff))   # the page's old formula, p_T = p * ratio (right only for RR)
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE), "B5_A6_nnt_reference.json")
