# From repository root: Rscript dose-response-ma/validate/sparse-one-stage-spline.R
# Synthetic inputs only. No downloads and no production-engine output is read.
for (p in c("dosresmeta", "mixmeta", "Hmisc", "jsonlite")) {
  if (!requireNamespace(p, quietly = TRUE)) stop("Required installed package: ", p)
}
knots <- c(0, 3, 6, 10)
B <- function(dose) Hmisc::rcspline.eval(dose, knots = knots, inclx = TRUE, norm = 2)
make_case <- function(name, refs, reverse = FALSE) {
  doses <- list(c(2, 5), c(4, 8), c(6, 10), c(7, 12))
  effects <- list(c(.12, .31), c(.18, .27), c(.22, .14), c(.15, -.08))
  ses <- list(c(.12, .16), c(.14, .18), c(.13, .17), c(.15, .19))
  d <- do.call(rbind, lapply(1:4, function(i) data.frame(
    id = paste0("synthetic-", i), dose = c(refs[i], doses[[i]]),
    logrr = c(0, effects[[i]]), se = c(0, ses[[i]]))))
  if (reverse) d <- d[nrow(d):1, ]
  rownames(d) <- NULL
  fit <- dosresmeta::dosresmeta(logrr ~ B(dose), id = id, se = se, data = d,
    covariance = "indep", proc = "1stage", method = "fixed", center = TRUE)
  stopifnot(fit$proc == "1stage", fit$method == "fixed", length(coef(fit)) == 3)
  refused <- tryCatch({
    dosresmeta::dosresmeta(logrr ~ B(dose), id = id, se = se, data = d,
      covariance = "indep", proc = "2stage", method = "fixed", center = TRUE)
    FALSE
  }, error = function(e) TRUE)
  stopifnot(refused)
  grid <- c(0, 1, 2, 5, 9, 12) # predict.dosresmeta requires xref in newdata
  xref <- refs[1]
  pred <- predict(fit, newdata = data.frame(dose = grid), xref = xref, expo = FALSE)
  list(name = name, rows = d, knots = knots, grid = grid, xref = xref,
    two_stage_refused = refused, coef = unname(coef(fit)), vcov = unname(vcov(fit)),
    logLik = as.numeric(logLik(fit)), prediction = list(logRR = unname(pred$pred),
      se = unname((pred$ci.ub - pred$pred) / qnorm(.975))))
}
cases <- list(make_case("zero-reference", c(0, 0, 0, 0)),
  make_case("shifted-references", c(1, 2, 3, 4)),
  make_case("reversed-rows", c(1, 2, 3, 4), TRUE))
out <- list(R = R.version.string,
  packages = lapply(setNames(c("dosresmeta", "mixmeta", "Hmisc", "jsonlite"),
    c("dosresmeta", "mixmeta", "Hmisc", "jsonlite")), function(p) as.character(packageVersion(p))),
  call = 'dosresmeta::dosresmeta(logrr ~ B(dose), id = id, se = se, data = d, covariance = "indep", proc = "1stage", method = "fixed", center = TRUE)',
  basis_call = 'Hmisc::rcspline.eval(dose, knots = c(0, 3, 6, 10), inclx = TRUE, norm = 2)',
  prediction_call = 'predict(fit, newdata = data.frame(dose = grid), xref = xref, expo = FALSE)',
  cases = cases)
script <- sub("^--file=", "", grep("^--file=", commandArgs(), value = TRUE)[1])
target <- file.path(dirname(script), "sparse-one-stage-spline.json")
jsonlite::write_json(out, target, auto_unbox = TRUE, digits = NA, pretty = TRUE)
cat(R.version.string, "\nWrote", target, "with", length(cases), "synthetic cases\n")
