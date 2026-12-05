# V22_SCALE_NOTE.md: R reference for the ratio-measure display-scale check.
# Writes Pairwiseai/tests/v22_scale_r.json with, for each dataset and tau2 method, the natural-scale (exp) pooled
# estimate, 95% CI, and 95% prediction interval with t(k-1) (test = "knha" so predict() uses qt(.975, k-1) for the PI;
# the CI is taken from the default z fit, which is what the pages display), plus per-study exp(yi) and z-based 95% CIs.
#   Rscript --vanilla Pairwiseai/tests/v22_scale_oracle.R Pairwiseai/tests/v22_scale_r.json
suppressPackageStartupMessages({ library(metafor); library(jsonlite) })
args <- commandArgs(trailingOnly = TRUE)
out_path <- if (length(args)) args[1] else "v22_scale_r.json"

# Demo 1 of the Pairwise Pro builds (DEMO_DATASETS.SGLT2_CV_DEATH_HFPEF), measure OR.
demo1 <- data.frame(study = c("EMPEROR-Preserved", "DELIVER"),
                    ai = c(219, 231), n1i = c(2997, 3131), ci = c(244, 261), n2i = c(2991, 3132))
demo1$bi <- demo1$n1i - demo1$ai; demo1$di <- demo1$n2i - demo1$ci

one <- function(name, measure, d, method) {
  es <- escalc(measure = measure, ai = ai, bi = bi, ci = ci, di = di, data = d)
  fz <- rma(yi, vi, data = es, method = method)                  # z CI (page default display)
  fk <- rma(yi, vi, data = es, method = method, test = "knha")   # t(k-1) PI
  pz <- predict(fz, transf = exp)
  k <- fz$k
  pi_lo <- exp(fz$b[1] - qt(.975, k - 1) * sqrt(fz$tau2 + fz$se^2))
  pi_hi <- exp(fz$b[1] + qt(.975, k - 1) * sqrt(fz$tau2 + fz$se^2))
  list(dataset = name, measure = measure, method = method, k = k,
       log = list(theta = fz$b[1], se = fz$se, tau2 = fz$tau2),
       est = unname(pz$pred), ci_lb = unname(pz$ci.lb), ci_ub = unname(pz$ci.ub),
       pi_lb = pi_lo, pi_ub = pi_hi,
       pi_knha_predict = c(unname(predict(fk, transf = exp)$pi.lb), unname(predict(fk, transf = exp)$pi.ub)),
       study_est = exp(as.numeric(es$yi)),
       study_ci_lb = exp(as.numeric(es$yi) - qnorm(.975) * sqrt(es$vi)),
       study_ci_ub = exp(as.numeric(es$yi) + qnorm(.975) * sqrt(es$vi)))
}

bcg <- dat.bcg
bcg_d <- data.frame(study = paste(bcg$author, bcg$year), ai = bcg$tpos, bi = bcg$tneg, ci = bcg$cpos, di = bcg$cneg)
res <- list()
for (m in c("REML", "DL", "PM")) {
  res[[length(res) + 1]] <- one("demo1_SGLT2_CV_DEATH_HFPEF", "OR", demo1, m)
  res[[length(res) + 1]] <- one("dat.bcg", "RR", bcg_d, m)
}
rows <- function(d) lapply(seq_len(nrow(d)), function(i)
  list(name = d$study[i], events_t = d$ai[i], n_t = d$ai[i] + d$bi[i], events_c = d$ci[i], n_c = d$ci[i] + d$di[i]))
meta <- list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
             generated = format(Sys.time(), "%Y-%m-%d"),
             data = list(demo1_SGLT2_CV_DEATH_HFPEF = rows(demo1), dat.bcg = rows(bcg_d)), fits = res)
writeLines(toJSON(meta, auto_unbox = TRUE, digits = NA, pretty = TRUE), out_path)
