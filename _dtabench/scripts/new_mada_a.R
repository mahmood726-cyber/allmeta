## Part 3 / mada: classes a (row order), b (zeros), c (0/1), d (role swap), e (NA), f (k=1,2,3), g (boundaries)
source("F:/claude-temp/dtabench/repo/_dtabench/scripts/common.R")
PK <- "mada"; V <- as.character(packageVersion("mada"))
srcm <- function(f, pat) { L <- readLines(file.path(SRC, "mada/R", f)); i <- grep(pat, L, fixed = TRUE)[1]; sprintf("%s:%d", f, i) }
set.seed(3)
## ---- (a) row order invariance
for (nm in names(MADA_DATA)) {
  d <- MADA_DATA[[nm]][, c("TP","FN","FP","TN")]
  for (meth in c("reml", "ml")) {
    f0 <- suppressWarnings(reitsma(d, method = meth)); mx <- 0; mll <- 0
    for (s in 1:20) { f1 <- suppressWarnings(reitsma(shuffle_rows(d), method = meth)); mx <- max(mx, max(abs(coef(f1) - coef(f0)))); mll <- max(mll, abs(f1$logLik - f0$logLik)) }
    chk("a_order", PK, "reitsma", paste(nm, meth), mx > 1e-4 || mll > 1e-4, c(max_coef_diff = mx, max_logLik_diff = mll), "", severity = "High")
  }
  m0 <- madauni(d); mm <- madauni(shuffle_rows(d)); chk("a_order", PK, "madauni", paste(nm, "DSL"), abs(coef(m0) - coef(mm)) > 1e-8, abs(coef(m0) - coef(mm)))
}
## ---- (d) role swap
swap <- function(d) data.frame(TP = d$TN, FN = d$FP, FP = d$FN, TN = d$TP)
for (nm in names(MADA_DATA)) for (meth in c("reml", "ml")) {
  d <- MADA_DATA[[nm]][, c("TP","FN","FP","TN")]
  a <- suppressWarnings(reitsma(d, method = meth)); b <- suppressWarnings(reitsma(swap(d), method = meth))
  ## expected: coef_b = c(-coef_a[2], -coef_a[1])
  diff <- max(abs(as.numeric(coef(b)) - c(-coef(a)[2], -coef(a)[1])))
  chk("d_swap", PK, "reitsma", paste(nm, meth), diff > 1e-3, c(max_diff = diff, a = coef(a), b = coef(b)), "", severity = "High")
  ma <- madad(d); mb <- madad(swap(d))
  chk("d_swap", PK, "madad", paste(nm, "sens<->spec"), max(abs(ma$sens$sens - mb$spec$spec)) > 1e-12, max(abs(ma$sens$sens - mb$spec$spec)))
}
## ---- (b) zeros and correction
d <- AuditC
d1 <- d; d1$FN[1] <- 0               # one zero cell
f1 <- reitsma(d); f2 <- reitsma(d1)
chk("b_zero", PK, "reitsma", "one zero cell changes ALL studies' corrected logits (documented 'all' rule) - effect size on pooled sens/spec when a single count 9->0",
    FALSE, c(before = coef(f1), after = coef(f2)))
dz <- d; dz$FN[] <- 0               # zero in every study
r <- try_(reitsma(dz)); chk("b_zero", PK, "reitsma", "FN=0 in every study", is_err(r) || any(!is.finite(coef(r))), if (is_err(r)) unclass(r) else coef(r))
dd <- d; dd$TP[2] <- 0; dd$FP[2] <- 0   # double zero in one row (TP=0 and FP=0)
r <- try_(reitsma(dd)); chk("b_zero", PK, "reitsma", "double zero (TP=0 & FP=0) in one study", is_err(r), if (is_err(r)) unclass(r) else coef(r))
dd3 <- d; dd3$TP[2] <- 0; dd3$FP[2] <- 0; dd3$FN[2] <- 0   # three zeros -> checkdata stops the whole analysis
r <- try_(reitsma(dd3)); chk("b_zero", PK, "reitsma", "a study with three zero cells (stop vs drop)", FALSE, if (is_err(r)) unclass(r) else "fit", severity = "Low")
r <- try_(madad(dd3)); chk("b_zero", PK, "madad", "three zero cells", FALSE, if (is_err(r)) unclass(r) else "ok", severity = "Low")
## correction.control="none" with zeros
r <- try_(reitsma(d, correction.control = "none")); chk("b_zero", PK, "reitsma", "correction.control='none' with zero cells -> obscure mvmeta error", is_err(r) || any(!is.finite(coef(r))), if (is_err(r)) unclass(r) else coef(r), severity = "Medium")
## correction = 0 with zeros
r <- try_(suppressWarnings(reitsma(d, correction = 0))); chk("b_zero", PK, "reitsma", "correction=0 with zero cells -> obscure mvmeta error", is_err(r), if (is_err(r)) unclass(r) else coef(r))
## ---- (c) sens/spec exactly 0/1: madad forest with zero & Wilson etc.
dd <- d; dd$FN[] <- 0
pw <- madad(dd)
chk("c_exact", PK, "madad", "sens CI when sens=1 for every study (Wilson upper bound)", any(pw$sens$sens.ci[, 2] > 1) || any(is.na(pw$sens$sens.ci)), range(pw$sens$sens.ci))
pw <- madad(dd, correction.control = "none"); chk("c_exact", PK, "madad", "DOR/LR with FN=0 uncorrected: Inf returned (expected)", FALSE , pw$DOR$DOR[1:3], severity = "Low")
## ---- (e) NA handling
dn <- d; dn$TP[4] <- NA
r <- try_(reitsma(dn)); chk("e_NA", PK, "reitsma", "NA in one count", is_err(r) && !grepl("\\bNA\\b", unclass(r)), if (is_err(r)) unclass(r) else paste("fit with k=", r$dim$m), severity = "Medium")
r <- try_(madad(dn)); chk("e_NA", PK, "madad", "NA in one count", is_err(r) && !grepl("\\bNA\\b", unclass(r)), if (is_err(r)) unclass(r) else "ok (propagates NA)", severity = "Low")
r <- try_(madauni(dn)); chk("e_NA", PK, "madauni", "NA in one count", is_err(r) && !grepl("\\bNA\\b", unclass(r)), if (is_err(r)) unclass(r) else coef(r), severity = "Low")
## ---- (f) k = 1,2,3
for (kk in 1:3) {
  dk <- AuditC[1:kk, ]
  r <- try_(suppressWarnings(reitsma(dk))); rr <- if (is_err(r)) unclass(r) else list(coef(r), r$converged, diag(r$Psi))
  chk("f_smallk", PK, "reitsma", paste("k =", kk), !is_err(r) && (any(!is.finite(coef(r))) || (!isTRUE(r$converged))), rr, severity = "Medium")
  s <- try_(suppressWarnings(summary(r))); chk("f_smallk", PK, "summary.reitsma", paste("k =", kk), is_err(s), if (is_err(s)) unclass(s) else "ok")
  m <- try_(suppressWarnings(madauni(dk))); chk("f_smallk", PK, "madauni", paste("k =", kk), FALSE, if (is_err(m)) unclass(m) else exp(coef(m)))
}
## ---- (g) boundaries: tau2 = 0 data (homogeneous), data on a line, rho = +-0.99
set.seed(33)
sim_nn <- function(k, mu, tau, rho, n = 100, p = FALSE) {
  S <- matrix(c(tau[1]^2, rho * prod(tau), rho * prod(tau), tau[2]^2), 2); th <- MASS::mvrnorm(k, mu, S)
  tp <- rbinom(k, n, plogis(th[, 1])); tn <- rbinom(k, n, plogis(th[, 2])); data.frame(TP = tp, FN = n - tp, FP = n - tn, TN = tn)
}
for (rho in c(-0.99, 0.99)) for (tau in c(0.05, 1)) {
  ok <- 0; nonconv <- 0; bad <- 0
  for (i in 1:40) { dd <- sim_nn(15, c(1.5, 2), c(tau, tau), rho); r <- try_(suppressWarnings(reitsma(dd))); if (is_err(r)) bad <- bad + 1 else { if (!isTRUE(r$converged)) nonconv <- nonconv + 1; if (any(!is.finite(sqrt(diag(vcov(r)))))) bad <- bad + 1 } }
  chk("g_boundary", PK, "reitsma", paste("true rho", rho, "tau", tau, "(40 datasets, k=15)"), bad > 0 || nonconv > 2, c(error_or_nonfinite_se = bad, not_converged = nonconv), severity = "Medium")
}
## tau2 = 0: Psi at boundary
dd <- sim_nn(20, c(1.5, 2), c(1e-6, 1e-6), 0, n = 200); r <- reitsma(dd)
chk("g_boundary", PK, "reitsma", "tau=0 data: Psi estimate", FALSE, diag(r$Psi))
save_bat("mada_a"); cat("DONE\n")
