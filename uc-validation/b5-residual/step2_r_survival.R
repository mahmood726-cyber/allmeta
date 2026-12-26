# Step 2. Real R on the SAME pseudo-IPD the pages rebuilt, plus R's own reconstruction (IPDfromKM) of the same curves.
suppressPackageStartupMessages({ library(survival); library(survRM2); library(metafor); library(IPDfromKM); library(jsonlite) })
cat("R", R.version.string, "| survival", as.character(packageVersion("survival")), "| survRM2", as.character(packageVersion("survRM2")),
    "| metafor", as.character(packageVersion("metafor")), "| IPDfromKM", as.character(packageVersion("IPDfromKM")), "\n")
args <- commandArgs(FALSE); here <- dirname(sub("--file=", "", args[grep("--file=", args)]))
root <- normalizePath(file.path(here, "..", ".."))
out <- file.path(here, "out")
pageIPD <- read.csv(file.path(out, "page_reconstructed_ipd.csv"), stringsAsFactors = FALSE)
strat <- fromJSON(file.path(out, "page_ipdmeta_stratified_rmst.json"))
tau <- strat$tau
fx <- fromJSON(file.path(root, "km-reconstructor", "tests", "fixtures", "b5-two-arm.json"), simplifyVector = FALSE)$pairs
cat("tau used by the page (min over arms of the last observed time):", format(tau, digits = 15), "\n")

# independent Gehan-Wilcoxon (weight = number at risk), written from the definition (no R package gives this form)
gehan <- function(time, status, arm) {
  ut <- sort(unique(time[status == 1])); U <- 0; V <- 0
  for (t in ut) { r <- time >= t; n <- sum(r); n1 <- sum(r & arm == 1); n2 <- n - n1
    d <- sum(time == t & status == 1); d1 <- sum(time == t & status == 1 & arm == 1)
    if (n > 1) { U <- U + n * (d1 - d * n1 / n); V <- V + n^2 * d * n1 * n2 * (n - d) / (n^2 * (n - 1)) } }
  pchisq(U^2 / V, 1, lower.tail = FALSE) }

one <- function(d, tau, label) {
  d <- d[order(d$time), ]
  fit <- coxph(Surv(time, status) ~ arm, data = d, ties = "efron"); s <- summary(fit)
  sd <- survdiff(Surv(time, status) ~ arm, data = d)
  rm <- rmst2(d$time, d$status, d$arm, tau = tau)
  km1 <- survfit(Surv(time, status) ~ 1, data = d[d$arm == 1, ])
  list(label = label, n = nrow(d), events = sum(d$status),
       rmst_diff = unname(rm$unadjusted.result[1, 1]), rmst_diff_se = unname((rm$unadjusted.result[1, 3] - rm$unadjusted.result[1, 2]) / (2 * qnorm(.975))),
       rmst_arm1 = unname(rm$RMST.arm1$rmst[1]), rmst_arm1_se = unname(rm$RMST.arm1$rmst[2]),
       rmst_arm0 = unname(rm$RMST.arm0$rmst[1]), rmst_arm0_se = unname(rm$RMST.arm0$rmst[2]),
       cox_beta = unname(coef(fit)), cox_se = unname(sqrt(fit$var[1, 1])), cox_wald_p = unname(s$coefficients[1, 5]),
       logrank_chisq = sd$chisq, logrank_p = pchisq(sd$chisq, 1, lower.tail = FALSE), gehan_p = gehan(d$time, d$status, d$arm),
       median_arm1 = unname(summary(km1)$table["median"]))
}
res <- list()
for (id in unique(pageIPD$study)) {
  d <- pageIPD[pageIPD$study == id, c("time", "status", "arm")]
  res[[paste0("pageIPD_", id)]] <- one(d, tau, paste("R on the page's reconstructed IPD:", id))
  # R's own reconstruction of the same digitised curves
  p <- Filter(function(x) x$id == id, fx)[[1]]
  rec <- function(a, armv) {
    cv <- do.call(rbind, lapply(strsplit(strsplit(a$curve_txt, "\n")[[1]], ","), as.numeric))
    rk <- do.call(rbind, lapply(strsplit(strsplit(a$risk_txt, "\n")[[1]], ","), as.numeric))
    ip <- getIPD(preprocess(data.frame(cv[, 1], cv[, 2]), trisk = rk[, 1], nrisk = rk[, 2], maxy = a$maxy))$IPD
    data.frame(time = ip$time, status = ip$status, arm = armv) }
  dR <- rbind(rec(p$arm1, 0), rec(p$arm2, 1))
  res[[paste0("Rrecon_", id)]] <- one(dR, tau, paste("R IPDfromKM reconstruction:", id))
}
# pooling: REML, Wald CI (metafor default, test="z"), on the rows R built from the page's pseudo-IPD
rowsR <- do.call(rbind, lapply(unique(pageIPD$study), function(id) { r <- res[[paste0("pageIPD_", id)]]; data.frame(label = id, diff = r$rmst_diff, se = r$rmst_diff_se) }))
pool <- function(rows, method, ctl = list()) { m <- rma(rows$diff, sei = rows$se, method = method, control = ctl)
  list(method = method, mu = unname(m$beta[1]), se = m$se, ci_lb = m$ci.lb, ci_ub = m$ci.ub, tau2 = m$tau2, I2 = m$I2, p = m$pval) }
pooled <- lapply(c("REML", "DL", "PM", "FE"), function(mm) pool(rowsR, mm))
names(pooled) <- c("REML", "DL", "PM", "FE")
writeLines(toJSON(list(tau = tau, studies = res, rows = rowsR, pooled = pooled), auto_unbox = TRUE, digits = NA, pretty = TRUE), file.path(out, "r_survival.json"))
write.csv(rowsR, file.path(out, "rmst_rows_from_R.csv"), row.names = FALSE)
cat(sprintf("%-34s %9s %9s %9s %9s %10s %10s\n", "case", "rmstDiff", "se", "coxBeta", "coxSE", "logrank_p", "gehan_p"))
for (n in names(res)) { r <- res[[n]]; cat(sprintf("%-34s %9.5f %9.5f %9.5f %9.5f %10.6f %10.6f\n", n, r$rmst_diff, r$rmst_diff_se, r$cox_beta, r$cox_se, r$logrank_p, r$gehan_p)) }
str(pooled$REML)
