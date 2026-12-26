# Reference results for the prediction-model page: metamisc::ccalc, oecalc and valmeta
# (frequentist, two-stage) on 33 data sets (15 for the c-statistic, 18 for the total O:E ratio).
#
#   Rscript prediction-model-ma/validate/valmeta-reference.R     # writes valmeta-reference.json here
#
# Needs metafor and metamisc. Where metamisc is not installed (it is not built for webR), set
# METAMISC_SRC to a checkout of the CRAN source (https://github.com/cran/metamisc): the script then
# sources the package's own R files and loads its data files. The saved file was made that way with
# the versions written into it (see "versions"). Set ALM_OUT to write the JSON somewhere else.
# Unit test: hub/shared/tests/unit/prediction-model-valmeta.test.mjs.
suppressPackageStartupMessages(library(metafor))
src <- Sys.getenv("METAMISC_SRC", "")
if (nzchar(src)) {
  for (f in c("basics.r", "valmeta_utils.r", "bugs_utils.r", "ccalc.r", "oecalc.R", "valmeta.r")) source(file.path(src, "R", f))
  load(file.path(src, "data", "EuroSCORE.rda")); load(file.path(src, "data", "Framingham.rda"))
  mm_version <- paste(read.dcf(file.path(src, "DESCRIPTION"))[1, "Version"], "(CRAN source, sourced)")
} else {
  suppressPackageStartupMessages(library(metamisc)); data(EuroSCORE); data(Framingham)
  mm_version <- as.character(packageVersion("metamisc"))
}

# Minimal JSON writer: numbers at 17 significant digits; NA, NaN and infinities as strings.
to_json <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, to_json, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, to_json, ""), collapse = ","), "]"))
  }
  one <- function(v) {
    if (is.character(v)) return(if (is.na(v)) '"NA"' else paste0('"', gsub('"', '\\\\"', v), '"'))
    if (is.logical(v)) return(if (is.na(v)) '"NA"' else if (v) "true" else "false")
    if (is.na(v) && !is.nan(v)) return('"NA"')
    if (is.nan(v)) return('"NaN"')
    if (is.infinite(v)) return(if (v > 0) '"Inf"' else '"-Inf"')
    sprintf("%.17g", v)
  }
  if (length(x) == 1 && is.null(attr(x, "vec"))) return(one(x))
  paste0("[", paste(vapply(x, one, ""), collapse = ","), "]")
}
vec <- function(x) { x <- as.vector(x); attr(x, "vec") <- TRUE; x }
quiet <- function(expr) suppressWarnings(suppressMessages(expr))

CCOLS <- c("cstat", "cstat.se", "cstat.cilb", "cstat.ciub", "cstat.cilv", "sd.LP", "N", "O", "Po")
OCOLS <- c("OE", "OE.se", "OE.cilb", "OE.ciub", "OE.cilv", "EO", "EO.se", "N", "O", "E", "Po", "Po.se", "Pe")
full <- function(d, cols) {            # every column present; confidence level 0.95 where not given
  k <- nrow(d)
  for (cn in cols) if (is.null(d[[cn]])) d[[cn]] <- rep(NA_real_, k)
  for (cn in intersect(c("cstat.cilv", "OE.cilv"), cols)) d[[cn]][is.na(d[[cn]])] <- 0.95
  d[, c("label", cols)]
}

# ---------------------------------------------------------------- data sets: c-statistic
set.seed(20261217)
sim_c <- function(k, mu = 1.1, tau = 0.25, nlo = 200, nhi = 5000) {
  N <- round(exp(runif(k, log(nlo), log(nhi)))); Po <- runif(k, 0.03, 0.35); O <- pmax(3, round(N * Po))
  truec <- plogis(rnorm(k, mu, tau))
  m <- N - O; ns <- N / 2 - 1
  v <- truec * (1 - truec) * (1 + ns * (1 - truec) / (2 - truec) + ns * truec / (1 + truec)) / (m * O)
  cst <- pmin(0.985, pmax(0.515, truec + rnorm(k, 0, sqrt(v))))
  se <- sqrt(v) * runif(k, 0.85, 1.2)
  data.frame(label = paste0("V", 1:k), cstat = round(cst, 3), cstat.se = signif(se, 3), N = N, O = O, Po = O / N,
             sd.LP = round(runif(k, 0.5, 2.2), 2), stringsAsFactors = FALSE)
}
ci_of <- function(d, lv) { z <- qnorm(0.5 + lv / 2); l <- log(d$cstat / (1 - d$cstat)); s <- d$cstat.se / (d$cstat * (1 - d$cstat))
  d$cstat.cilb <- round(plogis(l - z * s), 3); d$cstat.ciub <- round(plogis(l + z * s), 3); d$cstat.cilv <- lv; d }
keep <- function(d, cols) d[, c("label", cols), drop = FALSE]

e <- EuroSCORE
csets <- list(
  euroscore = data.frame(label = as.character(e$Study), cstat = e$c.index, cstat.se = e$se.c.index, cstat.cilb = e$c.index.95CIl,
                         cstat.ciub = e$c.index.95CIu, N = e$n, O = e$n.events, stringsAsFactors = FALSE),
  euroscore_c_only_counts = data.frame(label = as.character(e$Study), cstat = e$c.index, N = e$n, O = e$n.events, stringsAsFactors = FALSE),
  framingham = data.frame(label = as.character(Framingham$AuthorYear), cstat = Framingham$c.index, cstat.se = Framingham$se.c.index,
                          cstat.cilb = Framingham$c.index.95CIl, cstat.ciub = Framingham$c.index.95CIu,
                          N = Framingham$n, O = Framingham$n.events, stringsAsFactors = FALSE)
)
csets$framingham$label <- make.unique(csets$framingham$label)
d <- sim_c(12); csets$se_only <- keep(d, c("cstat", "cstat.se"))
d <- ci_of(sim_c(10), 0.95); csets$ci95_only <- keep(d, c("cstat", "cstat.cilb", "cstat.ciub"))
d <- sim_c(11); lv <- rep(c(0.90, 0.95, 0.99), length.out = 11); d <- ci_of(d, lv); csets$ci_mixed_levels <- keep(d, c("cstat", "cstat.cilb", "cstat.ciub", "cstat.cilv"))
d <- sim_c(9); csets$n_and_events <- keep(d, c("cstat", "N", "O"))
d <- sim_c(8); csets$n_and_po <- keep(d, c("cstat", "N", "Po"))
d <- sim_c(8); csets$events_and_po <- keep(d, c("cstat", "O", "Po"))
d <- sim_c(9); csets$sd_lp <- keep(d, c("sd.LP", "N", "O"))
d <- ci_of(sim_c(14), 0.95)                                   # every route in one table, two rows unusable
d$cstat.se[c(1, 4, 5, 6, 9:14)] <- NA; d$cstat.cilb[c(2, 3, 5, 6, 8, 11:14)] <- NA; d$cstat.ciub[c(2, 3, 5, 6, 8, 11:14)] <- NA
d$N[c(1, 2, 7, 12, 13)] <- NA; d$O[c(1, 5, 12)] <- NA; d$Po[c(2, 6, 7, 12, 13)] <- NA
d$sd.LP[-c(10, 11, 14)] <- NA; d$cstat[c(11, 14)] <- NA; d$cstat[13] <- 0.71
csets$mixed_routes <- keep(d, c("cstat", "cstat.se", "cstat.cilb", "cstat.ciub", "cstat.cilv", "sd.LP", "N", "O", "Po"))
d <- sim_c(3); csets$three_studies <- keep(d, c("cstat", "cstat.se"))
d <- sim_c(2); csets$two_studies <- keep(d, c("cstat", "cstat.se"))
d <- sim_c(10, tau = 0, nlo = 150, nhi = 600); d$cstat <- round(plogis(1.0 + c(-.02, .01, 0, .02, -.01, .015, -.015, .005, -.005, 0)), 3)
csets$homogeneous <- keep(d, c("cstat", "cstat.se"))
d <- sim_c(9, mu = 2.6, tau = 0.5); csets$high_discrimination <- keep(d, c("cstat", "N", "O"))

# ---------------------------------------------------------------- data sets: total O:E ratio
sim_oe <- function(k, mu = 0, tau = 0.25, nlo = 300, nhi = 20000) {
  N <- round(exp(runif(k, log(nlo), log(nhi)))); Pe <- runif(k, 0.02, 0.3)
  E <- N * Pe; O <- pmax(1, rpois(k, E * exp(rnorm(k, mu, tau)))); O <- pmin(O, N - 1)
  data.frame(label = paste0("V", 1:k), N = N, O = O, E = round(E, 1), Po = O / N, Pe = round(E, 1) / N, stringsAsFactors = FALSE)
}
osets <- list(
  euroscore = data.frame(label = as.character(e$Study), N = e$n, O = e$n.events, E = e$e.events, stringsAsFactors = FALSE),
  euroscore_po_pe = data.frame(label = as.character(e$Study), N = e$n, Po = e$Po, Pe = e$Pe, stringsAsFactors = FALSE),
  framingham = data.frame(label = make.unique(as.character(Framingham$AuthorYear)), N = Framingham$n, Po = Framingham$Po, Pe = Framingham$Pe, stringsAsFactors = FALSE)
)
d <- sim_oe(10); d$OE <- round(d$O / d$E, 3); d$OE.se <- signif(sqrt(d$O * (1 - d$O / d$N)) / d$E, 3); osets$oe_and_se <- keep(d, c("OE", "OE.se"))
d <- sim_oe(11); d$OE <- round(d$O / d$E, 3); lv <- rep(c(0.95, 0.90, 0.99), length.out = 11); s <- sqrt(1 / d$O - 1 / d$N)
d$OE.cilb <- round(exp(log(d$OE) - qnorm(0.5 + lv / 2) * s), 3); d$OE.ciub <- round(exp(log(d$OE) + qnorm(0.5 + lv / 2) * s), 3); d$OE.cilv <- lv
osets$oe_and_ci <- keep(d, c("OE", "OE.cilb", "OE.ciub", "OE.cilv"))
d <- sim_oe(9); osets$o_pe_n <- keep(d, c("O", "Pe", "N"))
d <- sim_oe(9); osets$e_po_n <- keep(d, c("E", "Po", "N"))
d <- sim_oe(8); d$EO <- round(d$E / d$O, 3); d$EO.se <- signif(d$EO * sqrt(1 / d$O - 1 / d$N), 3); osets$eo_and_se <- keep(d, c("EO", "EO.se"))
d <- sim_oe(8); osets$o_e_po <- keep(d, c("O", "E", "Po"))
d <- sim_oe(8); osets$o_e_pe <- keep(d, c("O", "E", "Pe"))
d <- sim_oe(10); osets$o_and_e <- keep(d, c("O", "E"))
d <- sim_oe(9); d$Po <- round(d$Po, 4); d$Pe <- round(d$Pe, 4); d$Po.se <- signif(sqrt(d$Po * (1 - d$Po) / d$N), 3); osets$po_pe_sepo <- keep(d, c("Po", "Pe", "Po.se"))
d <- sim_oe(7); d$E[c(2, 5)] <- 0; d$O[2] <- 0; d$O[5] <- 2; osets$zero_expected <- keep(d, c("O", "E", "N"))
d <- sim_oe(16)                                               # every route in one table; rows 15 and 16 have no standard error
d$OE <- round(d$O / d$E, 3) + 0.01; d$OE.se <- signif(sqrt(d$O) / d$E, 3); d$OE.cilb <- round(d$OE * 0.8, 3); d$OE.ciub <- round(d$OE * 1.25, 3)
d$OE.cilv <- 0.95; d$OE.cilv[2] <- 0.9; d$EO <- round(d$E / d$O, 3); d$EO.se <- signif(d$EO / sqrt(d$O), 3); d$Po.se <- signif(sqrt(d$Po * (1 - d$Po) / d$N), 3)
blank <- function(d, rows, cols) { d[rows, cols] <- NA; d }
d <- blank(d, 3:16, c("OE.se")); d <- blank(d, c(1, 4:16), c("OE.cilb", "OE.ciub")); d <- blank(d, c(3:6, 8:16), c("OE")); d <- blank(d, c(1:8, 10:16), c("EO", "EO.se"))
d <- blank(d, c(1, 2, 7, 9:16), "N"); d <- blank(d, c(1, 2, 4, 6, 7, 9, 13:16), "O"); d <- blank(d, c(1, 2, 5, 6, 7, 9, 13:16), "E")
d <- blank(d, c(1:3, 5, 7:10, 12), "Po"); d <- blank(d, c(1:3, 4, 7:9, 10, 11), "Pe"); d <- blank(d, c(1:13, 15, 16), "Po.se"); d <- blank(d, 16, c("Po", "Pe"))
d$N[6] <- 4000; d$N[15] <- NA
osets$mixed_routes <- keep(d, OCOLS)
d <- sim_oe(3); osets$three_studies <- keep(d, c("O", "E", "N"))
d <- sim_oe(2); osets$two_studies <- keep(d, c("O", "E", "N"))
d <- sim_oe(8, tau = 0, nlo = 300, nhi = 900); d$O <- round(d$E); osets$homogeneous <- keep(d, c("O", "E", "N"))
d <- sim_oe(9, mu = 0.6, tau = 0.5, nlo = 60, nhi = 300); osets$small_miscalibrated <- keep(d, c("O", "E", "N"))

# ---------------------------------------------------------------- run
METHODS <- c("REML", "ML", "DL", "PM", "EB", "HE", "HS", "SJ", "FE"); TESTS <- c("knha", "z")
# valmeta hands "..." to metafor::rma. With metafor's default stopping rule (threshold 1e-5) the iterative
# estimators stop up to about 1e-5 short of the estimate, so "fits" are made with the tight rule below and
# "fits_default" repeats the iterative estimators with the package defaults.
CTRL <- list(threshold = 1e-12, tol = 1e-13, maxiter = 10000)
ITER <- c("REML", "ML", "PM", "EB")
perf <- function(ds) list(theta = vec(ds$theta), se = vec(ds$theta.se), cilb = vec(ds$theta.cilb), ciub = vec(ds$theta.ciub),
                          source = vec(as.character(ds$theta.source)),
                          se_source = if (is.null(ds$theta.se.source)) NULL else vec(as.character(ds$theta.se.source)))
pooled <- function(est, ci.lb, ci.ub, pi.lb, pi.ub, fit) list(est = est, ci_lb = ci.lb, ci_ub = ci.ub, pi_lb = pi.lb, pi_ub = pi.ub,
  b = as.numeric(fit$beta), se = fit$se, tau2 = fit$tau2, k = fit$k, QE = fit$QE, I2 = if (is.null(fit$I2)) NA else fit$I2)
out <- list(versions = list(R = R.version.string, metafor = as.character(packageVersion("metafor")), metamisc = mm_version),
            methods = vec(METHODS), tests = vec(TESTS), cstat = list(), oe = list())
nstudy <- 0; nfit <- 0; failed <- list()

for (nm in names(csets)) {
  d <- full(csets[[nm]], CCOLS); k <- nrow(d)
  res <- list(data = lapply(d, vec), study = list(), fits = list(), fits_default = list())
  for (model in c("normal/logit", "normal/identity")) {
    g <- if (model == "normal/logit") "log(cstat/(1-cstat))" else NULL
    for (am in c(4, 2)) for (lv in c(0.95, 0.90)) {
      ds <- quiet(ccalc(cstat = d$cstat, cstat.se = d$cstat.se, cstat.cilb = d$cstat.cilb, cstat.ciub = d$cstat.ciub, cstat.cilv = d$cstat.cilv,
                        sd.LP = d$sd.LP, N = d$N, O = d$O, Po = d$Po, slab = d$label, g = g, level = lv, approx.se.method = am))
      res$study[[length(res$study) + 1]] <- c(list(model = model, approx = am, level = lv), perf(ds)); nstudy <- nstudy + 1
    }
    for (method in METHODS) for (test in TESTS) for (lv in c(0.95, 0.90)) {
      if (lv == 0.90 && !(method %in% c("REML", "DL"))) next
      key <- list(model = model, method = method, test = test, level = lv)
      r <- tryCatch(quiet(valmeta(measure = "cstat", cstat = d$cstat, cstat.se = d$cstat.se, cstat.cilb = d$cstat.cilb, cstat.ciub = d$cstat.ciub,
                                  cstat.cilv = d$cstat.cilv, sd.LP = d$sd.LP, N = d$N, O = d$O, Po = d$Po, slab = d$label,
                                  method = method, test = test, pars = list(model.cstat = model, level = lv), control = CTRL)), error = function(err) conditionMessage(err))
      if (is.character(r)) { failed[[length(failed) + 1]] <- c(list(measure = "cstat", set = nm), key, list(error = r)); next }
      res$fits[[length(res$fits) + 1]] <- c(key, pooled(r$est, r$ci.lb, r$ci.ub, r$pi.lb, r$pi.ub, r$fit)); nfit <- nfit + 1
    }
    for (method in ITER) {
      r <- quiet(valmeta(measure = "cstat", cstat = d$cstat, cstat.se = d$cstat.se, cstat.cilb = d$cstat.cilb, cstat.ciub = d$cstat.ciub,
                         cstat.cilv = d$cstat.cilv, sd.LP = d$sd.LP, N = d$N, O = d$O, Po = d$Po, slab = d$label, method = method, pars = list(model.cstat = model)))
      res$fits_default[[length(res$fits_default) + 1]] <- c(list(model = model, method = method, test = "knha", level = 0.95), pooled(r$est, r$ci.lb, r$ci.ub, r$pi.lb, r$pi.ub, r$fit)); nfit <- nfit + 1
    }
  }
  # metamisc 0.4.0, logit scale, c-statistic derived from the SD of the linear predictor: restore.c.var.hanley2()
  # hands the logit of c to the Hanley-McNeil formula, which needs c itself. "fixed" holds the result with c.
  if (any(!is.na(d$sd.LP))) {
    g <- "log(cstat/(1-cstat))"; res$fixed <- list(study = list(), fits = list())
    fixed_calc <- function(am, lv) {
      ds <- quiet(ccalc(cstat = d$cstat, cstat.se = d$cstat.se, cstat.cilb = d$cstat.cilb, cstat.ciub = d$cstat.ciub, cstat.cilv = d$cstat.cilv,
                        sd.LP = d$sd.LP, N = d$N, O = d$O, Po = d$Po, slab = d$label, g = g, level = lv, approx.se.method = am))
      id <- quiet(ccalc(cstat = d$cstat, cstat.se = d$cstat.se, cstat.cilb = d$cstat.cilb, cstat.ciub = d$cstat.ciub, cstat.cilv = d$cstat.cilv,
                        sd.LP = d$sd.LP, N = d$N, O = d$O, Po = d$Po, slab = d$label, g = NULL, level = lv, approx.se.method = am))
      rows <- which(is.na(d$cstat) & !is.na(d$sd.LP) & (is.na(d$cstat.cilb) | is.na(d$cstat.ciub)))
      ds$theta.se[rows] <- id$theta.se[rows] / (id$theta[rows] * (1 - id$theta[rows]))
      ds$theta.cilb[rows] <- ds$theta[rows] + qnorm((1 - lv) / 2) * ds$theta.se[rows]; ds$theta.ciub[rows] <- ds$theta[rows] + qnorm((1 + lv) / 2) * ds$theta.se[rows]
      ds$theta.se.source[rows] <- ifelse(is.na(ds$theta.se[rows]), "Standard Error", paste0("Newcombe (Method ", am, ")")); ds
    }
    for (am in c(4, 2)) for (lv in c(0.95, 0.90)) res$fixed$study[[length(res$fixed$study) + 1]] <- c(list(model = "normal/logit", approx = am, level = lv), perf(fixed_calc(am, lv)))
    for (method in METHODS) for (test in TESTS) {
      ds <- fixed_calc(4, 0.95); tst <- if (method == "FE") "z" else test
      fit <- quiet(metafor::rma(yi = ds$theta, sei = ds$theta.se, method = method, test = tst, control = CTRL)); p <- predict(fit, level = 0.95)
      pin <- quiet(calcPredInt(coefficients(fit), sigma2 = fit$se^2, tau2 = fit$tau2, k = fit$k, level = 0.95))
      res$fixed$fits[[length(res$fixed$fits) + 1]] <- c(list(model = "normal/logit", method = method, test = test, level = 0.95),
        pooled(as.numeric(inv.logit(coefficients(fit))), inv.logit(p$ci.lb), inv.logit(p$ci.ub), if (method == "FE") NA else inv.logit(pin$lower), if (method == "FE") NA else inv.logit(pin$upper), fit))
      nfit <- nfit + 1
    }
  }
  out$cstat[[nm]] <- res
}

for (nm in names(osets)) {
  d <- full(osets[[nm]], OCOLS); k <- nrow(d); hasEO <- any(!is.na(d$EO))
  res <- list(data = lapply(d, vec), study = list(), fits = list(), fits_default = list(), pooled_by = if (hasEO) "rma on oecalc (valmeta has no EO argument)" else "valmeta")
  for (model in c("normal/log", "normal/identity")) {
    g <- if (model == "normal/log") "log(OE)" else NULL
    calc <- function(lv) quiet(oecalc(OE = d$OE, OE.se = d$OE.se, OE.cilb = d$OE.cilb, OE.ciub = d$OE.ciub, OE.cilv = d$OE.cilv, EO = d$EO, EO.se = d$EO.se,
                                      N = d$N, O = d$O, E = d$E, Po = d$Po, Po.se = d$Po.se, Pe = d$Pe, slab = d$label, g = g, level = lv))
    for (lv in c(0.95, 0.90)) { ds <- calc(lv); res$study[[length(res$study) + 1]] <- c(list(model = model, level = lv), perf(ds), list(O = vec(ds$O), E = vec(ds$E), N = vec(ds$N))); nstudy <- nstudy + 1 }
    for (method in METHODS) for (test in TESTS) for (lv in c(0.95, 0.90)) {
      if (lv == 0.90 && !(method %in% c("REML", "DL"))) next
      key <- list(model = model, method = method, test = test, level = lv)
      r <- tryCatch(quiet({
        if (!hasEO) {
          v <- valmeta(measure = "OE", OE = d$OE, OE.se = d$OE.se, OE.cilb = d$OE.cilb, OE.ciub = d$OE.ciub, OE.cilv = d$OE.cilv, N = d$N, O = d$O, E = d$E,
                       Po = d$Po, Po.se = d$Po.se, Pe = d$Pe, slab = d$label, method = method, test = test, pars = list(model.oe = model, level = lv), control = CTRL)
          pooled(v$est, v$ci.lb, v$ci.ub, v$pi.lb, v$pi.ub, v$fit)
        } else {                                   # the same steps as valmeta, written out
          ds <- calc(lv); tst <- if (method == "FE") "z" else test
          fit <- metafor::rma(yi = ds$theta, sei = ds$theta.se, method = method, test = tst, control = CTRL); p <- predict(fit, level = lv)
          pin <- calcPredInt(coefficients(fit), sigma2 = fit$se^2, tau2 = fit$tau2, k = fit$k, level = lv); tr <- if (is.null(g)) identity else exp
          pooled(as.numeric(tr(coefficients(fit))), tr(p$ci.lb), tr(p$ci.ub), if (method == "FE") NA else tr(pin$lower), if (method == "FE") NA else tr(pin$upper), fit)
        }
      }), error = function(err) conditionMessage(err))
      if (is.character(r)) { failed[[length(failed) + 1]] <- c(list(measure = "OE", set = nm), key, list(error = r)); next }
      res$fits[[length(res$fits) + 1]] <- c(key, r); nfit <- nfit + 1
    }
    if (!hasEO) for (method in ITER) {
      v <- quiet(valmeta(measure = "OE", OE = d$OE, OE.se = d$OE.se, OE.cilb = d$OE.cilb, OE.ciub = d$OE.ciub, OE.cilv = d$OE.cilv, N = d$N, O = d$O, E = d$E,
                         Po = d$Po, Po.se = d$Po.se, Pe = d$Pe, slab = d$label, method = method, pars = list(model.oe = model)))
      res$fits_default[[length(res$fits_default) + 1]] <- c(list(model = model, method = method, test = "knha", level = 0.95), pooled(v$est, v$ci.lb, v$ci.ub, v$pi.lb, v$pi.ub, v$fit)); nfit <- nfit + 1
    }
  }
  out$oe[[nm]] <- res
}
# The c-statistic implied by an SD of the linear predictor: metamisc integrates with integrate()'s default
# tolerance; "tight" is the same integral with rel.tol 1e-13.
sds <- c(0.1, 0.25, 0.5, 0.76, 1, 1.5, 2, 2.13, 3, 5)
tightc <- function(s) 2 * integrate(function(x) inv.logit(sqrt(2) * s * x) * dnorm(x), 0, Inf, rel.tol = 1e-13, subdivisions = 2000L)$value
out$sd_lp_integral <- list(sd = vec(sds), metamisc = vec(calculate.cstat.sdPI(sds)), tight = vec(sapply(sds, tightc)))
out$failed <- failed
out$counts <- list(data_sets = length(csets) + length(osets), study_tables = nstudy, pooled_fits = nfit, failed = length(failed))

dest <- Sys.getenv("ALM_OUT", "")
if (!nzchar(dest)) {
  here <- tryCatch(dirname(normalizePath(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1]))), error = function(err) ".")
  dest <- file.path(here, "valmeta-reference.json")
}
writeLines(to_json(out), dest)
cat("data sets", out$counts$data_sets, "study tables", nstudy, "pooled fits", nfit, "failed", length(failed), "->", dest, "\n")
