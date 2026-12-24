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
cat("\n##### cse03: covariates in LARGE units (eigen of U'WU), plm, and optional packages #####\n")
set.seed(101)
J <- 12; nj <- sample(3:8, J, TRUE); cl <- factor(rep(seq_len(J), nj)); N <- length(cl)
trt <- as.numeric(as.integer(cl) %% 2 == 0); x <- rnorm(N); u <- rnorm(J)[cl]
y <- 0.3 * trt + 0.5 * x + u + rnorm(N)
d <- data.frame(y, trt, x, cl)
cat("\n== A. lm(y ~ trt + x): x multiplied by c (large units). SE(Intercept), SE(trt) and SE(x)*c should not change. M_U = matrix_power(U'WU, -1) at clubSandwich.R:259\n")
for (cc in c(1, 1e3, 1e5, 1e6, 1e7, 3e7, 1e8, 1e9, 1e12)) { d$xs <- d$x * cc; f <- lm(y ~ trt + xs, d)
  r <- ct(f, vcov = "CR2", cluster = d$cl); r0 <- ct(f, vcov = "CR0", cluster = d$cl); r3 <- ct(f, vcov = "CR3", cluster = d$cl); rp <- with_patch(ct(f, vcov = "CR2", cluster = d$cl))
  ev <- eigen(crossprod(model.matrix(f)), symmetric = TRUE, only.values = TRUE)$values
  cat(sprintf("c=%g eigen(X'X) %s | CR2 SE(int) %s SE(trt) %s SE(x)*c %s df %s | p_Satt(trt) %s | CR0 SE(trt) %s | CR3 SE(trt) %s | CR2 with cut 1e-300: SE(trt) %s\n", cc, paste(sg(ev, 3), collapse = " "), sg(r$SE[1]), sg(r$SE[2]), sg(r$SE[3] * cc),
              paste(sg(r$df_Satt, 4), collapse = " "), sg(r$p_Satt[2], 4), sg(r0$SE[2]), sg(r3$SE[2]), sg(rp$SE[2]))) }
cat("\n== B. realistic: population (~ e^15) and GDP (~ e^25) as recorded, vs the same model with both standardised (trt row is the same hypothesis)\n")
set.seed(301); d$pop <- exp(rnorm(N, 15, 1)); d$gdp <- d$pop * exp(rnorm(N, 10, 0.3))
f <- lm(y ~ trt + pop + gdp, d); fs <- lm(y ~ trt + scale(pop) + scale(gdp), d); fl <- lm(y ~ trt + I(pop / 1e6) + I(gdp / 1e11), d)
cat("as recorded:\n"); print(ct(f, vcov = "CR2", cluster = d$cl), digits = 6)
cat("standardised:\n"); print(ct(fs, vcov = "CR2", cluster = d$cl), digits = 6)
cat("pop in millions, gdp in 1e11:\n"); print(ct(fl, vcov = "CR2", cluster = d$cl), digits = 6)
cat("as recorded, CR0 / CR3 SE(trt):", sg(ct(f, vcov = "CR0", cluster = d$cl)$SE[2]), sg(ct(f, vcov = "CR3", cluster = d$cl)$SE[2]), " standardised CR0 / CR3:", sg(ct(fs, vcov = "CR0", cluster = d$cl)$SE[2]), sg(ct(fs, vcov = "CR3", cluster = d$cl)$SE[2]), "\n")
cat("eigenvalues of X'X as recorded:", sg(eigen(crossprod(model.matrix(f)), symmetric = TRUE, only.values = TRUE)$values, 4), "\n")
cat("\n== C. glm (poisson) and lme with the same large-unit covariate\n")
set.seed(302); d$cnt <- rpois(N, exp(1 + 0.2 * d$trt + 0.3 * u))
for (cc in c(1, 1e6, 1e8, 1e10)) { d$xs <- d$x * cc
  fg <- suppressWarnings(glm(cnt ~ trt + xs, family = poisson, data = d)); r <- ct(fg, vcov = "CR2", cluster = d$cl)
  fm <- tryCatch(lme(y ~ trt + xs, random = ~ 1 | cl, data = d, control = lmeControl(returnObject = TRUE)), error = function(e) NULL); rm_ <- if (is.null(fm)) NULL else ct(fm, vcov = "CR2")
  cat(sprintf("c=%g: glm poisson CR2 SE(trt) %s df %s | lme CR2 SE(trt) %s df %s\n", cc, sg(r$SE[2]), sg(r$df_Satt[2], 4), if (is.null(rm_)) "ERR" else sg(rm_$SE[2]), if (is.null(rm_)) "ERR" else sg(rm_$df_Satt[2], 4))) }

cat("\n== D. plm ==\n")
if (requireNamespace("plm", quietly = TRUE)) { suppressPackageStartupMessages(library(plm))
  data("Produc", package = "plm"); P <- Produc; P$y <- log(P$gsp); P$lpcap <- log(P$pcap); P$lemp <- log(P$emp)
  cat("plm", as.character(packageVersion("plm")), "\n")
  cat("-- D1 within/individual, default cluster: outcome x s; reference lm with state dummies (CR2, cluster = state)\n")
  for (s in c(1, 1e-6, 1e6)) { P$ys <- P$y * s
    fp <- plm(ys ~ lpcap + lemp + unemp, data = P, index = c("state", "year"), effect = "individual", model = "within")
    fl <- lm(ys ~ 0 + state + lpcap + lemp + unemp, data = P)
    a <- ct(fp, vcov = "CR2"); b <- ct(fl, vcov = "CR2", cluster = P$state); b <- b[b$Coef %in% c("lpcap", "lemp", "unemp"), ]
    cat(sprintf("s=%g plm SE/s %s df %s | lm-dummies SE/s %s df %s\n", s, paste(sg(a$SE / s), collapse = " "), paste(sg(a$df_Satt, 4), collapse = " "), paste(sg(b$SE / s), collapse = " "), paste(sg(b$df_Satt, 4), collapse = " "))) }
  cat("-- D2 covariates in levels (pcap, emp in original units ~1e4-1e5) and x1e6 (dollars instead of millions): within individual / time / twoways / fd\n")
  for (k in c(1, 1e3, 1e6, 1e9)) { P$pk <- P$pcap * k; P$ek <- P$emp * k
    for (spec in list(c("within", "individual"), c("within", "time"), c("within", "twoways"), c("fd", "individual"))) {
      fp <- tryCatch(plm(y ~ pk + ek + unemp, data = P, index = c("state", "year"), effect = spec[2], model = spec[1]), error = function(e) NULL)
      if (is.null(fp)) { cat("  plm failed", spec, "\n"); next }
      clu <- if (spec[2] == "time") "time" else "individual"
      a <- tryCatch(ct(fp, vcov = "CR2", cluster = clu), error = function(e) NULL); a0 <- tryCatch(ct(fp, vcov = "CR0", cluster = clu), error = function(e) NULL)
      a_ig <- tryCatch(as.data.frame(coef_test(fp, vcov = vcovCR(fp, cluster = clu, type = "CR2", ignore_FE = TRUE))), error = function(e) NULL)
      if (is.null(a)) { cat("  vcovCR failed", spec, "\n"); next }
      ii <- match(c("pk", "ek", "unemp"), a$Coef)
      cat(sprintf("k=%g %s/%s cluster=%s: CR2 SE*k (pk, ek) %s SE(unemp) %s df %s | CR0 SE(unemp) %s | CR2 ignore_FE SE(unemp) %s\n", k, spec[1], spec[2], clu, paste(sg(a$SE[ii[1:2]] * k), collapse = " "), sg(a$SE[ii[3]]), paste(sg(a$df_Satt[ii], 4), collapse = " "),
                  sg(a0$SE[ii[3]]), if (is.null(a_ig)) "ERR" else sg(a_ig$SE[match("unemp", a_ig$Coef)]))) } }
  cat("-- D3 user-supplied cluster vector on UNSORTED data with NA rows, against a clean refit on sorted complete rows\n")
  set.seed(303); P2 <- Produc[sample(nrow(Produc)), ]; P2$y <- log(P2$gsp); P2$lpcap <- log(P2$pcap); P2$lemp <- log(P2$emp); P2$lpcap[sample(nrow(P2), 25)] <- NA
  f_u <- plm(y ~ lpcap + lemp + unemp, data = P2, index = c("state", "year"), effect = "individual", model = "within")
  Pc <- P2[!is.na(P2$lpcap), ]; Pc <- Pc[order(Pc$state, Pc$year), ]
  f_c <- plm(y ~ lpcap + lemp + unemp, data = Pc, index = c("state", "year"), effect = "individual", model = "within")
  r1 <- tryCatch(ct(f_u, vcov = "CR2", cluster = P2$region), error = function(e) { cat("  unsorted+NA, cluster = P2$region: ERROR", conditionMessage(e), "\n"); NULL })
  r2 <- ct(f_c, vcov = "CR2", cluster = Pc$region); r3 <- tryCatch(ct(f_u, vcov = "CR2"), error = function(e) NULL); r4 <- ct(f_c, vcov = "CR2")
  cat("cluster = region (9 clusters): unsorted+NA SE", if (is.null(r1)) "ERR" else sg(r1$SE), "df", if (is.null(r1)) "ERR" else sg(r1$df_Satt, 4), "| clean SE", sg(r2$SE), "df", sg(r2$df_Satt, 4), "\n")
  cat("default cluster (state): unsorted+NA SE", if (is.null(r3)) "ERR" else sg(r3$SE), "| clean SE", sg(r4$SE), "\n")
  cat("-- D4 random effects, outcome x s\n")
  for (s in c(1, 1e-6, 1e6)) { P$ys <- P$y * s; fr <- tryCatch(plm(ys ~ lpcap + lemp + unemp, data = P, index = c("state", "year"), model = "random"), error = function(e) NULL)
    if (is.null(fr)) { cat("  random failed\n"); next }; a <- ct(fr, vcov = "CR2"); cat(sprintf("s=%g random SE/s %s df %s\n", s, paste(sg(a$SE / s), collapse = " "), paste(sg(a$df_Satt, 4), collapse = " "))) }
} else cat("plm not installed: skipped\n")

cat("\n== E. estimatr::lm_robust / iv_robust ==\n")
if (requireNamespace("estimatr", quietly = TRUE)) {
  for (cc in c(1, 1e8)) { d$xs <- d$x * cc; f <- estimatr::lm_robust(y ~ trt + xs, data = d, clusters = cl, se_type = "CR2")
    r <- ct(f, vcov = "CR2"); cat(sprintf("lm_robust c=%g: estimatr's own CR2 SE(trt) %s df %s | clubSandwich CR2 SE(trt) %s df %s\n", cc, sg(f$std.error[2]), sg(f$df[2], 4), sg(r$SE[2]), sg(r$df_Satt[2], 4))) }
} else cat("estimatr not installed: skipped\n")
cat("\n== F. ivreg (AER or ivreg) ==\n")
ivf <- if (requireNamespace("ivreg", quietly = TRUE)) ivreg::ivreg else if (requireNamespace("AER", quietly = TRUE)) AER::ivreg else NULL
if (!is.null(ivf)) { set.seed(304); d$zi <- rnorm(N); d$xe <- 0.8 * d$zi + 0.5 * u + rnorm(N); d$yi <- 0.5 * d$xe + u + rnorm(N)
  for (cc in c(1, 1e-7, 1e8)) { d$xes <- d$xe * cc; f <- ivf(yi ~ trt + xes | trt + zi, data = d); r <- ct(f, vcov = "CR2", cluster = d$cl)
    cat(sprintf("ivreg endogenous regressor x%g: CR2 SE(trt) %s SE(x)*c %s df %s\n", cc, sg(r$SE[2]), sg(r$SE[3] * cc), paste(sg(r$df_Satt[2:3], 4), collapse = " "))) }
} else cat("ivreg/AER not installed: skipped\n")
cat("\n== G. geepack::geeglm ==\n")
if (requireNamespace("geepack", quietly = TRUE)) { d$wk <- 1
  for (k in c(1, 1e6, 1e7)) { d$wk <- k * (1 + (seq_len(N) %% 3)); f <- tryCatch(geepack::geeglm(y ~ trt + x, id = cl, data = d, weights = wk, corstr = "exchangeable"), error = function(e) NULL)
    if (is.null(f)) { cat("geeglm failed\n"); next }; r <- ct(f, vcov = "CR2"); r0 <- ct(f, vcov = "CR0")
    cat(sprintf("geeglm gaussian exchangeable, weights x%g: CR2 SE(trt) %s df %s | CR0 %s\n", k, sg(r$SE[2]), sg(r$df_Satt[2], 4), sg(r0$SE[2]))) }
} else cat("geepack not installed: skipped\n")
