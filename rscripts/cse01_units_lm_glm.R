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
cat("\n##### cse01: matrix_power 1e-12 cut-off in lm / WLS / glm / mlm #####\n")
set.seed(101)
J <- 12; nj <- sample(3:8, J, TRUE); cl <- factor(rep(seq_len(J), nj)); N <- length(cl)
trt <- as.numeric(as.integer(cl) %% 2 == 0); x <- rnorm(N); u <- rnorm(J)[cl]
y <- 0.3 * trt + 0.5 * x + u + rnorm(N)
d <- data.frame(y, trt, x, cl)

cat("\n== A. lm, unweighted: outcome rescaled (SE/s should be constant; df, saddlepoint p constant)\n")
for (s in c(1e-8, 1e-6, 1e-3, 1, 1e3, 1e8)) { d$ys <- d$y * s; f <- lm(ys ~ trt + x, d)
  r <- ct(f, vcov = "CR2", cluster = d$cl); cat(sprintf("s=%g  SE/s: %s | df: %s | p_saddle: %s\n", s, paste(sg(r$SE / s), collapse = " "), paste(sg(r$df_Satt), collapse = " "), paste(sg(r$p_saddle), collapse = " "))) }

cat("\n== B. lm, unweighted: covariate x rescaled by c (SE*c of slope should be constant; trt row unchanged)\n")
for (cc in c(1, 1e-3, 1e-5, 1e-6, 3e-7, 1e-7, 1e-8)) { d$xs <- d$x * cc; f <- lm(y ~ trt + xs, d)
  r <- ct(f, vcov = "CR2", cluster = d$cl); r0 <- ct(f, vcov = "CR0", cluster = d$cl); rp <- with_patch(ct(f, vcov = "CR2", cluster = d$cl))
  cat(sprintf("c=%g  CR2 SE(trt) %s  SE(x)*c %s  df %s | CR0 SE(trt) %s SE(x)*c %s | cut 1e-300: SE(trt) %s SE(x)*c %s df %s\n", cc, sg(r$SE[2]), sg(r$SE[3] * cc), paste(sg(r$df_Satt[2:3]), collapse = " "),
              sg(r0$SE[2]), sg(r0$SE[3] * cc), sg(rp$SE[2]), sg(rp$SE[3] * cc), paste(sg(rp$df_Satt[2:3]), collapse = " "))) }

cat("\n== C. lm: calendar year entered raw with a quadratic term, vs the same model with year centred\n")
cat("   (the quadratic coefficient and its SE are identical under centring; lm() itself does not alias anything)\n")
set.seed(102)
for (span in list(2015:2020, 2010:2020, 1990:2020)) {
  J2 <- 20; n2 <- 6; cl2 <- factor(rep(seq_len(J2), each = n2)); yr <- sample(span, J2 * n2, TRUE)
  y2 <- 0.1 * (yr - mean(span)) + 0.02 * (yr - mean(span))^2 + rnorm(J2)[cl2] + rnorm(J2 * n2)
  d2 <- data.frame(y2, yr, yc = yr - round(mean(span)), cl2)
  f_raw <- lm(y2 ~ yr + I(yr^2), d2); f_cen <- lm(y2 ~ yc + I(yc^2), d2)
  ev <- eigen(crossprod(model.matrix(f_raw)), symmetric = TRUE, only.values = TRUE)$values
  a <- ct(f_raw, vcov = "CR2", cluster = d2$cl2)[3, ]; b <- ct(f_cen, vcov = "CR2", cluster = d2$cl2)[3, ]; ap <- with_patch(ct(f_raw, vcov = "CR2", cluster = d2$cl2))[3, ]
  a0 <- ct(f_raw, vcov = "CR0", cluster = d2$cl2)[3, ]; b0 <- ct(f_cen, vcov = "CR0", cluster = d2$cl2)[3, ]
  cat(sprintf("years %d-%d: coef(yr^2) raw %s centred %s | min eigen X'X (raw) %s | CR2 SE raw %s centred %s ratio %s | df raw %s centred %s | p_Satt raw %s centred %s | raw with cut 1e-300: SE %s df %s | CR0 SE raw %s centred %s\n",
              min(span), max(span), sg(coef(f_raw)[3]), sg(coef(f_cen)[3]), sg(min(ev), 3), sg(a$SE), sg(b$SE), sg(a$SE / b$SE, 4), sg(a$df_Satt), sg(b$df_Satt), sg(a$p_Satt, 4), sg(b$p_Satt, 4), sg(ap$SE), sg(ap$df_Satt), sg(a0$SE), sg(b0$SE))) }

cat("\n== D. WLS lm(weights = 1/v): default target (identity), user target = v (vector), target as list, inverse_var = TRUE; outcome and v rescaled\n")
set.seed(103); v <- runif(N, 0.5, 2); d$yw <- 0.3 * d$trt + u + rnorm(N, sd = sqrt(v)); d$v <- v
for (s in c(1, 1e-2, 3e-3, 1e-3, 3e-4, 1e-4, 1e-6, 1e3, 1e8)) { d$ys <- d$yw * s; d$vs <- d$v * s^2; f <- lm(ys ~ trt + x, d, weights = 1 / vs)
  r1 <- ct(f, vcov = "CR2", cluster = d$cl)                                   # default: inverse_var = FALSE, target = identity
  r2 <- ct(f, vcov = "CR2", cluster = d$cl, target = d$vs)                    # user target vector
  r3 <- ct(f, vcov = "CR2", cluster = d$cl, target = lapply(split(d$vs, d$cl), function(z) diag(z, length(z))))  # user target list
  r4 <- ct(f, vcov = "CR2", cluster = d$cl, inverse_var = TRUE)               # inverse_var = TRUE
  r5 <- ct(f, vcov = "CR2", cluster = d$cl, target = d$vs, inverse_var = TRUE)
  r6 <- ct(f, vcov = "CR4", cluster = d$cl, target = d$vs)
  rp <- with_patch(ct(f, vcov = "CR2", cluster = d$cl, target = d$vs))
  g <- function(r) if (is.null(r)) "ERR" else paste0(sg(r$SE[2] / s), " (df ", sg(r$df_Satt[2], 4), ")")
  cat(sprintf("s=%g (v ~ %s): SE(trt)/s default %s | target=v %s | target list %s | inverse_var=TRUE %s | target=v+inv_var=TRUE %s | CR4 target=v %s | target=v, cut 1e-300: %s\n", s, sg(mean(d$vs), 2), g(r1), g(r2), g(r3), g(r4), g(r5), g(r6), g(rp))) }

cat("\n== E. glm gaussian with prior weights = population size (weights rescaled by k; lm with the same weights is the reference)\n")
set.seed(104); pop <- round(exp(rnorm(N, 0, 0.7)) * 100) / 100; d$pop <- pop; d$yg <- 0.3 * d$trt + u + rnorm(N) / sqrt(pop)
for (k in c(1, 1e2, 1e4, 1e5, 3e5, 1e6, 1e7, 1e9, 1e-6)) { d$w <- d$pop * k
  fl <- lm(yg ~ trt + x, d, weights = w); fg <- glm(yg ~ trt + x, data = d, weights = w)
  a <- ct(fl, vcov = "CR2", cluster = d$cl, inverse_var = TRUE); b <- ct(fg, vcov = "CR2", cluster = d$cl); b0 <- ct(fg, vcov = "CR0", cluster = d$cl); bp <- with_patch(ct(fg, vcov = "CR2", cluster = d$cl))
  b4 <- ct(fg, vcov = "CR4", cluster = d$cl)
  cat(sprintf("weights x%g (mean w %s): lm CR2 SE(trt) %s df %s | glm CR2 SE %s df %s p_Satt %s p_saddle %s | glm CR4 SE %s | glm CR0 SE %s | glm CR2 cut 1e-300: SE %s df %s p %s\n", k, sg(mean(d$w), 3), sg(a$SE[2]), sg(a$df_Satt[2], 4),
              sg(b$SE[2]), sg(b$df_Satt[2], 4), sg(b$p_Satt[2], 4), sg(b$p_saddle[2], 4), sg(b4$SE[2]), sg(b0$SE[2]), sg(bp$SE[2]), sg(bp$df_Satt[2], 4), sg(bp$p_Satt[2], 4))) }

cat("\n== F. glm binomial, grouped data (events / n): rare events with large n. Working variance per row = p(1-p)/n\n")
set.seed(105)
Jb <- 14; nb <- 5; clb <- factor(rep(seq_len(Jb), each = nb)); trtb <- as.numeric(as.integer(clb) %% 2 == 0); ub <- rnorm(Jb, sd = 0.3)[clb]
for (case in list(c(p0 = 0.2, n = 50), c(p0 = 0.05, n = 2000), c(p0 = 0.02, n = 20000), c(p0 = 0.01, n = 50000), c(p0 = 0.005, n = 1e5), c(p0 = 0.002, n = 2e5), c(p0 = 0.001, n = 1e6), c(p0 = 1e-4, n = 5e6))) {
  set.seed(1050); n <- round(case[["n"]] * runif(Jb * nb, 0.5, 1.5)); p <- plogis(qlogis(case[["p0"]]) + 0.2 * trtb + ub); ev <- rbinom(Jb * nb, n, p)
  db <- data.frame(ev, n, trtb, clb)
  fb <- glm(cbind(ev, n - ev) ~ trtb, family = binomial, data = db)
  th <- fitted(fb) * (1 - fitted(fb)) / weights(fb, "prior")
  b <- ct(fb, vcov = "CR2", cluster = db$clb); b0 <- ct(fb, vcov = "CR0", cluster = db$clb); b3 <- ct(fb, vcov = "CR3", cluster = db$clb); bp <- with_patch(ct(fb, vcov = "CR2", cluster = db$clb))
  cat(sprintf("p0=%g n~%g events %d-%d | working var p(1-p)/n: %s to %s | CR2 SE(trt) %s df %s p_Satt %s p_saddle %s | CR0 SE %s | CR3 SE %s | CR2 with cut 1e-300: SE %s df %s p_Satt %s | CR2/ref %s\n", case[["p0"]], case[["n"]], min(ev), max(ev), sg(min(th), 2), sg(max(th), 2),
              sg(b$SE[2]), sg(b$df_Satt[2], 4), sg(b$p_Satt[2], 3), sg(b$p_saddle[2], 3), sg(b0$SE[2]), sg(b3$SE[2]), sg(bp$SE[2]), sg(bp$df_Satt[2], 4), sg(bp$p_Satt[2], 3), sg(b$SE[2] / bp$SE[2], 4))) }

cat("\n== G. glm poisson with offset: counts tiny (rate per person-year with small exposure) and huge\n")
for (mu0 in c(1e-8, 1e-6, 1e-5, 1e-4, 1e-2, 5, 1e4, 1e8)) { set.seed(1060); expo <- runif(Jb * nb, 0.5, 1.5); mu <- mu0 * expo * exp(0.2 * trtb + ub)
  yp <- if (mu0 < 1) mu * exp(rnorm(Jb * nb, sd = 0.2)) else rpois(Jb * nb, mu)      # for tiny means use a positive non-integer response (quasi-likelihood use)
  dp <- data.frame(yp, expo, trtb, clb); fam <- if (mu0 < 1) quasipoisson else poisson
  fp <- suppressWarnings(glm(yp ~ trtb + offset(log(expo)), family = fam, data = dp))
  b <- ct(fp, vcov = "CR2", cluster = dp$clb); b0 <- ct(fp, vcov = "CR0", cluster = dp$clb); bp <- with_patch(ct(fp, vcov = "CR2", cluster = dp$clb))
  cat(sprintf("mean count ~%g (%s): CR2 SE(trt) %s df %s p_saddle %s | CR0 SE %s | CR2 cut 1e-300: SE %s df %s\n", mu0, fp$family$family, sg(b$SE[2]), sg(b$df_Satt[2], 4), sg(b$p_saddle[2], 3), sg(b0$SE[2]), sg(bp$SE[2]), sg(bp$df_Satt[2], 4))) }

cat("\n== H. mlm: two outcomes, outcome rescaled and covariate rescaled\n")
d$y2 <- 0.2 * d$trt - 0.3 * d$x + u + rnorm(N)
for (s in c(1, 1e-8, 1e8)) { d$a <- d$y * s; d$b <- d$y2 * s; f <- lm(cbind(a, b) ~ trt + x, d); r <- ct(f, vcov = "CR2", cluster = d$cl)
  cat(sprintf("outcome x%g: SE/s %s | df %s\n", s, paste(sg(r$SE / s), collapse = " "), paste(sg(r$df_Satt, 4), collapse = " "))) }
for (cc in c(1, 1e-6, 1e-7)) { d$xs <- d$x * cc; f <- lm(cbind(y, y2) ~ trt + xs, d); r <- ct(f, vcov = "CR2", cluster = d$cl); rp <- with_patch(ct(f, vcov = "CR2", cluster = d$cl))
  cat(sprintf("covariate x%g: SE(trt) %s SE(x)*c %s df %s | cut 1e-300: SE(trt) %s SE(x)*c %s\n", cc, paste(sg(r$SE[c(2, 5)]), collapse = " "), paste(sg(r$SE[c(3, 6)] * cc), collapse = " "), paste(sg(r$df_Satt, 4), collapse = " "),
              paste(sg(rp$SE[c(2, 5)]), collapse = " "), paste(sg(rp$SE[c(3, 6)] * cc), collapse = " "))) }
