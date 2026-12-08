# R references for two dosresmeta capabilities the dose-response app lacked (bundle B2):
#  1. single-study analysis: dosresmeta fits one study, switching to proc = "1stage", method = "fixed"
#     whatever was requested (dosresmeta 2.2.0 source: `if (length(unique(id)) == 1L)`);
#  2. covariance = "indep" without case or total counts: dosresmeta needs cases and n only for
#     "gl" and "h".
# Run from the worktree root:
#   Rscript hub/shared/tests/unit/dose-response-b2-r-gaps-reference.R
# Writes hub/shared/tests/unit/dose-response-b2-r-gaps-reference.json (17 significant digits).
suppressPackageStartupMessages({ library(dosresmeta); library(jsonlite) })
get_ds <- function(d) { e <- new.env(); data(list = d, package = "dosresmeta", envir = e); get(d, envir = e) }
cvd <- get_ds("alcohol_cvd"); cvd$type <- as.character(cvd$type)
crc <- get_ds("alcohol_crc"); crc$type <- as.character(crc$type); crc$n <- crc$peryears; crc$id <- as.character(crc$id)
cols <- c("id", "type", "dose", "cases", "n", "logrr", "se")
studies <- list(cvd_study1_cc = cvd[cvd$id == 1, cols], cvd_study5_ci = cvd[cvd$id == 5, cols],
                crc_atm_ir = crc[crc$id == "atm", cols])
basis <- function(model, kn) switch(model,
  linear = function(x) matrix(x, ncol = 1), quadratic = function(x) cbind(x, x^2),
  rcs3 = function(x) { nk <- length(kn); last <- kn[nk]; pen <- kn[nk - 1]; a <- matrix(x, ncol = 1)
    for (j in seq_len(nk - 2)) a <- cbind(a, (pmax(x - kn[j], 0)^3 - pmax(x - pen, 0)^3 * (last - kn[j]) / (last - pen) +
      pmax(x - last, 0)^3 * (pen - kn[j]) / (last - pen)) / (last - kn[1])^2); a })
fit_one <- function(d, model, covariance, counts = TRUE, proc = "2stage", method = "reml") {
  kn <- if (model == "rcs3") unname(quantile(d$dose, c(.1, .5, .9))) else NULL
  B <- basis(model, kn); d$B <- B(d$dose)
  args <- list(formula = logrr ~ B, id = d$id, type = d$type, se = d$se, data = d, covariance = covariance, proc = proc, method = method)
  if (counts) { args$cases <- d$cases; args$n <- d$n }
  f <- do.call(dosresmeta, args)
  pd <- sort(unique(d$dose)); X <- sweep(B(pd), 2, as.numeric(B(min(d$dose))), "-"); b <- coef(f); V <- vcov(f)
  g <- gof(f)
  list(model = model, knots = kn, covariance = covariance, requested = list(proc = proc, method = method),
    fitted = list(proc = f$proc, method = f$method), coef = unname(b), vcov = unname(V),
    Psi = if (is.null(f$Psi)) NULL else unname(f$Psi), logLik = as.numeric(f$logLik),
    wald = unname(waldtest(Sigma = V, b = b, Terms = seq_along(b))$chitest[1]),
    gof = list(D = g$deviance$D, R2 = g$R2, R2adj = g$R2adj),
    pred = list(dose = pd, ref = min(d$dose), logRR = as.numeric(X %*% b), se = sqrt(pmax(0, rowSums((X %*% V) * X)))))
}
single <- list()
for (s in names(studies)) for (model in c("linear", "quadratic", "rcs3")) for (covariance in c("gl", "h", "indep")) {
  r <- fit_one(studies[[s]], model, covariance); r$study <- s; single[[length(single) + 1]] <- r
}
nocounts <- list()
for (model in c("linear", "quadratic")) for (pm in list(c("2stage", "reml"), c("2stage", "fixed"), c("1stage", "ml")))
  nocounts[[length(nocounts) + 1]] <- fit_one(cvd[, cols], model, "indep", counts = FALSE, proc = pm[1], method = pm[2])
write_json(list(R = R.version.string, dosresmeta = as.character(packageVersion("dosresmeta")),
  mixmeta = as.character(packageVersion("mixmeta")), studies = studies, alcohol_cvd = cvd[, cols],
  single = single, indep_without_counts = nocounts),
  "hub/shared/tests/unit/dose-response-b2-r-gaps-reference.json", auto_unbox = TRUE, digits = NA, pretty = TRUE, null = "null", na = "null")
for (r in single) cat(r$study, r$model, r$covariance, r$fitted$proc, r$fitted$method, signif(r$coef, 8), "\n")
for (r in nocounts) cat("indep/no counts", r$model, r$fitted$proc, r$fitted$method, signif(r$coef, 8), "\n")
