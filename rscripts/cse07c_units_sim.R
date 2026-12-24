# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists("/host/rh/load_cs.R")) { source("/host/cse/sandwich/bread.R"); source("/host/rh/load_cs.R"); WEBR <- TRUE
} else { suppressPackageStartupMessages({library(clubSandwich); library(nlme)}); WEBR <- FALSE }
options(width=200, digits=7)
sg <- function(x, d=6) format(signif(as.numeric(x), d))
if (!WEBR) { cat("R", as.character(getRversion()), "clubSandwich", as.character(packageVersion("clubSandwich")), "\n") }
# reference: clubSandwich with matrix_power cut-off lowered from 1e-12 to 1e-300
mp_patched <- function(x, p, symmetric = TRUE, tol = -300) { eig <- eigen(x, symmetric = symmetric); val_p <- with(eig, ifelse(values > 10^tol, values^p, 0)); with(eig, vectors %*% (val_p * t(vectors))) }
with_patch <- function(expr) { ns <- if ("clubSandwich" %in% loadedNamespaces()) asNamespace("clubSandwich") else globalenv()
  old <- get("matrix_power", ns); if (!identical(ns, globalenv())) unlockBinding("matrix_power", ns); assign("matrix_power", mp_patched, ns)
  on.exit(assign("matrix_power", old, ns)); force(expr) }
ct <- function(...) { r <- tryCatch(as.data.frame(coef_test(..., test = "Satterthwaite")), error = function(e) { cat("  ERROR (coef_test Satterthwaite):", conditionMessage(e), "\n"); NULL })
  if (!is.null(r)) r$p_saddle <- tryCatch(coef_test(..., test = "saddlepoint")$p_saddle, error = function(e) NA_real_)
  r }
suppressPackageStartupMessages(library(metafor))
cat("\n##### cse07b: size of the CR2 + Satterthwaite t-test for a binary cluster-level moderator (null true, nominal 5%); lean version of cse07 #####\n")
PART <- "C"; REPS_UNI <- 0; REPS_MV <- 0; REPS_SC <- 200  # part C only (the full scripts hit the 30-minute limit before part C)
cat("part", PART, "| replicates: rma.uni", REPS_UNI, " rma.mv", REPS_MV, " rescaled", REPS_SC, "\n")
gen <- function(J, n_trt, nj = 3, tau2 = 0.05, om2 = 0.02) { study <- rep(seq_len(J), each = nj); x <- as.numeric(study <= n_trt); vi <- runif(J * nj, 0.02, 0.10)
  yi <- 0.2 + rnorm(J, sd = sqrt(tau2))[study] + rnorm(J * nj, sd = sqrt(om2)) + rnorm(J * nj, sd = sqrt(vi)); data.frame(study = study, es = seq_len(J * nj), x = x, yi = yi, vi = vi) }
conds <- list(c(5, 2), c(5, 1), c(10, 5), c(10, 2), c(10, 1), c(20, 10), c(20, 2), c(20, 1)); t0 <- Sys.time()
if (PART %in% c("ALL", "A")) { cat("\n== A. rma.uni (REML, default weights) + CR2 Satterthwaite (cluster = study); CR0 with z for comparison\n"); resA <- NULL
  for (cd in conds) { set.seed(7000 + 10 * cd[1] + cd[2]); rej <- 0; rej0 <- 0; dfs <- numeric(0); ok <- 0
    for (r in seq_len(REPS_UNI)) { dd <- gen(cd[1], cd[2]); f <- tryCatch(suppressWarnings(rma(yi, vi, mods = ~ x, data = dd)), error = function(e) NULL); if (is.null(f)) next
      a <- tryCatch(as.data.frame(coef_test(f, vcov = "CR2", cluster = dd$study))[2, ], error = function(e) NULL); if (is.null(a) || !is.finite(a$p_Satt)) next
      ok <- ok + 1; dfs <- c(dfs, a$df_Satt); rej <- rej + (a$p_Satt < 0.05); rej0 <- rej0 + (abs(coef(f)[2] / sqrt(vcovCR(f, cluster = dd$study, type = "CR0")[2, 2])) > qnorm(0.975)) }
    resA <- rbind(resA, data.frame(J = cd[1], treated_clusters = cd[2], valid = ok, mean_df = signif(mean(dfs), 4), min_df = signif(min(dfs), 4), reject_CR2_Satt = signif(rej / ok, 3), reject_CR0_z = signif(rej0 / ok, 3), MC_SE = signif(sqrt(0.05 * 0.95 / ok), 2))) }
  print(resA, row.names = FALSE); cat("elapsed", format(Sys.time() - t0), "\n") }
if (PART %in% c("ALL", "B")) { cat("\n== B. rma.mv (random = ~ 1 | study/es) + CR2 Satterthwaite, default cluster\n"); resB <- NULL
  for (cd in conds) { set.seed(8000 + 10 * cd[1] + cd[2]); rej <- 0; ok <- 0; dfs <- numeric(0)
    for (r in seq_len(REPS_MV)) { dd <- gen(cd[1], cd[2]); f <- tryCatch(suppressWarnings(rma.mv(yi, vi, mods = ~ x, random = ~ 1 | study/es, data = dd)), error = function(e) NULL); if (is.null(f)) next
      a <- tryCatch(as.data.frame(coef_test(f, vcov = "CR2"))[2, ], error = function(e) NULL); if (is.null(a) || !is.finite(a$p_Satt)) next; ok <- ok + 1; dfs <- c(dfs, a$df_Satt); rej <- rej + (a$p_Satt < 0.05) }
    resB <- rbind(resB, data.frame(J = cd[1], treated_clusters = cd[2], valid = ok, mean_df = signif(mean(dfs), 4), min_df = signif(min(dfs), 4), reject_CR2_Satt = signif(rej / ok, 3), MC_SE = signif(sqrt(0.05 * 0.95 / ok), 2))) }
  print(resB, row.names = FALSE); cat("elapsed", format(Sys.time() - t0), "\n") }
if (PART %in% c("ALL", "C")) { cat("\n== C. the same rma.mv data sets entered in smaller units (yi x s, vi x s^2; variance components fixed at s^2 x the scale-1 REML estimates, so the model is the same model)\n")
  cat("   the test is the same test at every s: any change in the rejection rate is the unit fault. 'SE0' = CR2 SE exactly 0 / df NaN (counted as a rejection in the last column, since t is infinite)\n"); resC <- NULL
  for (cd in list(c(10, 5), c(20, 10))) { set.seed(9000 + 10 * cd[1] + cd[2]); sc <- c(1, 1e-2, 5e-3, 4e-3, 3e-3, 2e-3); rej <- setNames(rep(0, length(sc)), sc); zero <- rej; ratio <- lapply(sc, function(z) numeric(0)); ok <- 0
    for (r in seq_len(if (cd[1] == 10) REPS_SC else ceiling(REPS_SC / 2))) { dd <- gen(cd[1], cd[2]); f <- tryCatch(suppressWarnings(rma.mv(yi, vi, mods = ~ x, random = ~ 1 | study/es, data = dd)), error = function(e) NULL); if (is.null(f)) next
      a1 <- tryCatch(as.data.frame(coef_test(f, vcov = "CR2"))[2, ], error = function(e) NULL); if (is.null(a1) || !is.finite(a1$p_Satt)) next; ok <- ok + 1
      for (i in seq_along(sc)) { s <- sc[i]; if (s == 1) a <- a1 else { dd$ys <- dd$yi * s; dd$vs <- dd$vi * s^2; fs <- suppressWarnings(rma.mv(ys, vs, mods = ~ x, random = ~ 1 | study/es, data = dd, sigma2 = f$sigma2 * s^2)); a <- as.data.frame(coef_test(fs, vcov = "CR2"))[2, ] }
        ratio[[i]] <- c(ratio[[i]], (a$SE / s) / a1$SE); if (!is.finite(a$p_Satt)) zero[i] <- zero[i] + 1 else rej[i] <- rej[i] + (a$p_Satt < 0.05) } }
    resC <- rbind(resC, data.frame(J = cd[1], treated_clusters = cd[2], outcome_scale = sc, data_sets = ok, SE0 = as.numeric(zero), reject_among_finite = signif(as.numeric(rej) / pmax(ok - as.numeric(zero), 1), 3), reject_incl_SE0 = signif(as.numeric(rej + zero) / ok, 3),
                                 median_SE_ratio_to_scale1 = signif(sapply(ratio, median), 4), min_SE_ratio = signif(sapply(ratio, min), 4))) }
  print(resC, row.names = FALSE); cat("elapsed", format(Sys.time() - t0), "\n") }
