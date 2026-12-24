## Part 3 (i): optimiser starts and false convergence: mada::reitsma (ML, REML) and lme4::glmer vs direct maximisation, 6 datasets + 200 simulated
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
suppressPackageStartupMessages({library(parallel); library(lme4)})
source(file.path(BENCH, "scripts", "lik_tools.R"))
sets <- c(lapply(MADA_DATA, function(d) d[, c("TP", "FN", "FP", "TN")]), setNames(lapply(1:200, sim_dta), paste0("sim", 1:200)))
saveRDS(sets, file.path(BENCH, "results", "optima_datasets.rds"))
work <- function(nm) {
  .libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths())); suppressPackageStartupMessages({library(mada); library(lme4)})
  source("F:/claude-temp/dtabench/repo/_dtabench/scripts/lik_tools.R")
  d <- sets[[nm]]; out <- list()
  D <- rs_data(d)
  for (meth in c("ml", "reml")) {
    f <- tryCatch(suppressWarnings(mada::reitsma(d, method = meth)), error = function(e) NULL)
    if (is.null(f)) { out[[meth]] <- data.frame(set = nm, model = paste0("reitsma_", meth), pkg_ok = FALSE); next }
    th_pkg <- c(log(sqrt(diag(f$Psi))), atanh(f$Psi[1, 2] / sqrt(prod(diag(f$Psi)))))
    mine_at_pkg <- -reit_nll(th_pkg, D, reml = (meth == "reml"))
    dr <- reit_direct(D, reml = (meth == "reml"), nstart = 20, seed = 7)
    out[[meth]] <- data.frame(set = nm, model = paste0("reitsma_", meth), pkg_ok = TRUE, k = nrow(d), pkg_logLik = as.numeric(f$logLik), converged = isTRUE(f$converged),
      my_ll_at_pkg_par = mine_at_pkg, offset = as.numeric(f$logLik) - mine_at_pkg, direct_best_ll = dr$ll, gap = dr$ll - mine_at_pkg,
      pkg_s1 = sqrt(f$Psi[1, 1]), pkg_s2 = sqrt(f$Psi[2, 2]), dir_s1 = dr$s[1], dir_s2 = dr$s[2], pkg_rho = f$Psi[1, 2] / sqrt(prod(diag(f$Psi))), dir_rho = dr$rho,
      pkg_mu1 = coef(f)[1], dir_mu1 = dr$mu[1], pkg_mu2 = coef(f)[2], dir_mu2 = dr$mu[2], nmsg = 0)
  }
  g <- glmer_fit(d)
  if (is.null(g$fit)) out$glmer <- data.frame(set = nm, model = "glmer", pkg_ok = FALSE, msgs = paste(g$msgs, collapse = " | "))
  else {
    pr <- glmer_par(g$fit); n1 <- d$TP + d$FN; n2 <- d$FP + d$TN
    mine <- laplace_ll(pr, d$TP, n1, d$TN, n2); ld <- laplace_direct(d, 20, 7)
    out$glmer <- data.frame(set = nm, model = "glmer", pkg_ok = TRUE, k = nrow(d), pkg_logLik = as.numeric(logLik(g$fit)), converged = (length(g$msgs) == 0), my_ll_at_pkg_par = mine, offset = as.numeric(logLik(g$fit)) - mine,
      direct_best_ll = ld$ll, gap = ld$ll - as.numeric(logLik(g$fit)), pkg_s1 = exp(pr[3]), pkg_s2 = exp(pr[4]), dir_s1 = exp(ld$par[3]), dir_s2 = exp(ld$par[4]), pkg_rho = tanh(pr[5]), dir_rho = tanh(ld$par[5]),
      pkg_mu1 = pr[1], dir_mu1 = ld$par[1], pkg_mu2 = pr[2], dir_mu2 = ld$par[2], nmsg = length(g$msgs), msgs = paste(substr(g$msgs, 1, 80), collapse = " | "))
  }
  do.call(rbind, lapply(out, function(x) { for (c in c("msgs")) if (!c %in% names(x)) x[[c]] <- ""; x }))
}
cl <- makeCluster(NCORES); clusterExport(cl, c("sets", "work", "BENCH")); 
res <- parLapplyLB(cl, names(sets), function(nm) tryCatch(work(nm), error = function(e) data.frame(set = nm, model = "ERROR", pkg_ok = FALSE, msgs = conditionMessage(e))))
stopCluster(cl)
cols <- unique(unlist(lapply(res, names))); res <- do.call(rbind, lapply(res, function(x) { for (c in setdiff(cols, names(x))) x[[c]] <- NA; x[, cols] }))
write.csv(res, file.path(BENCH, "results", "optima_results.csv"), row.names = FALSE)
cat("rows", nrow(res), "\n"); print(table(res$model, res$pkg_ok))
r <- res[res$pkg_ok %in% TRUE, ]
for (m in unique(r$model)) { x <- r[r$model == m, ]; cat("\n==", m, "n=", nrow(x), "offset range:", range(x$offset, na.rm = TRUE), "\n  gap>1e-4:", sum(x$gap > 1e-4, na.rm = TRUE), " gap>1e-2:", sum(x$gap > 1e-2, na.rm = TRUE), " max gap:", max(x$gap, na.rm = TRUE), "\n  of gap>1e-4 flagged converged:", sum(x$gap > 1e-4 & x$converged, na.rm = TRUE), "\n") }
cat("DONE\n")
