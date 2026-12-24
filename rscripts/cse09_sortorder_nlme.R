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
cat("\n##### cse09: row-order invariance for richer nlme structures (3-level lme, varPower/varIdent/varExp with and without corStruct, corCAR1, corCompSymm) #####\n")
set.seed(901)
S <- 9; cls <- 3; n <- 4; d <- expand.grid(obs = 1:n, class = 1:cls, school = 1:S); d$cid <- interaction(d$school, d$class, drop = TRUE); N <- nrow(d)
d$trt <- as.numeric(d$school %% 2 == 0); d$x <- rnorm(N); d$tm <- d$obs + runif(N, -0.3, 0.3); d$g <- factor(ifelse(d$class == 1, "a", "b"))
d$y <- 0.3 * d$trt + 0.2 * d$x + rnorm(S)[d$school] + 0.6 * rnorm(S * cls)[as.integer(d$cid)] + rnorm(N) * ifelse(d$g == "a", 1, 1.8) * (1 + 0.2 * d$tm)
d$school_c <- paste0("s", d$school)   # no s10+, but character
fits <- list(
  "lme 3-level ~1|school/class" = function(z) lme(y ~ trt + x, random = ~ 1 | school/class, data = z),
  "lme 3-level + varIdent(~1|g)" = function(z) lme(y ~ trt + x, random = ~ 1 | school/class, weights = varIdent(form = ~ 1 | g), data = z),
  "lme 3-level + varPower(~tm)" = function(z) lme(y ~ trt + x, random = ~ 1 | school/class, weights = varPower(form = ~ tm), data = z),
  "lme 2-level + varExp(~tm) + corCAR1(~tm|school/class)" = function(z) lme(y ~ trt + x, random = ~ 1 | school, weights = varExp(form = ~ tm), correlation = corCAR1(form = ~ tm | school/class), data = z, control = lmeControl(opt = "optim", returnObject = TRUE)),
  "lme random slope ~x|school + varIdent" = function(z) lme(y ~ trt + x, random = ~ x | school, weights = varIdent(form = ~ 1 | g), data = z, control = lmeControl(opt = "optim", returnObject = TRUE)),
  "gls varIdent(~1|g), cluster school" = function(z) gls(y ~ trt + x, weights = varIdent(form = ~ 1 | g), data = z),
  "gls varPower(~tm) + corCompSymm(~1|cid), cluster school" = function(z) gls(y ~ trt + x, weights = varPower(form = ~ tm), correlation = corCompSymm(form = ~ 1 | cid), data = z),
  "gls corCAR1(~tm|cid) + varIdent, cluster school" = function(z) gls(y ~ trt + x, weights = varIdent(form = ~ 1 | g), correlation = corCAR1(form = ~ tm | cid), data = z))
orders <- list(sorted = order(d$school, d$class, d$obs), random = { set.seed(902); sample(N) }, reversed = rev(seq_len(N)), by_x = order(d$x))
for (nm in names(fits)) { out <- list()
  for (o in names(orders)) { zz <- d[orders[[o]], ]; assign("zz_data", zz, envir = globalenv())
    f <- tryCatch(eval(body(fits[[nm]])[[1]] , list(z = quote(zz_data))), error = function(e) NULL)
    f <- tryCatch(eval(do.call(substitute, list(body(fits[[nm]]), list(z = quote(zz_data)))), globalenv()), error = function(e) { cat("  fit error:", conditionMessage(e), "\n"); NULL })
    if (is.null(f)) { out[[o]] <- NULL; next }
    cl <- if (inherits(f, "gls")) zz$school else NULL
    r <- tryCatch(if (is.null(cl)) as.data.frame(coef_test(f, vcov = "CR2")) else as.data.frame(coef_test(f, vcov = "CR2", cluster = zz_data$school)), error = function(e) { cat("  ", o, "coef_test error:", conditionMessage(e), "\n"); NULL })
    w <- tryCatch(if (is.null(cl)) as.data.frame(Wald_test(f, constrain_zero(2:3), vcov = "CR2")) else as.data.frame(Wald_test(f, constrain_zero(2:3), vcov = "CR2", cluster = zz_data$school)), error = function(e) NULL)
    if (!is.null(r)) out[[o]] <- c(logLik = as.numeric(logLik(f)), SE = r$SE, df = r$df_Satt, HTZ_df = if (is.null(w)) NA else w$df_denom) }
  cat("\n--", nm, "\n"); if (length(out)) { m <- do.call(rbind, out); print(signif(m, 7)); ref <- m[1, ]; dev <- apply(m, 1, function(rw) max(abs(rw[-1] / ref[-1] - 1), na.rm = TRUE)); cat("   max relative deviation of SE/df from the sorted fit:", paste(names(dev), signif(dev, 3), collapse = "  "), "\n") } }
