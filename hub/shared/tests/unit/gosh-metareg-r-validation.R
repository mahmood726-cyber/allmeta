## gosh-metareg-r-validation.R - independent R reference for the GOSH meta-regression page.
## Every subset of >= 3 studies is fitted with metafor::rma(yi, sei = , mods = ~ mod,
## method = "DL") (the model the page states), one call per subset. A subset whose moderator
## is constant has no slope (metafor drops the redundant predictor): recorded as NA, and the
## page must skip it too.
##
## Run (R >= 4.3 with metafor and metadat; no other package):
##   Rscript gosh-metareg-r-validation.R > gosh-metareg-r-validation.json
## Optional first argument = 1..4 runs one quarter of the data sets (the JSON pieces are then
## concatenated by hand; used when R runs in the repository's bundled webR, which is slow).
suppressPackageStartupMessages({ library(metafor); library(metadat) })
num <- function(x) paste0("[", paste(ifelse(is.na(x), "null", formatC(x, digits = 15, format = "g")), collapse = ","), "]")

bcg <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg)
rau <- dat.raudenbush1985
set.seed(20261215)
sets <- list(
  ## the page's own default example
  default = list(te = c(0.25,0.18,0.40,0.30,0.12,0.55,0.22,0.32,0.45,0.28),
                 se = c(0.08,0.10,0.15,0.09,0.07,0.20,0.08,0.12,0.17,0.10),
                 mod = c(45,38,62,55,30,70,42,58,65,50), full = TRUE),
  ## tied moderator values: some subsets have a constant moderator
  tied = list(te = c(0.31,0.12,0.44,-0.05,0.27,0.60,0.18,0.39,0.02),
              se = c(0.11,0.09,0.21,0.14,0.08,0.25,0.10,0.16,0.12),
              mod = c(1,1,1,2,2,2,3,3,1), full = TRUE),
  ## BCG vaccine trials (Colditz 1994), log risk ratio on absolute latitude
  bcg_ablat = list(te = as.numeric(bcg$yi), se = sqrt(as.numeric(bcg$vi)), mod = bcg$ablat, full = FALSE),
  ## the same on publication year (moderator far from 0: 1948-1980)
  bcg_year = list(te = as.numeric(bcg$yi), se = sqrt(as.numeric(bcg$vi)), mod = bcg$year, full = FALSE),
  ## effects on a large and on a small scale (the fit must be scale-free)
  bcg_x1e4 = list(te = 1e4 * as.numeric(bcg$yi), se = 1e4 * sqrt(as.numeric(bcg$vi)), mod = bcg$ablat, full = FALSE),
  bcg_x1e_4 = list(te = 1e-4 * as.numeric(bcg$yi), se = 1e-4 * sqrt(as.numeric(bcg$vi)), mod = 1e3 * bcg$ablat, full = FALSE),
  ## teacher expectancy (Raudenbush 1985), SMD on weeks of prior contact; first 12 studies
  raudenbush12 = list(te = rau$yi[1:12], se = sqrt(rau$vi[1:12]), mod = rau$weeks[1:12], full = FALSE),
  ## simulated, homogeneous (residual tau2 = 0 in most subsets)
  sim_homog = local({ se <- runif(11, 0.05, 0.4); x <- round(rnorm(11, 50, 10), 1)
    list(te = round(0.1 + 0.004 * x + rnorm(11, 0, se), 4), se = round(se, 4), mod = x, full = FALSE) }),
  ## simulated, strongly heterogeneous
  sim_heterog = local({ se <- runif(11, 0.05, 0.2); x <- round(runif(11, 0, 5), 2)
    list(te = round(-0.2 + 0.1 * x + rnorm(11, 0, 0.4) + rnorm(11, 0, se), 4), se = round(se, 4), mod = x, full = FALSE) })
)
arg <- suppressWarnings(as.integer(commandArgs(trailingOnly = TRUE)[1]))
if (is.na(arg)) arg <- suppressWarnings(as.integer(Sys.getenv("RH_PART", "")))
pick <- if (is.na(arg)) seq_along(sets) else list(c(1,2,7), c(3), c(4,8), c(5,6,9))[[arg]]

fit1 <- function(te, se, mod) {
  out <- rep(NA_real_, 5)
  if (length(unique(mod)) < 2) return(out)
  f <- tryCatch(suppressWarnings(rma(yi = te, sei = se, mods = ~ mod, method = "DL")), error = function(e) NULL)
  if (is.null(f) || length(f$beta) != 2) return(out)
  c(f$beta[1], f$beta[2], f$se[2], f$tau2, f$I2)
}
if (is.na(arg)) cat("{\n\"_reference\":\"", R.version.string, ", metafor ", as.character(packageVersion("metafor")),
    ", metadat ", as.character(packageVersion("metadat")), "; rma(yi, sei=, mods=~mod, method='DL') per subset\",\n",
    ## A moderator far from 0 relative to its spread (a date as a day number): the slope, its SE,
    ## tau2 and I2 do not depend on the origin of the moderator, so the reference for
    ## mod = 1e7 + ablat is the bcg_ablat fit. metafor itself gives no slope there (it drops the
    ## moderator as redundant): recorded here, all NA.
    "\"bcg_ablat_plus_1e7_metafor\":", num(fit1(sets$bcg_ablat$te, sets$bcg_ablat$se, 1e7 + sets$bcg_ablat$mod)),
    ",\n\"sets\":{\n", sep = "")
for (ii in seq_along(pick)) {
  nm <- names(sets)[pick[ii]]; s <- sets[[nm]]; k <- length(s$te)
  masks <- 1:(2^k - 1)
  member <- sapply(0:(k - 1), function(i) bitwAnd(masks, bitwShiftL(1L, i)) > 0)
  keep <- rowSums(member) >= 3
  masks <- masks[keep]; member <- member[keep, , drop = FALSE]
  res <- t(sapply(seq_along(masks), function(j) { i <- member[j, ]; fit1(s$te[i], s$se[i], s$mod[i]) }))
  ok <- !is.na(res[, 2]); b <- res[ok, 2]
  whole <- fit1(s$te, s$se, s$mod)
  cat("\"", nm, "\":{\"te\":", num(s$te), ",\"se\":", num(s$se), ",\"mod\":", num(s$mod),
      ",\n \"whole\":", num(whole),
      ",\n \"n_subsets\":", length(masks), ",\"n_fitted\":", sum(ok),
      ",\"slope_median\":", formatC(median(b), digits = 15, format = "g"),
      ",\"slope_mean\":", formatC(mean(b), digits = 15, format = "g"),
      ",\"slope_sd\":", formatC(sd(b), digits = 15, format = "g"),
      ",\"prop_positive\":", formatC(mean(b > 0), digits = 15, format = "g"),
      ",\n \"sum_abs\":", num(colSums(abs(res[ok, , drop = FALSE]))),
      if (s$full) paste0(",\n \"mask\":", num(masks), ",\n \"b0\":", num(res[, 1]), ",\n \"b1\":", num(res[, 2]),
                         ",\n \"se_b1\":", num(res[, 3]), ",\n \"tau2\":", num(res[, 4]), ",\n \"I2\":", num(res[, 5])) else "",
      "}", if (ii < length(pick) || !is.na(arg)) "," else "", "\n", sep = "")
}
if (is.na(arg)) cat("}}\n")
