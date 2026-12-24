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
cat("\n##### cse04: Wald_test (HTZ/HTA/HTB/EDF/EDT), constraint helpers #####\n")
set.seed(401)
J <- 16; nj <- sample(3:7, J, TRUE); id <- factor(rep(seq_len(J), nj)); N <- length(id)
grp <- factor(c("a", "b", "c", "d")[1 + (as.integer(id) %% 4)]); x1 <- rnorm(N); x2 <- rnorm(N) + 0.3 * rnorm(J)[id]; x3 <- runif(N); u <- rnorm(J, sd = 0.6)[id]
y <- 0.2 * x1 + 0.1 * x2 + u + rnorm(N)
d <- data.frame(y, grp, x1, x2, x3, id)
wt <- function(f, C, ..., vc = "CR2", cluster = NULL, patched = FALSE) { g <- function() { args <- list(f, constraints = C, vcov = vc, test = "All", ...); if (!is.null(cluster)) args$cluster <- cluster
    tryCatch(withCallingHandlers(as.data.frame(do.call(Wald_test, args)), warning = function(w) { cat("   [warning]", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }), error = function(e) { cat("   [error]", conditionMessage(e), "\n"); NULL }) }
  if (patched) with_patch(g()) else g() }
show <- function(w, wp = NULL) { if (is.null(w)) return(invisible()); out <- data.frame(test = w$test, F = signif(w$Fstat, 6), df = signif(w$df_denom, 6), p = signif(w$p_val, 5))
  if (!is.null(wp)) { out$F_ref <- signif(wp$Fstat, 6); out$df_ref <- signif(wp$df_denom, 6); out$p_ref <- signif(wp$p_val, 5) }; print(out, row.names = FALSE) }

cat("\n== A. lm(y ~ x1 + x2 + x3): joint test of q = 2 and q = 3 slopes; covariates in units x k (k = 1: reference). 'ref' columns = matrix_power cut-off lowered to 1e-300\n")
for (k in c(1, 1e3, 1e4, 1e5, 1e6, 1e7)) { d$z1 <- d$x1 * k; d$z2 <- d$x2 * k; d$z3 <- d$x3 * k; f <- lm(y ~ z1 + z2 + z3, d)
  se <- coef_test(f, vcov = "CR2", cluster = d$id)$SE
  for (cn in list(2:3, 2:4)) { cat(sprintf("-- lm, covariates x%g, q=%d, CR2 slope SEs %s\n", k, length(cn), paste(sg(se[cn], 3), collapse = " ")))
    show(wt(f, constrain_zero(cn), cluster = d$id), wt(f, constrain_zero(cn), cluster = d$id, patched = TRUE)) } }
cat("\n-- same with CR0 and CR3 (q = 2, covariates x1e6)\n"); d$z1 <- d$x1 * 1e6; d$z2 <- d$x2 * 1e6; d$z3 <- d$x3 * 1e6; f <- lm(y ~ z1 + z2 + z3, d)
for (ty in c("CR0", "CR1", "CR3")) { cat(ty, "\n"); show(wt(f, constrain_zero(2:3), vc = ty, cluster = d$id), wt(f, constrain_zero(2:3), vc = ty, cluster = d$id, patched = TRUE)) }

cat("\n== B. realistic lm: income in dollars (mean 5e4, sd 2e4) and population (lognormal, ~1e6), joint test of both; reference = both standardised\n")
set.seed(402); d$income <- pmax(5000, rnorm(N, 5e4, 2e4)); d$pop <- exp(rnorm(N, 14, 1)); d$yb <- 0.3 * as.numeric(scale(d$income)) + u + rnorm(N)
fb <- lm(yb ~ income + pop, d); fbs <- lm(yb ~ scale(income) + scale(pop), d)
cat("as recorded: slope SEs", sg(coef_test(fb, vcov = "CR2", cluster = d$id)$SE[2:3]), "\n"); show(wt(fb, constrain_zero(2:3), cluster = d$id), wt(fbs, constrain_zero(2:3), cluster = d$id))
cat("(ref columns here = standardised covariates)\n")

cat("\n== C. lme(y ~ x1 + x2 + x3, random = ~ 1 | id): same scan, q = 3\n")
for (k in c(1, 1e4, 1e6, 1e7)) { d$z1 <- d$x1 * k; d$z2 <- d$x2 * k; d$z3 <- d$x3 * k
  f <- tryCatch(lme(y ~ z1 + z2 + z3, random = ~ 1 | id, data = d, control = lmeControl(returnObject = TRUE)), error = function(e) NULL); if (is.null(f)) { cat("lme failed k =", k, "\n"); next }
  cat(sprintf("-- lme, covariates x%g\n", k)); show(wt(f, constrain_zero(2:4)), wt(f, constrain_zero(2:4), patched = TRUE)) }

cat("\n== D. invariance of the tests to the parametrisation of the SAME hypothesis (lm(y ~ grp + x1), H0: no group differences, q = 3)\n")
f <- lm(y ~ 0 + grp + x1, d); V <- vcovCR(f, cluster = d$id, type = "CR2")
C0 <- constrain_equal(1:4, coefs = coef(f))
Cs <- list("constrain_equal (b-a, c-a, d-a)" = C0, "rows permuted (d-a, c-a, b-a)" = C0[3:1, ], "rows permuted (c-a, d-a, b-a)" = C0[c(2, 3, 1), ],
           "successive differences (b-a, c-b, d-c)" = rbind(c(-1, 1, 0, 0, 0), c(0, -1, 1, 0, 0), c(0, 0, -1, 1, 0)),
           "Helmert-type" = rbind(c(-1, 1, 0, 0, 0), c(-1, -1, 2, 0, 0), c(-1, -1, -1, 3, 0)),
           "reference level d (a-d, b-d, c-d)" = rbind(c(1, 0, 0, -1, 0), c(0, 1, 0, -1, 0), c(0, 0, 1, -1, 0)),
           "rows rescaled (x1, x100, x0.01)" = diag(c(1, 100, 0.01)) %*% C0)
res <- lapply(Cs, function(C) as.data.frame(Wald_test(f, constraints = C, vcov = V, test = "All")))
tab <- do.call(rbind, lapply(names(res), function(n) data.frame(parametrisation = n, t(setNames(signif(res[[n]]$df_denom, 6), paste0("df_", res[[n]]$test))), t(setNames(signif(res[[n]]$p_val, 5), paste0("p_", res[[n]]$test))))))
print(tab[, c("parametrisation", "df_HTA", "df_HTB", "df_HTZ", "df_EDF", "p_HTA", "p_HTB", "p_HTZ", "p_EDF", "p_EDT")], row.names = FALSE)
cat("refit with relevel(grp, 'c') and constrain_zero on the three dummies:\n")
d$grp2 <- relevel(d$grp, "c"); f2 <- lm(y ~ grp2 + x1, d); r2 <- as.data.frame(Wald_test(f2, constraints = constrain_zero("^grp2", reg_ex = TRUE), vcov = "CR2", cluster = d$id, test = "All")); f1 <- lm(y ~ grp + x1, d)
r1 <- as.data.frame(Wald_test(f1, constraints = constrain_zero("^grp", reg_ex = TRUE), vcov = "CR2", cluster = d$id, test = "All"))
print(data.frame(test = r1$test, df_ref_a = signif(r1$df_denom, 6), p_ref_a = signif(r1$p_val, 5), df_ref_c = signif(r2$df_denom, 6), p_ref_c = signif(r2$p_val, 5)), row.names = FALSE)
cat("range of HTB df over 24 orderings x (reference level a..d) parametrisations of the same hypothesis:\n")
perms <- function(v) if (length(v) <= 1) list(v) else do.call(c, lapply(seq_along(v), function(i) lapply(perms(v[-i]), function(p) c(v[i], p))))
allB <- c(); allZ <- c(); allA <- c(); pB <- c()
for (ref in 1:4) { oth <- setdiff(1:4, ref); Cr <- t(sapply(oth, function(o) { r <- rep(0, 5); r[o] <- 1; r[ref] <- -1; r }))
  for (pm in perms(1:3)) { w <- as.data.frame(Wald_test(f, constraints = Cr[pm, ], vcov = V, test = c("HTA", "HTB", "HTZ"))); allA <- c(allA, w$df_denom[1]); allB <- c(allB, w$df_denom[2]); allZ <- c(allZ, w$df_denom[3]); pB <- c(pB, w$p_val[2]) } }
cat("HTA df range", sg(range(allA)), "| HTB df range", sg(range(allB)), " p range", sg(range(pB), 4), "| HTZ df range", sg(range(allZ)), "\n")
cat("a hypothesis with a real effect (group d shifted by 1.2): HTB p-value range over the same 96 parametrisations\n")
d$ye <- d$y + 1.2 * (d$grp == "d"); fe <- lm(ye ~ 0 + grp + x1, d); Ve <- vcovCR(fe, cluster = d$id, type = "CR2"); pB <- c(); dB <- c()
for (ref in 1:4) { oth <- setdiff(1:4, ref); Cr <- t(sapply(oth, function(o) { r <- rep(0, 5); r[o] <- 1; r[ref] <- -1; r }))
  for (pm in perms(1:3)) { w <- as.data.frame(Wald_test(fe, constraints = Cr[pm, ], vcov = Ve, test = "HTB")); pB <- c(pB, w$p_val); dB <- c(dB, w$df_denom) } }
cat("HTB df range", sg(range(dB)), " p range", sg(range(pB), 4), "\n")

cat("\n== E. null_constant: each test at null 0, 0.5 (true difference for the shifted data is 1.2 for d), q = 3\n")
for (nc in c(0, 0.5, 5)) { w <- as.data.frame(Wald_test(fe, constraints = C0, vcov = Ve, null_constant = nc, test = "All")); cat("null_constant =", nc, ":", paste0(w$test, " F=", signif(w$Fstat, 5), collapse = " | "), "\n") }

cat("\n== F. constraint helpers with aliased (NA) coefficients\n")
d$dup <- 2 * d$x1; fa <- lm(y ~ x1 + dup + x2 + x3, d); print(coef(fa))
cat("constrain_zero(c('dup','x2')) -> "); print(constrain_zero(c("dup", "x2"), coefs = coef(fa)))
cat("constrain_equal(c('x1','x2','x3')) (no aliased coefficient named) -> \n"); print(constrain_equal(c("x1", "x2", "x3"), coefs = coef(fa)))
cat("constrain_equal(c('dup','x2','x3')): intended H0 is not estimable; returned matrix tests x2 = 0 and x3 = 0 (q = 2) with no warning -> \n"); print(constrain_equal(c("dup", "x2", "x3"), coefs = coef(fa)))
cat("constrain_equal(c('x1','dup','x3')): returned matrix tests x1 = 0 and x3 = x1 (q = 2) -> \n"); print(constrain_equal(c("x1", "dup", "x3"), coefs = coef(fa)))
w1 <- wt(fa, constrain_equal(c("dup", "x2", "x3")), cluster = d$id); cat("Wald_test with constrain_equal(c('dup','x2','x3')):\n"); show(w1)
w2 <- wt(fa, constrain_zero(c("x2", "x3")), cluster = d$id); cat("identical to the test of x2 = x3 = 0:\n"); show(w2)
w3 <- wt(fa, constrain_equal(c("x2", "x3")), cluster = d$id); cat("whereas x2 = x3 (q = 1) gives:\n"); show(w3)
cat("constrain_pairwise(c('x1','x2','x3')) with an aliased coefficient in the model: columns =", ncol(constrain_pairwise(c("x1", "x2", "x3"), coefs = coef(fa))[[1]]), "but Wald_test needs", sum(!is.na(coef(fa))), "\n")
invisible(wt(fa, constrain_pairwise(c("x1", "x2", "x3")), cluster = d$id))
r <- tryCatch(linear_contrast(fa, vcov = "CR2", cluster = d$id, contrasts = constrain_pairwise(c("x1", "x2", "x3"))), error = function(e) { cat("   linear_contrast + constrain_pairwise [error]", conditionMessage(e), "\n"); NULL }); if (!is.null(r)) print(r)
r <- tryCatch(linear_contrast(fa, vcov = "CR2", cluster = d$id, contrasts = constrain_equal(c("x1", "x2", "x3"))), error = function(e) { cat("   linear_contrast + constrain_equal [error]", conditionMessage(e), "\n"); NULL }); if (!is.null(r)) print(as.data.frame(r))

cat("\n== G. factor levels containing regex metacharacters with reg_ex = TRUE\n")
d$arm <- factor(c("ctl", "A+B", "A.B", "A(1)")[1 + (as.integer(d$id) %% 4)], levels = c("ctl", "A+B", "A.B", "A(1)")); fg <- lm(y ~ arm + x1, d); print(names(coef(fg)))
for (pat in c("armA+B", "armA.B", "armA(1)", "armA\\(1\\)", "^arm")) { r <- tryCatch(constrain_zero(pat, coefs = coef(fg), reg_ex = TRUE), error = function(e) paste("error:", conditionMessage(e)))
  cat(sprintf("constrain_zero('%s', reg_ex = TRUE): %s\n", pat, if (is.character(r)) r else paste("selects", paste(names(coef(fg))[colSums(r) > 0], collapse = ", ")))) }

cat("\n== H. list of constraints with one that is not positive definite, plus p-value adjustment\n")
d$only1 <- as.numeric(d$id == "1"); d$only1b <- d$only1                       # perfectly collinear pair -> one aliased
fh <- lm(y ~ x1 + x2 + x3, d); Cl <- list(A = constrain_zero(2, coefs = coef(fh)), B = constrain_zero(3, coefs = coef(fh)), C = rbind(c(0, 1, 0, 0), c(0, 2, 0, 0)), D = constrain_zero(4, coefs = coef(fh)))
for (adj in c("none", "holm", "bonferroni")) { w <- tryCatch(Wald_test(fh, constraints = Cl, vcov = "CR2", cluster = d$id, test = "HTZ", tidy = TRUE, adjustment_method = adj), error = function(e) { cat("  [error]", conditionMessage(e), "\n"); NULL })
  if (!is.null(w)) cat(sprintf("adjustment %s: p = %s\n", adj, paste(names(Cl), signif(w$p_val, 5), collapse = "  "))) }
w3 <- Wald_test(fh, constraints = Cl[c("A", "B", "D")], vcov = "CR2", cluster = d$id, test = "HTZ", tidy = TRUE, adjustment_method = "bonferroni"); cat("bonferroni over the 3 valid hypotheses only:", paste(signif(w3$p_val, 5), collapse = "  "), " (the list had 4 hypotheses)\n")
wl <- tryCatch(Wald_test(fh, constraints = Cl, vcov = "CR2", cluster = d$id, test = c("HTZ", "chi-sq"), adjustment_method = "holm"), error = function(e) { cat("  non-tidy list + holm [error]", conditionMessage(e), "\n"); NULL })
if (!is.null(wl)) for (n in names(wl)) cat("non-tidy holm", n, ":", paste(wl[[n]]$test, signif(wl[[n]]$p_val, 5), collapse = " | "), "\n")

cat("\n== I. EDF / EDT when Omega has an eigenvalue below the cut-off (lm, covariates x1e6, x1e3, x1): warnings and values\n")
d$z1 <- d$x1 * 1e6; d$z2 <- d$x2 * 1e3; d$z3 <- d$x3; f <- lm(y ~ z1 + z2 + z3, d)
show(wt(f, constrain_zero(2:4), cluster = d$id), wt(f, constrain_zero(2:4), cluster = d$id, patched = TRUE))
