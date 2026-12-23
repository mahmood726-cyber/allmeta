suppressPackageStartupMessages({ library(jsonlite); library(metafor); library(mvmeta) })
cat("metafor", as.character(packageVersion("metafor")), "| mvmeta", as.character(packageVersion("mvmeta")), "\n")
args <- commandArgs(FALSE); here <- dirname(sub("--file=", "", args[grep("--file=", args)])); out <- file.path(here, "out")
source(file.path(here, "common.R"))
P <- fromJSON(file.path(out, "page_surrogate.json"), simplifyVector = FALSE)
num <- function(x) if (is.null(x)) NA_real_ else as.numeric(x)
for (case in names(P)) {
  p <- P[[case]]; pr <- p$pairs; r <- p$r; pt <- paste0("surrogate:", case)
  s <- sapply(pr, function(z) z$s); f <- sapply(pr, function(z) z$f); se <- sapply(pr, function(z) z$seF); w <- 1 / se^2; k <- length(s)
  mf <- rma(f, vi = se^2, mods = ~ s, method = "FE"); m0 <- rma(f, vi = se^2, method = "FE")
  wl <- lm(f ~ s, weights = w)
  add_claim(pt, "slope", r$slope, unname(coef(mf)["s"]), 1e-9, "metafor rma FE, mods = ~ s")
  add_claim(pt, "intercept", r$intercept, unname(coef(mf)["intrcpt"]), 1e-9, "metafor rma FE, mods = ~ s")
  add_claim(pt, "naive R2 (weighted)", r$r2_naive, summary(wl)$r.squared, 1e-9, "stats lm, weights 1/SE^2")
  add_claim(pt, "Pearson r", r$pearson, cor(s, f), 1e-9, "stats cor")
  add_claim(pt, "Q of final effects", r$Q, unname(m0$QE), 1e-9, "metafor rma FE")
  add_claim(pt, "I2 of final effects (fraction)", r$i2, max(0, unname(m0$I2) / 100), 1e-9, "metafor rma FE")
  loo <- sapply(seq_len(k), function(i) summary(lm(f[-i] ~ s[-i], weights = w[-i]))$r.squared)
  add_claim(pt, "leave-one-out R2 min", r$loo_min, min(loo), 1e-9, "stats lm, weights 1/SE^2")
  add_claim(pt, "leave-one-out R2 max", r$loo_max, max(loo), 1e-9, "stats lm, weights 1/SE^2")
  add_claim(pt, "fitted null crossing (-a/b)", r$ste, -unname(coef(mf)["intrcpt"]) / unname(coef(mf)["s"]), 1e-9, "metafor rma FE coefficients")
  vadj <- var(f) - mean(se^2); deg <- (m0$QE <= k - 1) || (vadj <= 0.25 * var(f)) || var(s) <= 0
  radj <- if (deg) NA_real_ else min(cov(s, f)^2 / (var(s) * vadj), 1)
  if (is.null(r$r2_adj)) { add_claim(pt, "moment-corrected R2 withheld (1 = withheld)", 1, as.numeric(is.na(radj)), 0, "page's printed formula re-coded in R (no package oracle exists)") }
  else add_claim(pt, "moment-corrected R2", r$r2_adj, radj, 1e-9, "page's printed formula re-coded in R (no package oracle exists)")
  if (!is.null(p$biv)) {
    sS <- sapply(pr, function(z) z$seS); rho <- sapply(pr, function(z) z$rho)
    S <- cbind(sS^2, rho * sS * se, se^2)
    for (meth in c("reml", "ml")) {
      pb <- p$biv[[meth]]; if (is.null(pb)) next
      mv <- mvmeta(cbind(s, f) ~ 1, S = S, method = meth)
      Psi <- mv$Psi; mu <- as.numeric(coef(mv))
      tol <- 5e-4   # mvmeta stops before the exact optimum (see surrogate-validation/validate/bivariate-exact.R)
      nm <- paste0("bivariate ", toupper(meth), " ")
      add_claim(pt, paste0(nm, "mean surrogate"), pb$mu$s, mu[1], tol, "mvmeta")
      add_claim(pt, paste0(nm, "mean final"), pb$mu$f, mu[2], tol, "mvmeta")
      add_claim(pt, paste0(nm, "between var surrogate"), pb$psi$ss, Psi[1, 1], tol, "mvmeta")
      add_claim(pt, paste0(nm, "between var final"), pb$psi$ff, Psi[2, 2], tol, "mvmeta")
      add_claim(pt, paste0(nm, "between cov"), pb$psi$sf, Psi[1, 2], tol, "mvmeta")
      add_claim(pt, paste0(nm, "logLik"), pb$logLik, as.numeric(logLik(mv)), 1e-3, "mvmeta")
      if (meth == "reml" && Psi[1, 1] > 1e-10) { sl <- Psi[1, 2] / Psi[1, 1]; add_claim(pt, "bivariate REML conditional slope psi_sf/psi_ss", pb$slope, sl, 5e-3, "mvmeta Psi") } } }
}
d <- write_claims(file.path(out, "claims_surrogate.csv"))
