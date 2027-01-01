# Independent RMST and pooled estimates for the synthetic rows in the Node regression.
# Run with Rscript --vanilla and save stdout as survival_bundle_rmst_reference.csv.
suppressPackageStartupMessages(library(survival))
suppressPackageStartupMessages(library(metafor))
rows <- do.call(rbind, lapply(1:2, function(s) {
  scale <- c(1, 1.4)[s]
  do.call(rbind, lapply(0:1, function(arm) {
    i <- 0:29
    t <- (3 + ((i * 7 + arm * 5) %% 23) + i / 10) * if (arm == 1) scale * 1.3 else scale
    data.frame(study = paste0("S", s), treatment = arm, time = round(t, 2),
               event = as.integer((i + arm) %% 4 != 0))
  }))
}))
rows <- rbind(rows, data.frame(study = "S3", treatment = rep(0:1, each = 30), time = 10, event = 0))
# Shortest study-arm follow-up is 10; it limits the pooled 80th percentile.
tau <- min(quantile(rows$time, 0.8), min(tapply(rows$time, interaction(rows$study, rows$treatment), max)))
stopifnot(tau == 10)
result <- do.call(rbind, lapply(split(rows, rows$study), function(study) {
  arms <- lapply(0:1, function(arm) {
    d <- study[study$treatment == arm, ]
    stopifnot(max(d$time) >= tau)
    summary(survfit(Surv(time, event) ~ 1, data = d), rmean = tau)$table
  })
  data.frame(study = study$study[1], difference = unname(arms[[2]]["rmean"] - arms[[1]]["rmean"]),
             se = sqrt(unname(arms[[1]]["se(rmean)"]^2 + arms[[2]]["se(rmean)"]^2)))
}))
for (column in c("lower", "upper", "Q", "df", "p", "tau2", "I2")) result[[column]] <- NA_real_
usable <- result[result$se > 0, ]
for (method in c("FE", "DL")) {
  fit <- rma(yi = difference, sei = se, data = usable, method = method, test = "z")
  result <- rbind(result, data.frame(study = method, difference = as.numeric(coef(fit)), se = fit$se,
    lower = fit$ci.lb, upper = fit$ci.ub, Q = fit$QE, df = fit$k - 1,
    p = fit$QEp, tau2 = fit$tau2, I2 = fit$I2))
}
write.table(result, stdout(), sep = ",", row.names = FALSE, quote = FALSE)
