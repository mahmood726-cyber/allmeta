suppressPackageStartupMessages({ library(jsonlite); library(survival); library(survRM2) })
args <- commandArgs(FALSE); here <- dirname(sub("--file=", "", args[grep("--file=", args)])); out <- file.path(here, "out")
source(file.path(here, "common.R"))
P <- fromJSON(file.path(out, "page_registry_survival.json"), simplifyVector = FALSE)
D <- read.csv(file.path(out, "page_registry_ipd.csv"), stringsAsFactors = FALSE)
interp_median <- function(fit) {   # independent: linear interpolation inside the KM step where S crosses 0.5
  t <- c(0, fit$time); s <- c(1, fit$surv); i <- which(s <= 0.5 + 1e-12)[1]
  if (is.na(i)) return(NA_real_)
  if (s[i - 1] > 0.5 && s[i - 1] - s[i] > 1e-12) t[i - 1] + (s[i - 1] - 0.5) / (s[i - 1] - s[i]) * (t[i] - t[i - 1]) else t[i] }
for (cs in names(P)) {
  p <- P[[cs]]; d <- D[D$case == cs, ]; tau <- p$tau; rm <- c()
  for (a in p$arms) {
    x <- d[d$arm_id == a$arm_id, ]
    fit <- survfit(Surv(time, status) ~ 1, data = x)
    tb <- summary(fit, rmean = tau)$table
    add_claim(paste0("registry:", cs), paste(a$arm_id, "N reconstructed"), a$n, nrow(x), 0, "survival")
    add_claim(paste0("registry:", cs), paste(a$arm_id, "events"), a$events, sum(x$status), 0, "survival")
    add_claim(paste0("registry:", cs), paste(a$arm_id, "RMST at tau", tau), a$rmst, unname(tb["rmean"]), 1e-9, "survival survfit rmean=tau")
    rm[a$role] <- unname(tb["rmean"])
    med_r <- unname(tb["median"])
    if (!is.na(med_r) && !is.null(a$median_step)) add_claim(paste0("registry:", cs), paste(a$arm_id, "median (step, as survfit)"), a$median_step, med_r, 1e-9, "survival survfit median")
    if (!is.na(med_r) && !is.null(a$median_interp)) add_claim(paste0("registry:", cs), paste(a$arm_id, "median shown by page vs survfit median"), a$median_interp, med_r, 1e-9, "survival survfit median", "DEFINITION DIFFERS: page interpolates inside the step, survfit reports the first time S<=0.5")
    mi <- interp_median(fit)
    if (!is.na(mi) && !is.null(a$median_interp)) add_claim(paste0("registry:", cs), paste(a$arm_id, "median shown by page (interpolated)"), a$median_interp, mi, 1e-9, "independent R implementation, not a package", "linear interpolation inside the KM step")
    if (is.na(mi) != is.null(a$median_interp)) add_claim(paste0("registry:", cs), paste(a$arm_id, "median not reached agreement"), 0, 1, 0, "survival", "page and R disagree on whether the median is reached")
  }
  add_claim(paste0("registry:", cs), "RMST difference exp - comp", p$rmst_diff, unname(rm["experimental"] - rm["comparator"]), 1e-9, "survival survfit rmean=tau")
  # survRM2 where tau is within both arms' follow-up
  mx <- tapply(d$time, d$arm_id, max)
  if (tau <= min(mx)) {
    dd <- d; dd$arm <- as.integer(dd$role == "experimental")
    r2 <- rmst2(dd$time, dd$status, dd$arm, tau = tau)
    add_claim(paste0("registry:", cs), "RMST difference vs survRM2 rmst2", p$rmst_diff, unname(r2$unadjusted.result[1, 1]), 1e-9, "survRM2 rmst2")
  } else cat(sprintf("note [%s]: tau %.4g exceeds the last pseudo-IPD time (%.4g in one arm), so survRM2::rmst2 refuses; the survfit-based area (curve held flat to tau) is the comparison\n", cs, tau, min(mx)))
}
d <- write_claims(file.path(out, "claims_registry_survival.csv"))
