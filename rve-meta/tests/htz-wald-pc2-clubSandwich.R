# Check fixtures/htz-wald/reference.json (the base-R reference that
# shared/rve-wald.js matches, see htz-wald.node.cjs) against the real packages:
#   robumeta::robu(modelweights = "CORR", small = TRUE)
#   clubSandwich::Wald_test(vcov = "CR2", test = c("HTZ", "Naive-F", "Naive-Fp", "chi-sq"))
#   clubSandwich::coef_test(vcov = "CR2", test = "Satterthwaite")
# Needs robumeta, clubSandwich and jsonlite (not available in the cloud webR,
# so this runs on a desktop R):
#   cd rve-meta/tests && Rscript htz-wald-pc2-clubSandwich.R
# Prints the max differences and stops with an error if any exceeds the
# tolerance (1e-8 relative to max(1, |R|) for statistics and df; 1e-8 absolute
# for p-values).
suppressPackageStartupMessages({ library(robumeta); library(clubSandwich); library(jsonlite) })
ref <- fromJSON("fixtures/htz-wald/reference.json", simplifyVector = FALSE)
TOL <- 1e-8
worst <- c(stat = 0, p = 0); fails <- character()
chk <- function(app, R, label, kind = "stat") {
  d <- if (kind == "p") abs(app - R) else abs(app - R) / max(1, abs(R))
  if (!is.finite(d)) d <- if (identical(is.na(app), is.na(R))) 0 else Inf
  worst[kind] <<- max(worst[kind], d)
  if (d > TOL) fails <<- c(fails, sprintf("%s: reference=%.15g R=%.15g", label, app, R))
}
for (cs in ref$cases) {
  dat <- read.csv(file.path("fixtures/htz-wald", cs$csv), stringsAsFactors = FALSE)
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
cat(sprintf("max relative diff (stats, df): %.3g; max abs diff (p): %.3g\n", worst["stat"], worst["p"]))
print(sessionInfo())
if (length(fails)) { cat(fails, sep = "\n"); stop(length(fails), " check(s) exceed ", TOL) }
cat("PASS: reference.json agrees with robumeta + clubSandwich\n")
