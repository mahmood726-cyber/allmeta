# Live R reference: mada::reitsma(method = "ml") (bivariate normal model on logit(Se), logit(FPR); zero cells get 0.5 in all cells of
# the study set, its default), pooled Se and Sp from the fixed effects.
suppressPackageStartupMessages({library(mada); library(jsonlite)})
cases <- fromJSON("validation/r-hub-live/hsroc/cases.json", simplifyVector = FALSE)
cat(sprintf("R %s mada %s\n", getRversion(), packageVersion("mada")), file = stderr())
out <- list()
for (cs in cases) {
  m <- do.call(rbind, lapply(cs$rows, function(r) data.frame(TP = r[[2]], FP = r[[3]], FN = r[[4]], TN = r[[5]])))
  r <- reitsma(m, method = "ml")
  mu1 <- unname(r$coefficients[1]); mu2 <- unname(r$coefficients[2])
  out[[cs$name]] <- list(k = nrow(m), model = "bivariate-ML", mu_se = mu1, mu_fpr = mu2, tau_se2 = r$Psi[1, 1], tau_fpr2 = r$Psi[2, 2],
    rho = r$Psi[1, 2] / sqrt(r$Psi[1, 1] * r$Psi[2, 2]), pool_se = plogis(mu1), pool_sp = 1 - plogis(mu2))
}
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
