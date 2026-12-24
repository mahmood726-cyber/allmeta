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
cat("\n##### cse10: mlm with weights / zero weights / NA; HC equivalences; CR1p; degenerate clusters #####\n")
one <- function(lbl, expr) { r <- tryCatch(withCallingHandlers(as.data.frame(expr), warning = function(w) { cat("   [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error = function(e) paste("ERROR:", conditionMessage(e)))
  if (is.character(r)) cat(sprintf("%-66s %s\n", lbl, r)) else cat(sprintf("%-66s SE %s | df %s\n", lbl, paste(sg(r$SE), collapse = " "), paste(sg(r$df_Satt, 5), collapse = " "))); invisible(r) }
set.seed(1001); J <- 10; nj <- sample(3:6, J, TRUE); id <- rep(seq_len(J), nj); N <- length(id); d <- data.frame(id, trt = as.numeric(id %% 2 == 0), x = rnorm(N)); u <- rnorm(J)[id]
d$a <- 0.3 * d$trt + u + rnorm(N); d$b <- -0.2 * d$x + u + rnorm(N); d$w <- 1 + (seq_len(N) %% 3)
cat("\n== A. mlm\n")
f <- lm(cbind(a, b) ~ trt + x, d); one("mlm unweighted", coef_test(f, vcov = "CR2", cluster = d$id))
fa <- lm(a ~ trt + x, d); fb <- lm(b ~ trt + x, d); cat("   separate lm fits (CR2 SEs must match the mlm blocks):", sg(coef_test(fa, vcov = "CR2", cluster = d$id)$SE), "|", sg(coef_test(fb, vcov = "CR2", cluster = d$id)$SE), "\n")
fw <- lm(cbind(a, b) ~ trt + x, d, weights = w); one("mlm weighted", coef_test(fw, vcov = "CR2", cluster = d$id)); cat("   separate WLS lm fits:", sg(coef_test(lm(a ~ trt + x, d, weights = w), vcov = "CR2", cluster = d$id)$SE), "|", sg(coef_test(lm(b ~ trt + x, d, weights = w), vcov = "CR2", cluster = d$id)$SE), "\n")
d0 <- d; d0$w[c(2, 9, 20, 31)] <- 0; pos <- d0$w > 0
ref <- one("REFERENCE mlm weighted, refit on w > 0 rows", coef_test(lm(cbind(a, b) ~ trt + x, d0[pos, ], weights = w), vcov = "CR2", cluster = d0$id[pos]))
f0 <- lm(cbind(a, b) ~ trt + x, d0, weights = w); one("mlm zero weights, cluster full length", coef_test(f0, vcov = "CR2", cluster = d0$id)); one("mlm zero weights, cluster of fitted length", coef_test(f0, vcov = "CR2", cluster = d0$id[pos])); one("mlm zero weights, no cluster (default 1:N)", coef_test(f0, vcov = "CR2"))
one("REFERENCE for default cluster: refit, cluster = row", coef_test(lm(cbind(a, b) ~ trt + x, d0[pos, ], weights = w), vcov = "CR2", cluster = seq_len(sum(pos))))
dn <- d; dn$x[c(4, 15)] <- NA; cc <- !is.na(dn$x); one("REFERENCE mlm refit on complete rows", coef_test(lm(cbind(a, b) ~ trt + x, dn[cc, ]), vcov = "CR2", cluster = dn$id[cc]))
fn <- lm(cbind(a, b) ~ trt + x, dn); one("mlm NA rows, cluster full length", coef_test(fn, vcov = "CR2", cluster = dn$id)); one("mlm NA rows, cluster of fitted length", coef_test(fn, vcov = "CR2", cluster = dn$id[cc]))
dn0 <- dn; dn0$w[c(2, 9, 20, 31)] <- 0; k <- cc & dn0$w > 0; one("REFERENCE mlm NA + zero weights, refit", coef_test(lm(cbind(a, b) ~ trt + x, dn0[k, ], weights = w), vcov = "CR2", cluster = dn0$id[k]))
fn0 <- lm(cbind(a, b) ~ trt + x, dn0, weights = w); one("mlm NA + zero weights, cluster full length", coef_test(fn0, vcov = "CR2", cluster = dn0$id)); one("mlm NA + zero weights, cluster of na.omit length", coef_test(fn0, vcov = "CR2", cluster = dn0$id[cc])); one("mlm NA + zero weights, cluster of fitted length", coef_test(fn0, vcov = "CR2", cluster = dn0$id[k]))

cat("\n== B. lm, every observation its own cluster: CR0 = HC0, CR2 = HC2, CR3 = HC3 (hand formulas)\n")
X <- model.matrix(fa); e <- resid(fa); h <- hatvalues(fa); XtXi <- solve(crossprod(X)); hc <- function(wt) sqrt(diag(XtXi %*% crossprod(X * (e * wt)) %*% XtXi))
for (ty in c("CR0", "CR2", "CR3")) cat(ty, "clubSandwich:", sg(sqrt(diag(vcovCR(fa, cluster = seq_len(N), type = ty)))), "| hand HC:", sg(hc(switch(ty, CR0 = 1, CR2 = 1 / sqrt(1 - h), CR3 = 1 / (1 - h)))), "\n")
cat("CR1S vs hand (J/(J-1))(N-1)/(N-p) x CR0, clustered:", sg(sqrt(diag(vcovCR(fa, cluster = d$id, type = "CR1S")))), "|", sg(sqrt(diag(vcovCR(fa, cluster = d$id, type = "CR0")) * (J / (J - 1)) * (N - 1) / (N - 3))), "\n")

cat("\n== C. CR1p / naive-tp when the number of clusters is not larger than the number of coefficients\n")
d3 <- d[d$id <= 3, ]; f3 <- lm(a ~ trt + x, d3)
r <- tryCatch(withCallingHandlers(sqrt(diag(vcovCR(f3, cluster = d3$id, type = "CR1p"))), warning = function(w) { cat("   [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error = function(e) paste("ERROR:", conditionMessage(e))); cat("3 clusters, 3 coefficients, CR1p SE:", r, "\n")
d2 <- d[d$id <= 2, ]; f2 <- lm(a ~ trt + x, d2); r <- tryCatch(withCallingHandlers(sqrt(diag(vcovCR(f2, cluster = d2$id, type = "CR1p"))), warning = function(w) { cat("   [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error = function(e) paste("ERROR:", conditionMessage(e))); cat("2 clusters, 3 coefficients, CR1p SE:", r, "\n")
r <- tryCatch(withCallingHandlers(as.data.frame(coef_test(f2, vcov = "CR1", cluster = d2$id, test = c("naive-t", "naive-tp"))), warning = function(w) { cat("   [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error = function(e) paste("ERROR:", conditionMessage(e))); print(r)
r <- tryCatch(withCallingHandlers(as.data.frame(coef_test(f2, vcov = "CR2", cluster = d2$id)), warning = function(w) { cat("   [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error = function(e) paste("ERROR:", conditionMessage(e))); cat("2 clusters, CR2 + Satterthwaite:\n"); print(r)
