# Check fixtures/htz-wald/reference.json (the base-R reference that
# rve-meta/wald.js matches, see htz-wald.node.cjs) against the real packages:
#   robumeta::robu(modelweights = "CORR", small = TRUE)
#   clubSandwich::Wald_test(vcov = "CR2", test = c("HTZ", "Naive-F", "Naive-Fp", "chi-sq"))
#   clubSandwich::coef_test(vcov = "CR2", test = "Satterthwaite")
# Needs robumeta, clubSandwich and jsonlite (not available in the cloud webR,
# so this runs on a desktop R):
#   Rscript rve-meta/tests/htz-wald-pc2-clubSandwich.R
# Prints the max differences and exits with status 1 if any check fails: a
# difference above the tolerance, or NA/Inf on one side against a finite value
# on the other (tolerance 1e-8 relative to max(1, |R|) for statistics and df; 1e-8 absolute
# for p-values).
suppressPackageStartupMessages({ library(robumeta); library(clubSandwich); library(jsonlite) })
ref <- fromJSON("rve-meta/tests/fixtures/htz-wald/reference.json", simplifyVector = FALSE)
TOL <- 1e-8
worst <- c(stat = 0, p = 0); fails <- character()
chk <- function(app, R, label, kind = "stat", tol = TOL) {
  # Both missing (NA/NaN) or both the same infinity count as agreement; NA or
  # Inf against a finite value (or against a different non-finite value) is a
  # failure, never silently zero.
  if (is.null(app)) app <- NA
  if (is.null(R)) R <- NA
  if (length(app) != 1 || length(R) != 1) { d <- Inf }
  else if (is.na(app) || is.na(R)) { d <- if (is.na(app) && is.na(R)) 0 else Inf }
  else if (!is.finite(app) || !is.finite(R)) { d <- if (identical(app, R)) 0 else Inf }
  else d <- if (kind == "p") abs(app - R) else abs(app - R) / max(1, abs(R))
  worst[kind] <<- max(worst[kind], d)
  if (d > tol) fails <<- c(fails, sprintf("%s: reference=%s R=%s", label, format(app, digits = 15), format(R, digits = 15)))
}
for (cs in ref$cases) {
  dat <- read.csv(file.path("rve-meta/tests/fixtures/htz-wald", cs$csv), stringsAsFactors = FALSE)
  preds <- setdiff(names(dat), c("cluster", "yi", "vi"))
  fml <- as.formula(paste("yi ~", paste(preds, collapse = " + ")))
  fit <- robu(fml, data = dat, studynum = cluster, var.eff.size = vi,
              modelweights = "CORR", rho = cs$rho, small = TRUE)
  chk(fit$mod_info$tau.sq[1], cs$tau2, paste(cs$name, "tau2"))
  ct <- coef_test(fit, vcov = "CR2", test = "Satterthwaite")
  for (j in seq_along(cs$beta)) {
    chk(ct$beta[j], cs$beta[[j]], sprintf("%s beta[%d]", cs$name, j))
    chk(ct$SE[j], cs$se[[j]], sprintf("%s SE[%d]", cs$name, j))
    chk(ct$df_Satt[j], cs$df_satt[[j]], sprintf("%s df[%d]", cs$name, j))
  }
  for (i in seq_along(cs$tests)) {
    t <- cs$tests[[i]]
    C <- do.call(rbind, lapply(t$C, unlist))
    w <- Wald_test(fit, constraints = C, vcov = "CR2", test = c("HTZ", "Naive-F", "Naive-Fp", "chi-sq"))
    w <- as.data.frame(w); rownames(w) <- w$test
    L <- sprintf("%s test %d (q=%d)", cs$name, i, t$q)
    chk(w["HTZ", "Fstat"], t$F_HTZ, paste(L, "HTZ F"))
    chk(w["HTZ", "df_denom"], t$df2_HTZ, paste(L, "HTZ df_denom"))
    chk(w["HTZ", "p_val"], if (is.null(t$p_HTZ)) NA else t$p_HTZ, paste(L, "HTZ p"), "p")
    chk(w["Naive-F", "Fstat"], t$F_naive, paste(L, "Naive-F F"))
    chk(w["Naive-F", "df_denom"], t$df2_naive, paste(L, "Naive-F df_denom"))
    chk(w["Naive-F", "p_val"], t$p_naive, paste(L, "Naive-F p"), "p")
    chk(w["Naive-Fp", "Fstat"], t$F_naive, paste(L, "Naive-Fp F"))
    chk(w["Naive-Fp", "df_denom"], t$df2_naivep, paste(L, "Naive-Fp df_denom"))
    chk(w["Naive-Fp", "p_val"], t$p_naivep, paste(L, "Naive-Fp p"), "p")
    chk(w["chi-sq", "p_val"], t$p_chisq, paste(L, "chi-sq p"), "p")
  }
}
# Uncentred moderators (Codex re-review of fb15a24e): shifting a moderator by a
# constant leaves the slope-only tests unchanged, so clubSandwich on the shifted
# data must reproduce the reference values for the original data (1e-6 relative
# for F and df, allowing for robumeta's own conditioning; 1e-8 absolute for p).
for (sh in list(list(name = "small5", col = "dose_weeks"), list(name = "sim14", col = "x1"))) {
  cs <- Filter(function(x) x$name == sh$name, ref$cases)[[1]]
  dat <- read.csv(file.path("rve-meta/tests/fixtures/htz-wald", cs$csv), stringsAsFactors = FALSE)
  dat[[sh$col]] <- 2000 + dat[[sh$col]]
  preds <- setdiff(names(dat), c("cluster", "yi", "vi"))
  fit <- robu(as.formula(paste("yi ~", paste(preds, collapse = " + "))), data = dat, studynum = cluster,
              var.eff.size = vi, modelweights = "CORR", rho = cs$rho, small = TRUE)
  for (i in seq_along(cs$tests)) {
    t <- cs$tests[[i]]
    C <- do.call(rbind, lapply(t$C, unlist))
    if (any(C[, 1] != 0)) next # hypotheses involving the intercept change meaning under a shift
    w <- as.data.frame(Wald_test(fit, constraints = C, vcov = "CR2", test = "HTZ"))
    L <- sprintf("%s (%s + 2000) test %d", cs$name, sh$col, i)
    chk(w$Fstat[1], t$F_HTZ, paste(L, "HTZ F"), tol = 1e-6)
    chk(w$df_denom[1], t$df2_HTZ, paste(L, "HTZ df_denom"), tol = 1e-6)
    chk(w$p_val[1], t$p_HTZ, paste(L, "HTZ p"), "p")
  }
}
cat(sprintf("max relative diff (stats, df): %.3g; max abs diff (p): %.3g\n", worst["stat"], worst["p"]))
print(sessionInfo())
if (length(fails)) {
  cat(fails, sep = "\n")
  cat(sprintf("FAIL: %d check(s) exceed %g or disagree on NA/Inf\n", length(fails), TOL))
  quit(save = "no", status = 1)
}
cat("PASS: reference.json agrees with robumeta + clubSandwich\n")
