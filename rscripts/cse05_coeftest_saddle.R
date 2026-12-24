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
cat("\n##### cse05: coef_test / conf_int / linear_contrast; saddlepoint p-values #####\n")
sp0 <- if (WEBR) saddlepoint_pval else getFromNamespace("saddlepoint_pval", "clubSandwich")
sp <- function(t, Q) tryCatch(sp0(t, Q), error = function(e) c(s = NA_real_, p_val = NA_real_))
cat("saddlepoint_pval(1, diag(3)) -> "); print(tryCatch(sp0(1, diag(3)), error = function(e) paste("ERROR:", conditionMessage(e))))
cat("saddlepoint_pval(-1, diag(c(5,3,1))) -> "); print(tryCatch(sp0(-1, diag(c(5, 3, 1))), error = function(e) paste("ERROR:", conditionMessage(e))))
cat("\n== A. saddlepoint_pval(t, Q) against the exact t distribution when all eigenvalues of Q are equal (k = 3 and k = 12): two-sided p\n")
for (k in c(3, 12)) { Q <- diag(k); tt <- c(1e-9, 1e-6, 1e-3, 0.1, 0.5, 0.9, 0.99, 0.999, 1, 1.001, 1.01, 1.1, 2, 3, 5, 10, 30, 100)
  ps <- sapply(tt, function(t) tryCatch(sp(t, Q)[["p_val"]], error = function(e) NA)); ss <- sapply(tt, function(t) tryCatch(sp(t, Q)[["s"]], error = function(e) NA)); ex <- 2 * pt(-abs(tt), k)
  print(data.frame(k = k, t = tt, saddlepoint_s = signif(ss, 4), p_saddle = signif(ps, 6), p_exact = signif(ex, 6), ratio = signif(ps / ex, 5)), row.names = FALSE) }

cat("\n== B. behaviour near |t| = 1 (the code switches formula when |s| <= 0.01): fine grid, unequal eigenvalues (5, 3, 1, 0.5, 0.2, 0.1); Monte-Carlo reference (4e6 draws, MC SE ~ 0.00024)\n")
lam <- c(5, 3, 1, 0.5, 0.2, 0.1); Q <- diag(lam); set.seed(501); M <- 4e6
z0 <- rnorm(M)^2; D <- as.numeric(matrix(rnorm(M * length(lam))^2, M) %*% lam) / sum(lam); ratio <- z0 / D; rm(z0, D)
tt <- c(0.5, 0.9, 0.95, 0.97, 0.98, 0.985, 0.99, 0.995, 1, 1.005, 1.01, 1.015, 1.02, 1.03, 1.05, 1.1, 2, 4)
res <- t(sapply(tt, function(t) { r <- sp(t, Q); c(t = t, s = r[["s"]], p_saddle = r[["p_val"]], p_MC = mean(ratio > t^2)) })); res <- as.data.frame(res); res$p_Satt <- 2 * pt(-abs(res$t), sum(lam)^2 / sum(lam^2)); res$diff_saddle_MC <- res$p_saddle - res$p_MC
print(signif(res, 6), row.names = FALSE)
cat("p_saddle should decrease monotonically in |t|; successive differences on the fine grid 0.97..1.03:\n"); g <- seq(0.97, 1.03, by = 0.0025); pg <- sapply(g, function(t) sp(t, Q)[["p_val"]]); sgr <- sapply(g, function(t) sp(t, Q)[["s"]])
print(data.frame(t = g, s = signif(sgr, 4), p_saddle = signif(pg, 7), step = c(NA, signif(diff(pg), 3))), row.names = FALSE)
cat("number of grid steps where p increases with |t|:", sum(diff(pg) > 0, na.rm = TRUE), "of", length(pg) - 1, "\n")

cat("\n== C. through coef_test: small design, t moved through 1 with null_constants; and the same for one-sided alternatives\n")
set.seed(502); J <- 8; nj <- c(2, 2, 3, 3, 4, 6, 9, 12); cl <- factor(rep(seq_len(J), nj)); N <- length(cl); trt <- as.numeric(as.integer(cl) %in% c(1, 2, 8)); x <- rnorm(N); y <- 0.5 * trt + rnorm(J)[cl] + rnorm(N)
d <- data.frame(y, trt, x, cl); f <- lm(y ~ trt + x, d); V <- vcovCR(f, cluster = d$cl, type = "CR2"); b <- coef(f)[2]; se <- sqrt(diag(V))[2]
for (tg in c(0.5, 0.98, 0.9825, 0.985, 0.995, 1, 1.005, 1.02, 2.5)) tryCatch({ r <- as.data.frame(coef_test(f, vcov = V, coefs = "trt", null_constants = b - tg * se, test = c("Satterthwaite", "saddlepoint")))
  rg <- as.data.frame(coef_test(f, vcov = V, coefs = "trt", null_constants = b - tg * se, test = c("Satterthwaite", "saddlepoint"), alternative = "greater")); rl <- as.data.frame(coef_test(f, vcov = V, coefs = "trt", null_constants = b - tg * se, test = c("Satterthwaite", "saddlepoint"), alternative = "less"))
  cat(sprintf("t=%.3f df_Satt %s | two-sided p_Satt %s p_saddle %s | greater: p_Satt %s p_saddle %s | less: p_Satt %s p_saddle %s | greater+less (saddle) %s\n", r$tstat, sg(r$df_Satt, 4), sg(r$p_Satt, 5), sg(r$p_saddle, 5), sg(rg$p_Satt, 5), sg(rg$p_saddle, 5), sg(rl$p_Satt, 5), sg(rl$p_saddle, 5), sg(rg$p_saddle + rl$p_saddle, 6))) }, error = function(e) cat(sprintf("t=%.3f: coef_test(test = 'saddlepoint') ERROR: %s\n", tg, conditionMessage(e))))
cat("Monte-Carlo size check of this design under the working model (i.i.d. errors), 20000 replicates, nominal 5%: rejection rates for trt\n")
set.seed(503); R <- 20000; X <- model.matrix(f); XtXi <- solve(crossprod(X)); H <- X %*% XtXi %*% t(X)
adj <- attr(V, "adjustments"); idx <- split(seq_len(N), d$cl); r0 <- as.data.frame(coef_test(f, vcov = V, coefs = "trt", test = c("Satterthwaite", "saddlepoint"))); dfS <- r0$df_Satt
GH <- (if (WEBR) get_GH else getFromNamespace("get_GH", "clubSandwich"))(f, V); P <- (if (WEBR) get_P_array else getFromNamespace("get_P_array", "clubSandwich"))(GH)[, , 2]
rej <- c(z = 0, Satt = 0, saddle = 0, naive = 0)
for (i in seq_len(R)) { e <- rnorm(N); res <- e - H %*% e; bb <- (XtXi %*% crossprod(X, e))[2]
  meat <- Reduce(`+`, lapply(seq_len(J), function(j) { v <- crossprod(X[idx[[j]], , drop = FALSE], adj[[j]] %*% res[idx[[j]]]); tcrossprod(v) })); vv <- (XtXi %*% meat %*% XtXi)[2, 2]; t <- bb / sqrt(vv)
  rej["z"] <- rej["z"] + (abs(t) > qnorm(0.975)); rej["Satt"] <- rej["Satt"] + (abs(t) > qt(0.975, dfS)); rej["naive"] <- rej["naive"] + (abs(t) > qt(0.975, J - 1)); rej["saddle"] <- rej["saddle"] + (sp(t, P)[["p_val"]] < 0.05) }
cat("df_Satt =", sg(dfS, 4), "| rejection rates:", paste(names(rej), signif(rej / R, 4), collapse = "  "), " (MC SE ~ 0.0015)\n")

cat("\n== D. coef_test(test = 'saddlepoint') when the t statistic is not finite (CR2 SE = 0 from the cut-off fault) or exactly 0\n")
set.seed(105); Jb <- 14; nb <- 5; clb <- factor(rep(seq_len(Jb), each = nb)); trtb <- as.numeric(as.integer(clb) %% 2 == 0); n <- round(50000 * runif(Jb * nb, 0.5, 1.5)); ev <- rbinom(Jb * nb, n, plogis(qlogis(0.01) + 0.2 * trtb + rnorm(Jb, sd = 0.3)[clb]))
fb <- glm(cbind(ev, n - ev) ~ trtb, family = binomial)
for (tst in c("Satterthwaite", "saddlepoint")) { r <- tryCatch(as.data.frame(coef_test(fb, vcov = "CR2", cluster = clb, test = tst)), error = function(e) paste("ERROR:", conditionMessage(e))); cat(tst, ": "); if (is.character(r)) cat(r, "\n") else print(r) }
r <- as.data.frame(coef_test(f, vcov = V, coefs = "trt", null_constants = b, test = c("Satterthwaite", "saddlepoint"))); cat("null_constants equal to the estimate (t = 0): p_Satt", r$p_Satt, "p_saddle", r$p_saddle, "saddlepoint", r$saddlepoint, "\n")

cat("\n== E. conf_int: level given as a vector; level edge values\n")
for (lv in list(c(0.9, 0.95), 0.95, 1, 0)) { r <- tryCatch(as.data.frame(conf_int(f, vcov = V, level = lv)), error = function(e) paste("ERROR:", conditionMessage(e))); cat("level =", deparse(lv), ": "); if (is.character(r)) cat(r, "\n") else { cat("\n"); print(r) } }

cat("\n== F. aliased (NA) coefficients: coefs given by name / index / logical; SEs must match a refit without the aliased column\n")
d$dup <- 2 * d$trt; d$x2 <- rnorm(N); fa <- lm(y ~ trt + dup + x + x2, d); fr <- lm(y ~ trt + x + x2, d); print(coef(fa))
ref <- as.data.frame(coef_test(fr, vcov = "CR2", cluster = d$cl)); cat("reference (refit):\n"); print(ref[, c("Coef", "beta", "SE", "df_Satt")], row.names = FALSE)
show <- function(lbl, expr) { r <- tryCatch(as.data.frame(expr), error = function(e) paste("ERROR:", conditionMessage(e))); cat(lbl, ": "); if (is.character(r)) cat(r, "\n") else { cat("\n"); print(r[, intersect(c("Coef", "beta", "Est", "SE", "df_Satt", "df", "CI_L", "CI_U", "p_val"), names(r))], row.names = FALSE) } }
show("coef_test all", coef_test(fa, vcov = "CR2", cluster = d$cl))
show("coef_test coefs = c('x','x2')", coef_test(fa, vcov = "CR2", cluster = d$cl, coefs = c("x", "x2")))
show("coef_test coefs = 4:5 (x, x2 by position in coef())", coef_test(fa, vcov = "CR2", cluster = d$cl, coefs = 4:5))
show("coef_test coefs = c(F,F,F,T,T)", coef_test(fa, vcov = "CR2", cluster = d$cl, coefs = c(FALSE, FALSE, FALSE, TRUE, TRUE)))
show("coef_test coefs = 'dup' (aliased only)", coef_test(fa, vcov = "CR2", cluster = d$cl, coefs = "dup"))
show("coef_test coefs = c('dup','x2'), null_constants = c(0, 0.1)", coef_test(fa, vcov = "CR2", cluster = d$cl, coefs = c("dup", "x2"), null_constants = c(0, 0.1)))
show("conf_int coefs = c('dup','x2')", conf_int(fa, vcov = "CR2", cluster = d$cl, coefs = c("dup", "x2")))
show("conf_int coefs = 3:5", conf_int(fa, vcov = "CR2", cluster = d$cl, coefs = 3:5))

cat("\n== G. linear_contrast: vector, matrix, list, constrain_*; aliased coefficients; p-value adjustment\n")
show("vector contrast c(0,1,0,-1) on refit (trt - x2... 4 coefs)", linear_contrast(fr, vcov = "CR2", cluster = d$cl, contrasts = c(0, 1, -1, 0), p_values = TRUE))
show("same on the aliased fit: vector of length 4 (non-NA coefficients)", linear_contrast(fa, vcov = "CR2", cluster = d$cl, contrasts = c(0, 1, -1, 0), p_values = TRUE))
show("aliased fit: vector of length 5 (all coefficients)", linear_contrast(fa, vcov = "CR2", cluster = d$cl, contrasts = c(0, 1, 0, -1, 0), p_values = TRUE))
show("list of constrain_zero + constrain_equal on aliased fit", linear_contrast(fa, vcov = "CR2", cluster = d$cl, contrasts = list(z = constrain_zero(c("x", "x2")), e = constrain_equal(c("trt", "x"))), p_values = TRUE))
show("... with holm", linear_contrast(fa, vcov = "CR2", cluster = d$cl, contrasts = list(z = constrain_zero(c("x", "x2")), e = constrain_equal(c("trt", "x"))), p_values = TRUE, adjustment_method = "holm"))
show("reference (refit), same contrasts with holm", linear_contrast(fr, vcov = "CR2", cluster = d$cl, contrasts = list(z = constrain_zero(c("x", "x2")), e = constrain_equal(c("trt", "x"))), p_values = TRUE, adjustment_method = "holm"))
show("constrain_pairwise on refit, bonferroni", linear_contrast(fr, vcov = "CR2", cluster = d$cl, contrasts = constrain_pairwise(c("trt", "x", "x2")), p_values = TRUE, adjustment_method = "bonferroni"))
show("contrast = c(0,0,0,0) (all zero)", linear_contrast(fr, vcov = "CR2", cluster = d$cl, contrasts = c(0, 0, 0, 0), p_values = TRUE))
show("level = c(0.9, 0.95)", linear_contrast(fr, vcov = "CR2", cluster = d$cl, contrasts = c(0, 1, -1, 0), level = c(0.9, 0.95)))
cat("linear_contrast df vs Wald_test HTZ df for the same single contrast (should agree):", sg(as.data.frame(linear_contrast(fr, vcov = "CR2", cluster = d$cl, contrasts = c(0, 1, -1, 0)))$df), sg(as.data.frame(Wald_test(fr, constraints = matrix(c(0, 1, -1, 0), 1), vcov = "CR2", cluster = d$cl))$df_denom), "\n")
