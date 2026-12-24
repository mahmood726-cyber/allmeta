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
cat("\n##### cse07: size of the CR2 + Satterthwaite t-test for a binary cluster-level moderator in rma.uni / rma.mv (null true, nominal 5%) #####\n")
REPS_UNI <- 1000; REPS_MV <- 300; PARTS <- c("A", "B", "C"); CONDS <- 1:8; SEED_OFFSET <- 0; cat("replicates: rma.uni", REPS_UNI, " rma.mv", REPS_MV, "\n")
gen <- function(J, n_trt, nj = 3, tau2 = 0.05, om2 = 0.02) { study <- rep(seq_len(J), each = nj); x <- as.numeric(study <= n_trt); vi <- runif(J * nj, 0.02, 0.10)
  yi <- 0.2 + rnorm(J, sd = sqrt(tau2))[study] + rnorm(J * nj, sd = sqrt(om2)) + rnorm(J * nj, sd = sqrt(vi)); data.frame(study = study, es = seq_len(J * nj), x = x, yi = yi, vi = vi) }
conds <- list(c(5, 2), c(5, 1), c(10, 5), c(10, 2), c(10, 1), c(20, 10), c(20, 2), c(20, 1))[CONDS]
t0 <- Sys.time()
cat("\n== A. rma.uni (REML, default weights) + vcovCR(cluster = study, type = 'CR2'), Satterthwaite; also CR0 with z, CR1 with t(J-1), CR3 with t(J-1)\n")
resA <- NULL
if ("A" %in% PARTS) { for (cd in conds) { set.seed(7000 + 10 * cd[1] + cd[2] + SEED_OFFSET); rej <- c(CR2_Satt = 0, CR2_saddle = 0, CR0_z = 0, CR1_t = 0, CR3_t = 0); dfs <- numeric(0); ok <- 0
  for (r in seq_len(REPS_UNI)) { dd <- gen(cd[1], cd[2]); f <- tryCatch(suppressWarnings(rma(yi, vi, mods = ~ x, data = dd)), error = function(e) NULL); if (is.null(f)) next
    a <- tryCatch(as.data.frame(coef_test(f, vcov = "CR2", cluster = dd$study, test = c("Satterthwaite", "saddlepoint")))[2, ], error = function(e) NULL); if (is.null(a) || !is.finite(a$p_Satt)) next
    ok <- ok + 1; dfs <- c(dfs, a$df_Satt); rej["CR2_Satt"] <- rej["CR2_Satt"] + (a$p_Satt < 0.05); rej["CR2_saddle"] <- rej["CR2_saddle"] + isTRUE(a$p_saddle < 0.05)
    b0 <- coef(f)[2] / sqrt(vcovCR(f, cluster = dd$study, type = "CR0")[2, 2]); b1 <- coef(f)[2] / sqrt(vcovCR(f, cluster = dd$study, type = "CR1")[2, 2]); b3 <- tryCatch(coef(f)[2] / sqrt(vcovCR(f, cluster = dd$study, type = "CR3")[2, 2]), error = function(e) NA)
    rej["CR0_z"] <- rej["CR0_z"] + (abs(b0) > qnorm(0.975)); rej["CR1_t"] <- rej["CR1_t"] + (abs(b1) > qt(0.975, cd[1] - 1)); rej["CR3_t"] <- rej["CR3_t"] + isTRUE(abs(b3) > qt(0.975, cd[1] - 1)) }
  resA <- rbind(resA, data.frame(J = cd[1], treated_clusters = cd[2], valid = ok, mean_df = signif(mean(dfs), 4), min_df = signif(min(dfs), 4), t(signif(rej / ok, 3)), MC_SE = signif(sqrt(0.05 * 0.95 / ok), 2))) }
print(resA, row.names = FALSE); cat("elapsed", format(Sys.time() - t0), "\n") }

cat("\n== B. rma.mv (random = ~ 1 | study/es) + CR2 Satterthwaite, default cluster; same data generator\n")
runB <- function(cd, s = 1, reps = REPS_MV) { set.seed(8000 + 10 * cd[1] + cd[2] + SEED_OFFSET); rej <- 0; rej0 <- 0; ok <- 0; dfs <- numeric(0); zero <- 0; ratio <- numeric(0)
  for (r in seq_len(reps)) { dd <- gen(cd[1], cd[2]); dd$ys <- dd$yi * s; dd$vs <- dd$vi * s^2
    f <- tryCatch(suppressWarnings(rma.mv(ys, vs, mods = ~ x, random = ~ 1 | study/es, data = dd)), error = function(e) NULL); if (is.null(f)) next
    a <- tryCatch(as.data.frame(coef_test(f, vcov = "CR2"))[2, ], error = function(e) NULL); if (is.null(a)) next
    se0 <- sqrt(vcovCR(f, type = "CR0")[2, 2]); ratio <- c(ratio, a$SE / se0)
    if (!is.finite(a$p_Satt)) { zero <- zero + 1; next }
    ok <- ok + 1; dfs <- c(dfs, a$df_Satt); rej <- rej + (a$p_Satt < 0.05) }
  data.frame(J = cd[1], treated_clusters = cd[2], outcome_scale = s, fits = length(ratio), SE0_or_NaN = zero, valid = ok, mean_df = signif(mean(dfs), 4), reject_CR2_Satt = signif(rej / ok, 3), reject_counting_SE0_as_reject = signif((rej + zero) / (ok + zero), 3),
             median_CR2_over_CR0_SE = signif(median(ratio), 4), MC_SE = signif(sqrt(0.05 * 0.95 / max(ok, 1)), 2)) }
if ("B" %in% PARTS) { resB <- do.call(rbind, lapply(conds, runB)); print(resB, row.names = FALSE); cat("elapsed", format(Sys.time() - t0), "\n") }

cat("\n== C. the same rma.mv simulation with the outcome entered in smaller units (yi x s, vi x s^2): the test is the same test, so the rejection rate should not move\n")
scalesC <- list(c(10, 5, 1e-2), c(10, 5, 5e-3), c(10, 5, 4e-3), c(10, 5, 3e-3), c(10, 5, 2e-3), c(10, 5, 1e-3), c(20, 10, 4e-3), c(20, 10, 3e-3))[CONDS]
if ("C" %in% PARTS) { resC <- do.call(rbind, lapply(scalesC, function(z) runB(z[1:2], z[3]))); print(resC, row.names = FALSE); cat("elapsed", format(Sys.time() - t0), "\n") }
