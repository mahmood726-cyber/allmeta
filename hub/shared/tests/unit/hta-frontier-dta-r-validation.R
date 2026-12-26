# R reference for HTA frontierMeta.js DTAMetaAnalysis (bivariate, hsroc): mada::reitsma (REML),
# its summary point with Wald intervals on the logit scale, between-study covariance, AUC and the
# Rutter-Gatsonis HSROC parameters. Four mada data sets and eight simulated ones (two with zero cells).
suppressMessages(library(mada))
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 15, format = "g", width = 1))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
data(AuditC); data(Dementia); data(IAQ); data(SAQ)
sets <- list(AuditC = AuditC, Dementia = Dementia, IAQ = IAQ, SAQ = SAQ)
set.seed(20261219)
for (i in 1:8) {
  k <- c(4, 5, 6, 8, 12, 20, 30, 10)[i]
  m <- c(1.5, -1.8) + c(0.3, -0.4) * (i %% 3); sd <- c(0.5, 0.7) * c(1, 0.4, 1.6)[1 + i %% 3]; rho <- c(-0.6, 0.2, 0.5)[1 + i %% 3]
  z1 <- rnorm(k); z2 <- rho * z1 + sqrt(1 - rho^2) * rnorm(k)
  n1 <- sample(15:200, k, TRUE); n0 <- sample(20:400, k, TRUE)
  TP <- rbinom(k, n1, plogis(m[1] + sd[1] * z1)); FP <- rbinom(k, n0, plogis(m[2] + sd[2] * z2))
  if (i %in% c(3, 7)) { FP[1] <- 0; TP[2] <- n1[2] }
  sets[[paste0("sim", i)]] <- data.frame(TP = TP, FN = n1 - TP, FP = FP, TN = n0 - FP)
}
out <- c()
for (nm in names(sets)) {
  d <- sets[[nm]]
  f <- reitsma(d); s <- summary(f)
  ci <- s$coefficients
  out <- c(out, paste0('{"id":"', nm, '","tp":', arr(d$TP), ',"fn":', arr(d$FN), ',"fp":', arr(d$FP), ',"tn":', arr(d$TN),
    ',"sens":', num(ci["sensitivity", "Estimate"]), ',"sens_ci":', arr(ci["sensitivity", c("95%ci.lb", "95%ci.ub")]),
    ',"fpr":', num(ci["false pos. rate", "Estimate"]), ',"fpr_ci":', arr(ci["false pos. rate", c("95%ci.lb", "95%ci.ub")]),
    ',"psi":', arr(c(f$Psi[1, 1], f$Psi[2, 2], f$Psi[1, 2])), ',"auc":', num(s$AUC$AUC), ',"pauc":', num(s$AUC$pAUC),
    ',"hsroc":', arr(unlist(mada:::calc_hsroc_coef(f))), ',"hsroc_names":"', paste(names(unlist(mada:::calc_hsroc_coef(f))), collapse = " "), '"}'))
}
cat('{"reference":"mada ', as.character(packageVersion("mada")), ' reitsma (REML), R ', as.character(getRversion()), '","cases":[\n', sep = "")
cat(paste(out, collapse = ",\n")); cat("\n]}\n")
