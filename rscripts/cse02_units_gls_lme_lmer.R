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
cat("\n##### cse02: matrix_power 1e-12 cut-off in gls / lme / lmer #####\n")
set.seed(201)
J <- 14; nj <- sample(4:7, J, TRUE); id <- factor(rep(seq_len(J), nj)); N <- length(id)
trt <- as.numeric(as.integer(id) %% 2 == 0); tm <- unlist(lapply(nj, seq_len)); x <- rnorm(N); u <- rnorm(J, sd = 0.7)[id]
vi <- runif(N, 0.5, 2); y <- 0.3 * trt + 0.2 * x + u + rnorm(N, sd = sqrt(vi))
d <- data.frame(y, trt, x, tm, id, vi)
g <- function(r, k = 2, s = 1) if (is.null(r)) "ERR" else paste0(sg(r$SE[k] / s), " (df ", sg(r$df_Satt[k], 4), ", p_saddle ", sg(r$p_saddle[k], 3), ")")

cat("\n== A. gls + varFixed(~ vi) (known sampling variances): outcome x s, vi x s^2\n")
for (s in c(1, 1e-2, 3e-3, 1e-3, 3e-4, 1e-4, 1e3, 1e6)) { d$ys <- d$y * s; d$vs <- d$vi * s^2
  f <- gls(ys ~ trt + x, data = d, weights = varFixed(~ vs))
  cat(sprintf("s=%g (vi ~ %s): CR2 SE(trt)/s %s | CR0 %s | CR3 %s | CR2 cut 1e-300 %s\n", s, sg(mean(d$vs), 2), g(ct(f, vcov = "CR2", cluster = d$id), 2, s), sg(ct(f, vcov = "CR0", cluster = d$id)$SE[2] / s),
              sg(ct(f, vcov = "CR3", cluster = d$id)$SE[2] / s), g(with_patch(ct(f, vcov = "CR2", cluster = d$id)), 2, s))) }

cat("\n== B. gls + corAR1(form = ~ tm | id) + varFixed: same rescaling\n")
for (s in c(1, 1e-2, 1e-3, 3e-4, 1e-4, 1e3)) { d$ys <- d$y * s; d$vs <- d$vi * s^2
  f <- gls(ys ~ trt + x, data = d, correlation = corAR1(form = ~ tm | id), weights = varFixed(~ vs))
  cat(sprintf("s=%g: phi %s | CR2 SE(trt)/s %s | CR0 %s | CR2 cut 1e-300 %s\n", s, sg(coef(f$modelStruct$corStruct, unconstrained = FALSE), 4), g(ct(f, vcov = "CR2"), 2, s), sg(ct(f, vcov = "CR0")$SE[2] / s), g(with_patch(ct(f, vcov = "CR2")), 2, s))) }

cat("\n== C. gls + varPower(form = ~ z) with fixed power 1: variance covariate z rescaled (z = e.g. a dose in g vs microg, or 1/sqrt(n))\n")
set.seed(202); z <- runif(N, 0.5, 2); d$y3 <- 0.3 * d$trt + u + rnorm(N, sd = z); d$z <- z
for (cc in c(1, 1e-2, 3e-3, 1e-3, 3e-4, 1e-4, 1e-6, 1e3, 1e6)) { d$zs <- d$z * cc
  f <- gls(y3 ~ trt + x, data = d, weights = varPower(form = ~ zs, fixed = 1))
  cat(sprintf("z x%g: sigma %s | CR2 SE(trt) %s | CR0 %s | CR2 cut 1e-300 %s\n", cc, sg(f$sigma, 4), g(ct(f, vcov = "CR2", cluster = d$id)), sg(ct(f, vcov = "CR0", cluster = d$id)$SE[2]), g(with_patch(ct(f, vcov = "CR2", cluster = d$id))))) }

cat("\n== D. gls + varIdent(form = ~ 1 | grp): one stratum far more precise than the other (sd ratio r)\n")
grp <- factor(ifelse(as.integer(id) <= 7, "lab", "field")); d$grp <- grp
for (r in c(1, 1e-2, 1e-3, 3e-4, 1e-4)) { set.seed(203); d$y4 <- 0.3 * d$trt + r * u * (grp == "lab") + u * (grp != "lab") + rnorm(N) * ifelse(grp == "lab", r, 1)
  f <- tryCatch(gls(y4 ~ trt + x, data = d, weights = varIdent(form = ~ 1 | grp)), error = function(e) NULL)
  if (is.null(f)) { cat("r =", r, "gls failed\n"); next }
  cat(sprintf("sd ratio %g: estimated ratio %s | CR2 SE(trt) %s | CR0 %s | CR2 cut 1e-300 %s\n", r, sg(min(1 / varWeights(f$modelStruct$varStruct)) / max(1 / varWeights(f$modelStruct$varStruct)), 3), g(ct(f, vcov = "CR2", cluster = d$id)),
              sg(ct(f, vcov = "CR0", cluster = d$id)$SE[2]), g(with_patch(ct(f, vcov = "CR2", cluster = d$id))))) }

cat("\n== E. lme random intercept + varFixed(~ vi) (meta-analysis by nlme): outcome x s, vi x s^2\n")
for (s in c(1, 1e-2, 3e-3, 1e-3, 3e-4, 1e-4, 1e-6, 1e3)) { d$ys <- d$y * s; d$vs <- d$vi * s^2
  f <- tryCatch(lme(ys ~ trt + x, random = ~ 1 | id, data = d, weights = varFixed(~ vs), control = lmeControl(returnObject = TRUE)), error = function(e) NULL)
  if (is.null(f)) { cat("s =", s, "lme failed\n"); next }
  cat(sprintf("s=%g: sigma %s tau/sigma %s | CR2 SE(trt)/s %s | CR0 %s | CR2 cut 1e-300 %s\n", s, sg(f$sigma, 4), sg(sqrt(as.matrix(f$modelStruct$reStruct[[1]])[1, 1]), 4), g(ct(f, vcov = "CR2"), 2, s), sg(ct(f, vcov = "CR0")$SE[2] / s), g(with_patch(ct(f, vcov = "CR2")), 2, s))) }

cat("\n== F. lme, no varStruct: random intercept; random slope; corAR1; outcome x s and slope covariate x c\n")
set.seed(204); d$y5 <- 0.3 * d$trt + u + 0.3 * rnorm(J)[id] * d$tm + rnorm(N, sd = 0.5)
for (s in c(1, 1e-6, 1e6)) { d$ys <- d$y5 * s
  f1 <- lme(ys ~ trt + tm, random = ~ 1 | id, data = d); f2 <- lme(ys ~ trt + tm, random = ~ 1 | id, correlation = corAR1(form = ~ tm | id), data = d)
  cat(sprintf("outcome x%g: RI CR2 SE(trt)/s %s | RI+AR1 %s\n", s, g(ct(f1, vcov = "CR2"), 2, s), g(ct(f2, vcov = "CR2"), 2, s))) }
for (cc in c(1, 1e-3, 1e-6, 1e-8, 1e4)) { d$tms <- d$tm * cc
  f <- tryCatch(lme(y5 ~ trt + tms, random = ~ tms | id, data = d, control = lmeControl(opt = "optim", returnObject = TRUE)), error = function(e) NULL)
  if (is.null(f)) { cat("c =", cc, "lme failed\n"); next }
  r <- ct(f, vcov = "CR2"); rp <- with_patch(ct(f, vcov = "CR2"))
  cat(sprintf("random slope, time x%g: logLik %s | CR2 SE(trt) %s  SE(time)*c %s df %s | cut 1e-300: SE(trt) %s SE(time)*c %s df %s\n", cc, sg(logLik(f), 8), sg(r$SE[2]), sg(r$SE[3] * cc), sg(r$df_Satt[3], 4), sg(rp$SE[2]), sg(rp$SE[3] * cc), sg(rp$df_Satt[3], 4))) }

cat("\n== G. lmer: random intercept and random slope; outcome x s; covariate x c\n")
if (requireNamespace("lme4", quietly = TRUE)) { suppressPackageStartupMessages(library(lme4))
  for (s in c(1, 1e-6, 1e6)) { d$ys <- d$y5 * s; f <- suppressMessages(suppressWarnings(lmer(ys ~ trt + tm + (1 | id), data = d)))
    cat(sprintf("outcome x%g: CR2 SE(trt)/s %s\n", s, g(ct(f, vcov = "CR2"), 2, s))) }
  for (cc in c(1, 1e-3, 1e-6, 1e-8)) { d$tms <- d$tm * cc; f <- suppressMessages(suppressWarnings(lmer(y5 ~ trt + tms + (1 | id), data = d)))
    r <- ct(f, vcov = "CR2"); rp <- with_patch(ct(f, vcov = "CR2"))
    cat(sprintf("random intercept, time x%g: CR2 SE(trt) %s SE(time)*c %s df %s | cut 1e-300: SE(trt) %s SE(time)*c %s df %s\n", cc, sg(r$SE[2]), sg(r$SE[3] * cc), sg(r$df_Satt[3], 4), sg(rp$SE[2]), sg(rp$SE[3] * cc), sg(rp$df_Satt[3], 4))) }
} else cat("lme4 not installed: skipped\n")
