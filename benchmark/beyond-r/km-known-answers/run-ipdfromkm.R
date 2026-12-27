# Same measures as run.mjs, with IPDfromKM itself, on the first 100 replicates of each scenario (cases.json).
# Run on pc2:  Rscript run-ipdfromkm.R   (needs IPDfromKM, survival, jsonlite). Writes ipdfromkm-summary.csv.
suppressPackageStartupMessages({ library(IPDfromKM); library(survival); library(jsonlite) })
cases <- fromJSON("cases.json", simplifyVector = FALSE); grid <- unlist(cases$grid)
kmfun <- function(ipd) { f <- survfit(Surv(time, status) ~ 1, data = ipd); function(t) summary(f, times = t, extend = TRUE)$surv }
med <- function(ipd) unname(summary(survfit(Surv(time, status) ~ 1, data = ipd))$table["median"])
rows <- list()
for (id in names(cases$cases)) {
  acc <- list(rmse = c(), mae = c(), maxae = c(), lhr = c(), med = c(), ev = c()); fail <- 0
  for (cs in cases$cases[[id]]) {
    ok <- TRUE; ipds <- list()
    for (a in 1:2) {
      pts <- do.call(rbind, lapply(cs$pts[[a]], function(p) c(time = p$t, surv = p$s)))
      rk <- do.call(rbind, lapply(cs$risk[[a]], function(p) c(t = p$t, n = p$n)))
      res <- try({
        prep <- if (nrow(rk) > 1) preprocess(dat = pts, trisk = rk[, "t"], nrisk = rk[, "n"], maxy = 1) else preprocess(dat = pts, totalpts = rk[1, "n"], maxy = 1)
        getIPD(prep, armID = a - 1, tot.events = if (is.null(cs$tot)) NULL else cs$tot[[a]])$IPD
      }, silent = TRUE)
      if (inherits(res, "try-error") || nrow(res) == 0) { ok <- FALSE; break }
      ipds[[a]] <- res
    }
    if (!ok) { fail <- fail + 1; next }
    for (a in 1:2) {
      f <- kmfun(ipds[[a]]); d <- f(grid) - unlist(cs$truth$km[[a]])
      acc$rmse <- c(acc$rmse, sqrt(mean(d^2))); acc$mae <- c(acc$mae, mean(abs(d))); acc$maxae <- c(acc$maxae, max(abs(d)))
      acc$ev <- c(acc$ev, sum(ipds[[a]]$status) - cs$truth$events[[a]])
      m <- med(ipds[[a]]); tm <- cs$truth$median[[a]]; if (is.finite(m) && is.numeric(tm) && is.finite(tm)) acc$med <- c(acc$med, abs(m - tm))
    }
    both <- rbind(cbind(ipds[[1]], x = 0), cbind(ipds[[2]], x = 1))
    b <- coef(coxph(Surv(time, status) ~ x, data = both, ties = "efron"))
    acc$lhr <- c(acc$lhr, b - cs$truth$logHR)
  }
  rows[[id]] <- data.frame(scenario = id, reps = length(cases$cases[[id]]), failures = fail, survRMSE = mean(acc$rmse), survMAE = mean(acc$mae),
    survMaxAE = mean(acc$maxae), logHR_bias = mean(acc$lhr), logHR_meanabs = mean(abs(acc$lhr)), median_meanabs = if (length(acc$med)) mean(acc$med) else NA,
    events_signed = mean(acc$ev), events_abs = mean(abs(acc$ev)))
}
out <- do.call(rbind, rows); write.csv(out, "ipdfromkm-summary.csv", row.names = FALSE); print(out)
